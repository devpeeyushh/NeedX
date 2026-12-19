"""Planning estimates from synthetic usage and current unreserved stock."""
from math import ceil

from fastapi import HTTPException
from sqlalchemy import text

from app.inventory import round_tenth, severity
from app.prediction import predict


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


def observations(db, facility):
    return db.execute(text("""
        WITH ledger AS (
            SELECT DISTINCT ON (facility_id, medicine_id)
                   facility_id, medicine_id, balance,
                   sum(-delta) FILTER (WHERE kind='usage' AND recorded_at >= now()-interval '24 hours')
                       OVER (PARTITION BY facility_id, medicine_id) AS used
            FROM movements WHERE :all_rows OR facility_id=:facility
            ORDER BY facility_id, medicine_id, id DESC
        ), commitments AS (
            SELECT donor, medicine_id, sum(units) AS units FROM transfers
            WHERE status='approved' AND (:all_rows OR donor=:facility)
            GROUP BY donor, medicine_id
        )
        SELECT i.facility_id, m.id, m.name, m.unit, i.stock - i.reserved AS available,
               coalesce(l.used, 0) AS used,
               (coalesce(l.balance, i.stock) <> i.stock OR coalesce(c.units,0) <> i.reserved) AS mismatch,
               h.usage, h.first_day, h.last_day
        FROM inventory i JOIN medicines m ON i.medicine_id=m.id
        LEFT JOIN ledger l ON l.facility_id=i.facility_id AND l.medicine_id=i.medicine_id
        LEFT JOIN commitments c ON c.donor=i.facility_id AND c.medicine_id=i.medicine_id
        CROSS JOIN LATERAL (
            SELECT array_agg(units ORDER BY day) AS usage,
                   min(day) AS first_day, max(day) AS last_day
            FROM (
                SELECT day, units FROM consumption
                WHERE facility_id=i.facility_id AND medicine_id=i.medicine_id
                ORDER BY day DESC LIMIT 90
            ) recent
        ) h WHERE :all_rows OR i.facility_id=:facility ORDER BY m.name
    """), {"facility": facility or 0, "all_rows": facility is None})


def complete(row):
    return row.usage and (row.last_day - row.first_day).days == 89 and len(row.usage) == 90


def priorities(db):
    scores = {}
    for row in observations(db, None):
        if complete(row):
            value = predict(row.usage, float(row.available), 14, row.used, row.mismatch)
            scores[row.facility_id] = max(scores.get(row.facility_id, 0), value["risk"])
    return scores


def forecast(db, facility, horizon):
    rows = observations(db, facility)
    items = []
    skipped = 0
    for row in rows:
        if not complete(row):
            skipped += 1
            continue
        available = float(row.available)
        items.append(dict(id=row.id, name=row.name, unit=row.unit, available=available,
                          history=row.usage, through=row.last_day,
                          adaptive=predict(row.usage, available, horizon, row.used, row.mismatch),
                          **estimate(row.usage, available, horizon)))
    items.sort(key=lambda item: item["cover"] if item["cover"] is not None else float("inf"))
    risk = max((item["adaptive"]["risk"] for item in items), default=None)
    return dict(facility=facility, horizon=horizon, items=items, skipped=skipped, risk=risk)
