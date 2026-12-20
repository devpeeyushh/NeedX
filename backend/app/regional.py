"""Operator-only switch for regional audit access."""
import argparse
from sqlalchemy import text
from app.access import audit
from app.db import engine


def change(db, staff_id, enable):
    if not db.scalar(text("""
        UPDATE staff SET regional=:enabled
        WHERE id=:id AND role='admin' AND (verified OR NOT :enabled)
        RETURNING id
    """), dict(enabled=enable, id=staff_id)):
        raise ValueError("Grant requires a verified hospital administrator.")
    db.execute(text("DELETE FROM staff_sessions WHERE staff_id=:id"), dict(id=staff_id))
    audit(db, staff_id, "Operator granted regional audit" if enable else "Operator removed regional audit")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["grant","remove"])
    parser.add_argument("staff_id", type=int)
    args = parser.parse_args()
    with engine.begin() as db:
        change(db, args.staff_id, args.action == "grant")
