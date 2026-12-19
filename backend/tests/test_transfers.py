from uuid import uuid4

from test_stock import join, base

path = base + "/transfers"


def test_transfer_lifecycle(database, staff_client):
    c = staff_client

    def balance():
        return next(r for r in c.get(base+"/inventory").json() if r["id"] == "MED_01")

    def request():
        result = c.post(path, json={"donor": 1, "medicine": "MED_01", "units": 1100,
                                    "request_id": str(uuid4())})
        assert result.status_code == 201
        return path + "/" + str(result.json()["id"])

    join(database, c, 2, "manager")
    start = balance()["stock"]
    a, b = request(), request()
    assert c.post(a+"/approve").status_code == 403
    join(database, c, 3, "admin")
    assert c.post(a+"/approve").status_code == 404
    join(database, c, 1, "manager")
    assert c.post(a+"/approve").status_code == 403
    join(database, c, 1, "admin")
    assert c.post(a+"/dispatch").status_code == 409
    assert c.post(a+"/approve").is_success
    assert balance()["reserved"] == 1100
    assert c.post(b+"/approve").status_code == 409
    assert c.post(base+"/movements", json={"kind": "usage", "medicine": "MED_01",
                  "units": 641, "note": "reserved", "request_id": str(uuid4())}).status_code == 409
    join(database, c, 2, "manager")
    assert c.post(a+"/cancel").is_success
    join(database, c, 1, "admin")
    assert balance()["reserved"] == 0
    assert c.post(b+"/approve").is_success
    assert c.post(b+"/dispatch").is_success
    assert c.post(b+"/dispatch").status_code == 409
    snapshot = c.get(base+"/map").json()
    assert snapshot["routes"] == [[1, 2]]
    assert "daysRemaining" in snapshot["hospitals"][0]
    assert set(snapshot["hospitals"][1]) == {"id", "name", "lat", "lng", "type", "status"}
    join(database, c, 3, "viewer")
    assert c.get(base+"/map").json()["routes"] == []
    join(database, c, 1, "admin")
    assert balance()["stock"] == 640
    assert balance()["reserved"] == 0
    join(database, c, 2, "manager")
    assert c.post(b+"/cancel").status_code == 409
    assert c.post(b+"/receive").is_success
    assert c.post(b+"/receive").status_code == 409
    assert c.get(base+"/map").json()["routes"] == []
    assert balance()["stock"] == start + 1100
    assert [e["status"] for e in c.get(path).json()[0]["history"]] == [
        "pending", "approved", "dispatched", "received"]
