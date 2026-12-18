from uuid import uuid4

from app.staff import invite

base = "/api/v1/staff"


def join(db, client, hospital, role):
    result = client.post(base+"/register", json={
        "email": f"{uuid4().hex}@example.org", "password": "test-password-only",
        "code": invite(db, hospital, role),
    })
    assert result.status_code == 201


def test_isolated_stock(database, staff_client):
    c = staff_client
    join(database, c, 1, "manager")
    path = base+"/movements"
    body = dict(kind="receipt", units=12, medicine="MED_01", note="Shipment", request_id=str(uuid4()))
    assert c.post(path, json=body).status_code == 201
    assert c.post(path, json=body).status_code == 409
    assert c.post(path, json=dict(body, facility_id=2)).status_code == 422
    assert c.post(path, json=dict(body, units=-1)).status_code == 422
    usage = dict(body, kind="usage", request_id=str(uuid4()))
    assert c.post(path, json=dict(usage, units=9000000)).status_code == 409
    assert c.post(path, json=usage).status_code == 201
    rows = c.get(path).json()
    assert [r["delta"] for r in rows[:2]] == [-12, 12]
    assert rows[0]["balance"] == 1740
    join(database, c, 2, "viewer")
    assert c.post(path, json=body).status_code == 403
    assert rows[0]["id"] not in [r["id"] for r in c.get(path).json()]
