"""Physical lots are the dated portion of the inventory balance."""
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    batch: str = Field(min_length=1, max_length=64)
    manufactured: date
    expires: date
    cost: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)


def validate(db, batch):
    today = db.scalar(text("SELECT stock_day()"))
    if not batch.manufactured <= today <= batch.expires or batch.expires <= batch.manufactured:
        raise HTTPException(422, "Check the manufacturing and expiry dates.")


def receive(db, facility, medicine, movement, units, batch):
    lot = db.scalar(text("""
        INSERT INTO lots(facility_id,medicine_id,batch,manufactured,expires,cost,units)
        VALUES (:facility,:medicine,:batch,:manufactured,:expires,:cost,:units) RETURNING id
    """), dict(facility=facility, medicine=medicine, units=units, **batch.model_dump()))
    db.execute(text("INSERT INTO allocations(movement,lot,units) VALUES (:movement,:lot,:units)"),
               dict(movement=movement, lot=lot, units=units))


def deliver(db, facility, medicine, movement, transfer):
    # Any undated remainder stays undated. Expired arrivals remain quarantined.
    for row in db.execute(text("""
        SELECT l.batch,l.manufactured,l.expires,l.cost,a.units
        FROM allocations a JOIN lots l ON l.id=a.lot WHERE a.transfer=:id
    """), dict(id=transfer)):
        receive(db, facility, medicine, movement, row.units,
                Batch(batch=row.batch, manufactured=row.manufactured, expires=row.expires, cost=row.cost))


def allocate(db, facility, medicine, movement, units, transfer, disposal):
    # record() holds the parent inventory row lock until commit.
    params = dict(facility=facility, medicine=medicine, disposal=disposal or 0)
    rows = db.execute(text("""
        SELECT id,units FROM lots WHERE facility_id=:facility AND medicine_id=:medicine
        AND units>0 AND ((:disposal=0 AND expires>=stock_day())
          OR (:disposal=id AND expires<stock_day()))
        ORDER BY expires,id FOR UPDATE
    """), params).all()
    if disposal and (not rows or rows[0].units != units):
        raise HTTPException(409, "Expired batch unavailable. Refresh and retry.")
    for row in rows:
        take = min(units, row.units)
        db.execute(text("UPDATE lots SET units=units-:take WHERE id=:lot"), dict(take=take, lot=row.id))
        db.execute(text("""
            INSERT INTO allocations(movement,lot,units,transfer) VALUES (:movement,:lot,:take,:transfer)
        """), dict(movement=movement, lot=row.id, take=take, transfer=transfer))
        units -= take
        if not units:
            break
    if db.scalar(text("""
        SELECT tracked>stock FROM usable_inventory WHERE facility_id=:facility AND medicine_id=:medicine
    """), params):
        raise HTTPException(409, "Insufficient usable stock.")


def dashboard(db, facility):
    params = dict(id=facility)
    lots = db.execute(text("""
        SELECT l.id,l.medicine_id,m.name,m.unit,l.batch,l.manufactured,l.expires,l.units,l.cost,
               l.expires-stock_day() AS days
        FROM lots l JOIN medicines m ON m.id=l.medicine_id
        WHERE facility_id=:id AND l.units>0 ORDER BY expires,l.id
    """), params).mappings().all()
    stats = db.execute(text("""
        WITH waste AS (
            SELECT v.id,v.kind,abs(v.delta) AS total,
                   coalesce(sum(a.units) FILTER (WHERE l.cost IS NOT NULL),0) AS priced,
                   coalesce(sum(a.units*l.cost),0) AS value,
                   coalesce(sum(a.units) FILTER (WHERE l.expires <
                        (v.recorded_at AT TIME ZONE 'Asia/Kolkata')::date),0) AS expired,
                   coalesce(sum(a.units) FILTER (WHERE l.expires BETWEEN
                        (v.recorded_at AT TIME ZONE 'Asia/Kolkata')::date AND
                        (v.recorded_at AT TIME ZONE 'Asia/Kolkata')::date+30),0) AS timely
            FROM movements v LEFT JOIN allocations a ON a.movement=v.id LEFT JOIN lots l ON l.id=a.lot
            WHERE v.facility_id=:id AND v.kind IN ('loss','usage') GROUP BY v.id
        )
        SELECT coalesce(sum(value) FILTER (WHERE kind='loss'),0) AS loss_inr,
               coalesce(sum(total-priced) FILTER (WHERE kind='loss'),0) AS unpriced,
               coalesce(sum(expired) FILTER (WHERE kind='loss'),0) AS discarded,
               coalesce(sum(timely) FILTER (WHERE kind='usage'),0) AS used_soon
        FROM waste
    """), params).mappings().one()
    return {"lots": [dict(r) for r in lots], "stats": dict(stats)}
