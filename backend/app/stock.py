from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from app.inventory import map_snapshot
from app.forecast import forecast, window
from app.live import publish
from app.access import audit
from app.staff import authorize, current, require_header, transaction

router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Quantity(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    medicine: str = Field(min_length=1, max_length=40)
    units: int = Field(strict=True, gt=0, le=10_000_000)
    request_id: UUID


class Adjustment(Quantity):
    kind: Literal["receipt", "usage", "loss"]
    note: str = Field(min_length=1, max_length=200)


@router.get("/forecast")
def staff_forecast(horizon=Depends(window), user=Depends(current), db=Depends(transaction)):
    return forecast(db, user["facility_id"], horizon)


@router.get("/map")
def staff_map(user=Depends(current), db=Depends(transaction)):
    return map_snapshot(db, user["facility_id"])


@router.get("/inventory")
def inventory(user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("""
        SELECT m.id, m.name, m.unit, i.stock, i.reserved, i.stock-i.reserved AS available
        FROM inventory i JOIN medicines m ON i.medicine_id=m.id
        WHERE i.facility_id=:facility ORDER BY m.name
    """), {"facility": user["facility_id"]})
    return [dict(r) for r in rows.mappings()]


@router.get("/movements")
def movements(before: int | None = Query(None, gt=0), user=Depends(current), db=Depends(transaction)):
    rows = db.execute(text("""
        SELECT v.id, v.kind, v.delta, v.balance, v.note, v.recorded_at,
               m.name, m.unit, s.email AS actor
        FROM movements v JOIN medicines m ON m.id=v.medicine_id
        JOIN staff s ON v.actor=s.id
        WHERE v.facility_id=:facility AND v.id < coalesce(CAST(:before AS bigint),9223372036854775807)
        ORDER BY v.id DESC LIMIT 50
    """), {"facility": user["facility_id"], "before": before})
    return [dict(r) for r in rows.mappings()]


def record(db, user, medicine, delta, kind, note, request_id, release=0):
    params = dict(facility=user["facility_id"], medicine=medicine, actor=user["id"],
                  delta=delta, kind=kind, note=note, request_id=request_id, release=release)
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
    audit(db, user["id"], "Stock " + kind, movement)
    return {"id": movement, "stock": balance}


@router.post("/movements", status_code=201)
def adjust(body: Adjustment, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin", "manager")
    delta = body.units if body.kind == "receipt" else -body.units
    result = record(db, user, body.medicine, delta, body.kind, body.note, body.request_id)
    publish(db, "stock", [user["facility_id"]], medicine=body.medicine, action=body.kind)
    return result
