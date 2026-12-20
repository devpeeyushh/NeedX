from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from app.briefs import export
from app import twin
from app.intelligence import assess, question, history
from app.emergency import scenario, simulate
from app.inventory import map_snapshot
from app.forecast import forecast, window
from app.live import publish
from app.access import audit
from app import lots
from app.staff import authorize, current, require_header, transaction

router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Quantity(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    medicine: str = Field(min_length=1, max_length=40)
    units: int = Field(strict=True, gt=0, le=10_000_000)
    request_id: UUID


class Adjustment(Quantity):
    lot: lots.Batch | None = None
    disposal: int | None = Field(None, gt=0, le=9223372036854775807)
    kind: Literal["receipt", "usage", "loss"]
    note: str = Field(min_length=1, max_length=200)


@router.get("/forecast")
def staff_forecast(horizon=Depends(window), user=Depends(current), db=Depends(transaction)):
    return forecast(db, user["facility_id"], horizon)


@router.get("/brief/{kind}")
def daily_report(kind: Literal["pdf","csv"], user=Depends(current), db=Depends(transaction)):
    return export(db,kind)


@router.get("/twin")
def digital_twin(config=Depends(twin.settings), user=Depends(current), db=Depends(transaction)):
    return twin.simulate(db,config)


@router.get("/intelligence")
def intelligence(params=Depends(question), user=Depends(current), db=Depends(transaction)):
    result = assess(db,params,user["facility_id"])
    result["history"] = history(db,user["facility_id"])
    return result


@router.get("/emergency")
def emergency(settings=Depends(scenario), user=Depends(current), db=Depends(transaction)):
    return simulate(db, settings)


@router.get("/map")
def staff_map(user=Depends(current), db=Depends(transaction)):
    return map_snapshot(db, user["facility_id"])


@router.get("/batches")
def batches(user=Depends(current), db=Depends(transaction)):
    return lots.dashboard(db, user["facility_id"])


@router.get("/inventory")
def inventory(user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("""
        SELECT m.id, m.name, m.unit, i.stock, i.reserved, i.available, i.expired, i.stock-i.tracked AS undated,
               EXISTS (SELECT 1 FROM lots l WHERE l.facility_id=i.facility_id AND l.medicine_id=i.medicine_id
                       AND l.units>0 AND l.expires BETWEEN stock_day() AND stock_day()+30) AS due
        FROM usable_inventory i JOIN medicines m ON i.medicine_id=m.id
        WHERE i.facility_id=:facility ORDER BY m.name
    """), {"facility": user["facility_id"]})
    return [dict(r) for r in rows.mappings()]


@router.get("/movements")
def movements(before: int | None = Query(None, gt=0), user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("""
        SELECT v.id, v.kind, v.delta, v.balance, v.note, v.recorded_at,
               m.name, m.unit, s.email AS actor,
               (SELECT json_agg(json_build_object('batch',l.batch,'units',a.units) ORDER BY l.expires,l.id)
                FROM allocations a JOIN lots l ON l.id=a.lot WHERE a.movement=v.id) AS batches
        FROM movements v JOIN medicines m ON m.id=v.medicine_id
        JOIN staff s ON v.actor=s.id
        WHERE v.facility_id=:facility AND v.id < coalesce(CAST(:before AS bigint),9223372036854775807)
        ORDER BY v.id DESC LIMIT 50
    """), {"facility": user["facility_id"], "before": before})
    return [dict(r) for r in rows.mappings()]


def record(db, user, medicine, delta, kind, note, request_id, release=0, lot=None, transfer=None, disposal=None):
    params = dict(facility=user["facility_id"], medicine=medicine, actor=user["id"],
                  delta=delta, kind=kind, note=note, request_id=request_id, release=release)
    if delta < 0 and not disposal:
        db.execute(text("""
            SELECT stock FROM inventory WHERE facility_id=:facility AND medicine_id=:medicine FOR UPDATE
        """), params)
        if not db.scalar(text("""
            SELECT stock-expired-reserved+:release >= -:delta FROM usable_inventory
            WHERE facility_id=:facility AND medicine_id=:medicine
        """), params):
            raise HTTPException(409, "Insufficient unexpired, unreserved stock.")
    balance = db.scalar(text("""
        UPDATE inventory SET stock=stock+:delta, reserved=reserved-:release
        WHERE facility_id=:facility AND medicine_id=:medicine
          AND reserved >= :release AND stock+:delta >= reserved-:release
        RETURNING stock
    """), params)
    if balance is None:
        raise HTTPException(409, "Supply unavailable or insufficient unreserved stock.")
    # A repeated request must roll back the balance update as well as the insert.
    movement = db.scalar(text("""
        INSERT INTO movements (actor,facility_id,medicine_id,kind,delta,balance,note,request_id)
        VALUES (:actor,:facility,:medicine,:kind,:delta,:balance,:note,:request_id)
        ON CONFLICT (request_id) DO NOTHING RETURNING id
    """), dict(params, balance=balance))
    if movement is None:
        raise HTTPException(409, "Already recorded. Refresh inventory.")
    if delta < 0:
        lots.allocate(db, user["facility_id"], medicine, movement, -delta, transfer, disposal)
    elif lot:
        lots.validate(db, lot)
        lots.receive(db, user["facility_id"], medicine, movement, delta, lot)
    elif transfer:
        lots.deliver(db, user["facility_id"], medicine, movement, transfer)
    audit(db, user["id"], "Stock " + kind, movement)
    return {"id": movement, "stock": balance}


@router.post("/movements", status_code=201)
def adjust(body: Adjustment, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin", "manager")
    if (body.lot and body.kind != "receipt") or (body.disposal and body.kind != "loss"):
        raise HTTPException(422, "Batch details apply to receipts and disposal only.")
    delta = body.units if body.kind == "receipt" else -body.units
    result = record(db, user, body.medicine, delta, body.kind, body.note, body.request_id,
                    lot=body.lot, disposal=body.disposal)
    publish(db, "stock", [user["facility_id"]], medicine=body.medicine, action=body.kind)
    return result
