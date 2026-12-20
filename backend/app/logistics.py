"""Simulated corridors, fleet assignments and authenticated shipment handover."""
from math import ceil
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
import segno
from sqlalchemy import text

from app.access import audit
from app.inventory import distance, round_tenth
from app.live import publish
from app.readers import digest
from app.staff import authorize, current, require_header, transaction

router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Resource(Input):
    kind: Literal["vehicle", "driver"]
    label: str = Field(min_length=1, max_length=60)
    chilled: bool = Field(False, strict=True)


class Handover(Input):
    vehicle: int | None = Field(None, strict=True, gt=0, le=9223372036854775807)
    driver: int | None = Field(None, strict=True, gt=0, le=9223372036854775807)
    urgent: bool = Field(False, strict=True)
    chilled: bool = Field(False, strict=True)
    code: str = Field("", max_length=100)


def notify(db, user, action, ref, hospitals):
    audit(db, user["id"], action, ref)
    publish(db, "logistics", hospitals, action=action, reference=ref)
    return {"id": ref}


@router.get("/fleet")
def directory(user=Depends(current), db=Depends(transaction)):
    return [dict(r._mapping) for r in resources(db, user["facility_id"])]


@router.get("/journeys/{transfer}/options")
def options(transfer: int, chilled: bool = False, user=Depends(current), db=Depends(transaction)):
    recipient = db.scalar(text("""
        SELECT recipient FROM transfers WHERE id=:id AND donor=:f AND status='approved'
    """),dict(id=transfer,f=user["facility_id"]))
    if not recipient:
        raise HTTPException(404, "Transfer unavailable.")
    return corridors(separation(db,user["facility_id"],recipient),chilled)


