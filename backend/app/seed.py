"""Load the synthetic network once, without resetting subsequent stock changes."""
import csv
import hashlib
import json
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import text

from app.db import engine

DATA = Path(__file__).resolve().parents[2] / "data"
# Original observations have a sequence but no calendar timestamps.
FIRST_DAY = date(2025, 1, 1)


def load():
    sample = json.loads((DATA / "sample.json").read_text(encoding="utf-8"))
    history = {}
    with (DATA / "history.csv").open(newline="") as stream:
        for facility, medicine, *values in csv.reader(stream):
            key = (int(facility), medicine)
            days = list(map(int, values))
            if key in history or len(days) != 90 or min(days) < 0:
                raise ValueError(f"Invalid history for {key}")
            history[key] = days
    facilities = {f["id"] for f in sample["facilities"]}
    medicines = {m["id"] for m in sample["medicines"]}
    expected = {(f, m) for f in facilities for m in medicines}
    if (len(facilities), len(medicines)) != (74, 50) or history.keys() != expected:
        raise ValueError("Incomplete hospital or supply coverage")
    for f, m, stock, *week in sample["samples"]:
        if (f, m) not in expected or history[f, m][-7:] != week or stock < 0:
            raise ValueError(f"Invalid balance or demo history mismatch for {(f, m)}")
        expected.remove((f, m))
    if expected:
        raise ValueError("Missing balances")
    return sample, history


def seed():
    sample, history = load()
    canonical = json.dumps([sample, sorted(history.items()), FIRST_DAY.isoformat()], sort_keys=True)
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    with engine.begin() as db:
        db.execute(text("LOCK TABLE dataset IN EXCLUSIVE MODE"))
        current = db.scalar(text("SELECT fingerprint FROM dataset"))
        if current == fingerprint:
            return "Already imported"
        if current:
            raise ValueError("Different dataset already loaded. Use a new database.")
        db.execute(text("INSERT INTO facilities VALUES (:id,:name,:type,:lat,:lon)"), sample["facilities"])
        db.execute(text("INSERT INTO medicines VALUES (:id,:name,:unit)"), sample["medicines"])
        with db.connection.driver_connection.cursor() as cursor:
            with cursor.copy("COPY inventory (facility_id, medicine_id, stock) FROM STDIN") as copy:
                for row in sample["samples"]:
                    copy.write_row(row[:3])
            dates = [FIRST_DAY + timedelta(days=n) for n in range(90)]
            with cursor.copy("COPY consumption (facility_id, medicine_id, day, units) FROM STDIN") as copy:
                for (f, m), days in history.items():
                    for day, units in zip(dates, days, strict=True):
                        copy.write_row((f, m, day, units))
        # The fixture assigns explicit IDs, so nextval has not seen them.
        db.execute(text("SELECT setval('facility_ids', max(id), true) FROM facilities"))
        db.execute(text("INSERT INTO dataset (fingerprint,first_day) VALUES (:hash,:day)"),
                   {"hash": fingerprint, "day": FIRST_DAY})
    return f"Imported {len(history)} balances and {len(history)*90} observations"


if __name__ == "__main__":
    print(seed())
