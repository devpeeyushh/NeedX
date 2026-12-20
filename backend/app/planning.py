"""Plan whole-unit dispatches without exposing donor balances."""
from math import ceil, floor

from fastapi import HTTPException
from sqlalchemy import text

from app.inventory import distance, round_tenth


def surplus(row):
    history = row.usage
    if not history or len(history) != 90 or row.span != 89:
        return 0
    weighted = sum(n*w for n, w in zip(history, (6, 4, 4, 2, 2, 1, 1)))
    # Keep 30 days at the higher of recent and long-run demand.
    reserve = max(30, ceil(weighted * 30 / 20), ceil(sum(history) / 3))
    return max(0, floor(row.available - reserve))


def allocate(candidates, needed, strategy):
    remaining = needed
    legs = []
    while remaining and candidates and len(legs) < 3:
        def rank(option):
            donor, km, capacity = option
            if strategy == "nearest":
                return km, -capacity, donor.id
            return -min(remaining, capacity), km, donor.id

        chosen = min(candidates, key=rank)
        candidates.remove(chosen)
        donor, km, capacity = chosen
        units = min(remaining, capacity)
        legs.append(dict(donor=donor.id, name=donor.name, km=round_tenth(km), units=units))
        remaining -= units
    return legs, remaining


def supplies(db, medicine, facility=None):
    return db.execute(text("""
        SELECT f.id, f.name, f.lat, f.lon, i.available,
               h.usage, h.span
        FROM usable_inventory i JOIN facilities f ON f.id=i.facility_id
        CROSS JOIN LATERAL (
            SELECT array_agg(units ORDER BY day DESC) AS usage, max(day)-min(day) AS span
            FROM (SELECT day,units FROM consumption
                  WHERE facility_id=i.facility_id AND medicine_id=i.medicine_id
                  ORDER BY day DESC LIMIT 90) recent
        ) h WHERE i.medicine_id=:medicine AND (:all_rows OR f.id=:facility)
    """), dict(medicine=medicine, all_rows=facility is None, facility=facility or 0)).all()


def plan(db, recipient, medicine, units, strategy):
    rows = supplies(db, medicine)
    target = next((r for r in rows if r.id == recipient), None)
    if target is None:
        raise HTTPException(404, "Unknown supply.")
    pending, incoming = db.execute(text("""
        SELECT coalesce(sum(units) FILTER (WHERE status='pending'),0),
               coalesce(sum(units) FILTER (WHERE status IN ('approved','dispatched')),0)
        FROM transfers WHERE recipient=:id AND medicine_id=:medicine
    """), dict(id=recipient, medicine=medicine)).one()
    purchases = db.scalar(text("""
        SELECT coalesce(sum(units),0) FROM purchases
        WHERE facility_id=:id AND medicine_id=:medicine AND status IN ('requested','ordered')
    """), dict(id=recipient, medicine=medicine))
    needed = max(0, units - pending - incoming - purchases)
    options = [(r, distance(target._mapping, r._mapping), capacity)
               for r in rows if r.id != recipient and (capacity := surplus(r))]
    legs, remaining = allocate(options, needed, strategy)
    return dict(purchases=purchases, pending=pending, incoming=incoming, needed=needed, remaining=remaining, legs=legs)
