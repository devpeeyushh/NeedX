from math import floor
import secrets

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.readers import issue, revoke
from app.seed import load

client = TestClient(app)


@pytest.fixture
def reader():
    username = secrets.token_hex(12)
    try:
        yield {"Authorization": "Bearer " + issue(username)}
    finally:
        revoke(username)


def test_authentication():
    path = "/api/v1/alerts"
    assert client.get(path).status_code == 401
    name = secrets.token_hex(12)
    token = issue(name)
    revoke(name)
    assert client.get(path, headers={"Authorization": "Bearer " + token}).status_code == 401


def test_inventory(reader):
    response = client.get("/api/v1/network", headers=reader)
    assert response.headers["cache-control"] == "no-store"
    nodes = response.json()["nodes"]
    assert len(nodes) == 74
    assert sum(len(n["full_inventory"]) for n in nodes) == 3700
    alerts = client.get("/api/v1/alerts", headers=reader).json()
    assert len(alerts) == 7
    assert all(" · " in alert["message"] for alert in alerts)
    target = alerts[0]["hospitalId"]
    donors = client.get(f"/api/v1/recommendations/{target}", headers=reader).json()
    assert donors["best_interventions"]
    assert all(d["donor_id"] != target for d in donors["best_interventions"])
    assert client.get("/api/v1/recommendations/999", headers=reader).status_code == 404


def test_reader_plan(reader):
    path = "/api/v1/plan/2?medicine=MED_01&units=100"
    assert client.get(path).status_code == 401
    result = client.get(path, headers=reader).json()
    assert result["legs"][0]["units"] == 100
    assert result["legs"][0]["donor"] != 2
    assert client.post("/api/v1/plans", headers=reader).status_code in (404, 405)


def test_priorities(reader):
    path = "/api/v1/priorities"
    assert client.get(path).status_code == 401
    scores = client.get(path, headers=reader).json()
    assert len(scores) == 74 and all(0 <= value <= 100 for value in scores.values())
    result = client.get("/api/v1/forecast/2", headers=reader).json()
    assert result["risk"] == scores["2"] == max(i["adaptive"]["risk"] for i in result["items"])
    assert "weekly_spike" in result["items"][0]["adaptive"]["alerts"]


def test_reader_forecast(reader):
    assert client.get("/api/v1/forecast/1").status_code == 401
    assert client.get("/api/v1/forecast/999", headers=reader).status_code == 404
    result = client.get("/api/v1/forecast/1", headers=reader).json()
    assert result["horizon"] == 14
    item = next(i for i in result["items"] if i["id"] == "MED_01")
    assert item["history"] == load()[1][1, "MED_01"]


def test_history(reader):
    history = client.get("/api/v1/history/1/MED_01", headers=reader).json()
    assert [r["units"] for r in history] == load()[1][1, "MED_01"]
    assert client.get("/api/v1/history/1/invalid", headers=reader).status_code == 404


def test_forecast_matches_browser_demo(reader):
    sample, _ = load()
    nodes = client.get("/api/v1/network", headers=reader).json()["nodes"]
    inventory = {(node["id"], item["medicine_id"]): item
                 for node in nodes for item in node["full_inventory"].values()}
    for facility, medicine, stock, *week in sample["samples"]:
        item = inventory[facility, medicine]
        demand = max(1, sum(n * w for n, w in zip(week, [1, 1, 2, 2, 4, 4, 6])) / 20)
        assert item["stock"] == stock
        assert item["days"] == floor(stock / demand * 10 + 0.5) / 10
