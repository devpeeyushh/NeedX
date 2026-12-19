from sqlalchemy import text

from app.forecast import estimate
from test_stock import base, join


def test_planning_windows():
    assert estimate([1] * 89, 10, 7) is None
    assert estimate([0] * 90, 0, 30)["cover"] is None
    assert estimate([10] * 90, 30, 7) == dict(
        daily=10, weekly_mae=0, demand=70, gap=40, cover=3, status="critical")
    assert estimate([10] * 90, 70, 14)["status"] == "warning"
    assert estimate([10] * 90, 71, 14)["status"] == "safe"
    assert estimate([1] * 89 + [2], 7, 7)["gap"] == 1
    assert estimate([1] * 83 + [5] * 7, 30, 14)["weekly_mae"] == 7


def test_staff_forecast(database, staff_client):
    path = base + "/forecast"
    assert staff_client.get(path).status_code == 401
    join(database, staff_client, 1, "viewer")
    assert staff_client.get(path + "?horizon=99").status_code == 422
    database.execute(text("""
        UPDATE inventory SET reserved=1700 WHERE facility_id=1 AND medicine_id='MED_01'
    """))
    result = staff_client.get(path + "?facility=2&horizon=30").json()
    assert result["facility"] == 1
    assert result["horizon"] == 30
    assert len(result["items"]) == 50
    first = result["items"][0]
    assert first["available"] == 40
    assert first["status"] == "critical"
    assert first["gap"] == first["demand"] - 40
    database.execute(text("DELETE FROM consumption WHERE facility_id=1 AND medicine_id='MED_01'"))
    assert staff_client.get(path).json()["skipped"] == 1
