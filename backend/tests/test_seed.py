import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.db import engine
from app.seed import seed


def test_repeatable_import():
    assert seed() == "Already imported"
    with engine.connect() as db:
        counts = db.execute(text("""
            SELECT (SELECT count(*) FROM facilities), (SELECT count(*) FROM medicines),
                   (SELECT count(*) FROM inventory), count(*), count(distinct day)
            FROM consumption
        """)).one()
        assert tuple(counts) == (74, 50, 3700, 333000, 90)


def test_negative_stock_rejected():
    with pytest.raises(IntegrityError), engine.begin() as db:
        db.execute(text("UPDATE inventory SET stock = -1 WHERE facility_id = 1"))