@router.post("/fleet", status_code=201)
def add_resource(body: Resource, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    if body.kind == "driver" and body.chilled:
        raise HTTPException(422, "Cooling equipment applies to vehicles.")
    res = db.scalar(text("""
        INSERT INTO fleet(facility,kind,label,chilled) VALUES (:f,:kind,:label,:chilled)
        ON CONFLICT DO NOTHING RETURNING id
    """), dict(f=user["facility_id"], **body.model_dump()))
    if not res:
        raise HTTPException(409, "This fleet entry already exists.")
    return notify(db, user, "Fleet entry added", res, [user["facility_id"]])


def resources(db, facility, ids=None):
    args = dict(f=facility, ids=ids or [], all_rows=ids is None)
    if ids:
        db.execute(text("""
            SELECT id FROM fleet WHERE facility=:f AND id=ANY(:ids) ORDER BY id FOR UPDATE
        """), args).all()
    return db.execute(text("""
        SELECT r.*, EXISTS(SELECT 1 FROM journeys j WHERE j.finished IS NULL
            AND r.id IN (j.vehicle,j.driver)) AS busy
        FROM fleet r WHERE r.facility=:f AND (:all_rows OR r.id=ANY(CAST(:ids AS bigint[])))
        ORDER BY kind,label
    """), args).all()


@router.post("/fleet/{resource}/{action}")
def availability(resource: int, action: Literal["enable","disable"], user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    rows = resources(db, user["facility_id"], [resource])
    if not rows or rows[0].busy:
        raise HTTPException(409, "Entry unavailable or already on a trip.")
    db.execute(text("UPDATE fleet SET active=:active WHERE id=:id"), dict(active=action=="enable", id=resource))
    return notify(db, user, "Fleet "+action, resource, [user["facility_id"]])


def corridors(km, chilled):
    # Two illustrative two-leg corridors, with a perpendicular midpoint offset.
    choices = []
    for route, bend, speed, overhead, fee in (("Local", .12, 30, 5, 0), ("Bypass", -.28, 56, 9, 85)):
        length = km * (1 + 4*bend*bend)**.5
        choices.append(dict(route=route, km=round_tenth(length),
                            minutes=ceil(length*60/speed)+overhead,
                            cost=round(50+fee+length*(16 if chilled else 12), 2)))
    return choices


def separation(db, donor, recipient):
    nodes = {r.id:r._mapping for r in db.execute(text(
        "SELECT id,lat,lon FROM facilities WHERE id IN (:a,:b)"), dict(a=donor,b=recipient))}
    return distance(nodes[donor],nodes[recipient])


def depart(db, row, body):
    if body.vehicle or body.driver or body.chilled:
        members = resources(db, row.donor, [body.vehicle,body.driver])
        eligible = {r.kind:r for r in members if r.active and not r.busy}
        if ("vehicle" not in eligible or "driver" not in eligible
                or eligible["vehicle"].id != body.vehicle or eligible["driver"].id != body.driver
                or (body.chilled and not eligible["vehicle"].chilled)):
            raise HTTPException(409, "Choose an available driver and compatible vehicle.")
    choices = corridors(separation(db,row.donor,row.recipient), body.chilled)
    best = min(choices, key=lambda r:(r["minutes"], r["cost"]) if body.urgent else (r["cost"], r["minutes"]))
    db.execute(text("""
        INSERT INTO journeys(transfer,vehicle,driver,urgent,chilled,route,km,cost,minutes)
        VALUES (:id,:vehicle,:driver,:urgent,:chilled,:route,:km,:cost,:minutes)
    """), dict(id=row.id, **best, **body.model_dump(exclude={"code"})))


@router.post("/journeys/{transfer}/label")
def label(transfer: int, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin","manager")
    code = f"NX-{transfer}-"+secrets.token_urlsafe(18)
    changed = db.scalar(text("""
        UPDATE journeys j SET proof=:proof,valid_until=now()+interval '24 hours'
        FROM transfers t WHERE t.id=j.transfer AND t.donor=:f AND t.id=:id
        AND j.vehicle IS NOT NULL AND j.finished IS NULL RETURNING j.transfer
    """), dict(f=user["facility_id"], id=transfer, proof=digest(code)))
    if not changed:
        raise HTTPException(404, "No active fleet delivery.")
    audit(db,user["id"],"Issued delivery label",transfer)
    return {"code":code, "image":segno.make_qr(code).png_data_uri(scale=6)}


@router.post("/journeys/{transfer}/simulate/{action}")
def simulate(transfer: int, action: Literal["delay","excursion","review"],
             user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin","manager")
    row = db.execute(text("""
        SELECT t.donor,t.recipient,j.chilled,j.warning FROM journeys j JOIN transfers t ON t.id=j.transfer
        WHERE j.transfer=:id AND j.finished IS NULL AND :f IN (t.donor,t.recipient)
        FOR UPDATE OF j
    """), dict(id=transfer, f=user["facility_id"])).first()
    if not row:
        raise HTTPException(404,"Active shipment not found.")
    if action == "review":
        authorize(user,"admin")
        if user["facility_id"] != row.recipient or not row.warning:
            raise HTTPException(409,"Recipient review unavailable.")
        db.execute(text("UPDATE journeys SET warning=false WHERE transfer=:id"), dict(id=transfer))
        message = "Simulated temperature alert reviewed"
    elif user["facility_id"] != row.donor:
        raise HTTPException(403,"Only the sender can change the simulation.")
    elif action == "delay":
        db.execute(text("""
            UPDATE journeys SET delay=delay+15, stopped=greatest(now(),stopped)+interval '15 minutes'
            WHERE transfer=:id
        """),dict(id=transfer))
        message = "Simulated delay +15 min"
    else:
        if not row.chilled or row.warning:
            raise HTTPException(409,"No active refrigerated simulation available.")
        db.execute(text("UPDATE journeys SET warning=true,excursion=true WHERE transfer=:id"),dict(id=transfer))
        message = "Simulated temperature alert"
    return notify(db,user,message,transfer,[row.donor,row.recipient])


@router.get("/logistics")
def report(user=Depends(current), db=Depends(transaction)):
    params = dict(f=user["facility_id"])
    stats = db.execute(text("""
        SELECT count(*) FILTER(WHERE finished IS NOT NULL) AS delivered,
               count(*) FILTER(WHERE finished IS NULL) AS active,
               count(*) FILTER(WHERE coalesce(finished,now())>started+minutes*interval '1 minute'
                                    OR delay>0) AS delayed,
               count(*) FILTER(WHERE excursion) AS excursions,
               round(avg(extract(epoch FROM finished-started)/60),1) AS average,
               coalesce(sum(cost) FILTER(WHERE t.donor=:f),0) AS outbound_cost
        FROM journeys j JOIN transfers t ON t.id=j.transfer WHERE :f IN (t.donor,t.recipient)
    """),params).mappings().one()
    rows = db.execute(text("""
        SELECT j.transfer, j.started,j.finished,j.route,j.minutes,j.km,j.delay,j.cost,j.warning,
               j.chilled,j.excursion,j.urgent,j.vehicle IS NOT NULL AS managed,
               j.started+(j.minutes+j.delay)*interval '1 minute' AS eta,
               j.finished>j.started+j.minutes*interval '1 minute' AS late,
               v.label AS vehicle,CASE WHEN t.donor=:f THEN d.label END AS driver,
               t.donor,t.recipient,a.name AS sender,b.name AS receiver
        FROM journeys j JOIN transfers t ON t.id=j.transfer
        JOIN facilities a ON a.id=t.donor JOIN facilities b ON b.id=t.recipient
        LEFT JOIN fleet v ON v.id=j.vehicle LEFT JOIN fleet d ON d.id=j.driver
        WHERE :f IN (t.donor,t.recipient)
        ORDER BY j.finished DESC NULLS FIRST,j.started DESC
    """),params).mappings()
    return dict(stats=dict(stats),trips=[dict(r) for r in rows])


def arrive(db, row, body, actor):
    journey = db.execute(text("""
        SELECT *, valid_until>now() AS valid FROM journeys WHERE transfer=:id FOR UPDATE
    """), dict(id=row.id)).first()
    if not journey:  # Already in transit at migration time.
        return
    if journey.vehicle:
        if not journey.valid or not secrets.compare_digest(journey.proof or "",digest(body.code)):
            raise HTTPException(409, "Invalid or expired delivery code. Ask the sender for the current label.")
        if journey.warning:
            raise HTTPException(409, "Temperature alert needs administrator review before receipt.")
    db.execute(text("""
        UPDATE journeys SET finished=now(),confirmed_by=:actor,proof=NULL,valid_until=NULL
        WHERE transfer=:id
    """), dict(id=row.id, actor=actor))
