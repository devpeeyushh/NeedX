"""Planning estimates from synthetic usage and current unreserved stock."""
from math import ceil

from fastapi import HTTPException
from sqlalchemy import text

from app.inventory import round_tenth, severity


def window(horizon: int = 14):
    if horizon not in (7, 14, 30):
        raise HTTPException(422, "Choose a 7, 14 or 30 day forecast.")
    return horizon


def weekly_errors(history):
    for start in range(62, 90, 7):
        actual = sum(history[start:start + 7])
        predicted = sum(history[:start]) * 7 / start
        yield start, actual, abs(predicted - actual)


def estimate(history, available, horizon):
    # Require a complete window. Missing observations are not zero usage.
    if len(history) != 90:
        return None
    total = sum(history)
    # Four forward tests. Each prediction uses only earlier observations.
    errors = [error for _, _, error in weekly_errors(history)]
    required = ceil(total * horizon / 90)
    cover = available * 90 / total if total else None
    return {
        "daily": round_tenth(total / 90),
        "weekly_mae": round_tenth(sum(errors) / len(errors)),
        "demand": required,
        "gap": max(0, ceil(required - available)),
        "cover": round_tenth(cover) if cover is not None else None,
        "status": severity(cover) if cover is not None else "safe",
    }


def forecast(db, facility, horizon):
    rows = db.execute(text("""
        SELECT m.id, m.name, m.unit, i.stock - i.reserved AS available,
               h.usage, h.first_day, h.last_day
        FROM inventory i JOIN medicines m ON i.medicine_id=m.id
        CROSS JOIN LATERAL (
            SELECT array_agg(units ORDER BY day) AS usage,
                   min(day) AS first_day, max(day) AS last_day
            FROM (
                SELECT day, units FROM consumption
                WHERE facility_id=i.facility_id AND medicine_id=i.medicine_id
                ORDER BY day DESC LIMIT 90
            ) recent
        ) h WHERE i.facility_id=:facility ORDER BY m.name
    """), {"facility": facility})
    items = []
    skipped = 0
    for row in rows:
        if not row.usage or (row.last_day - row.first_day).days != 89 or len(row.usage) != 90:
            skipped += 1
            continue
        available = float(row.available)
        items.append(dict(id=row.id, name=row.name, unit=row.unit, available=available,
                          history=row.usage, through=row.last_day,
                          **estimate(row.usage, available, horizon)))
    items.sort(key=lambda item: item["cover"] if item["cover"] is not None else float("inf"))
    return dict(facility=facility, horizon=horizon, items=items, skipped=skipped)
