from app.staff import invite

prefix = "/api/v1/staff"
credentials = {"email": "admin@example.org", "password": "synthetic-test-password"}


def test_registration_and_session(database, staff_client):
    c = staff_client
    data = dict(credentials, code=invite(database, 1, "admin"))
    assert c.post(prefix+"/register", json=dict(data, role="admin")).status_code == 422
    invalid = c.post(prefix+"/register", json=dict(data, password="short"))
    assert invalid.status_code == 422
    assert "short" not in invalid.text and data["code"] not in invalid.text
    created = c.post(prefix+"/register", json=data)
    assert created.status_code == 201
    assert "HttpOnly" in created.headers["set-cookie"]
    assert c.post(prefix+"/register", json=data).status_code == 400
    assert c.get(prefix+"/me").json()["facility_id"] == 1
    code = c.post(prefix+"/invitations", json={"role": "viewer"}).json()["code"]
    assert c.post(prefix+"/logout").is_success
    assert c.get(prefix+"/me").status_code == 401
    viewer = dict(credentials, email="viewer@example.org", code=code)
    assert c.post(prefix+"/register", json=viewer).is_success
    assert c.post(prefix+"/invitations", json={"role": "manager"}).status_code == 403
    assert c.post(prefix+"/login", json=credentials).is_success
    assert c.get(prefix+"/me").json()["role"] == "admin"


def test_new_hospital(database, staff_client):
    data = dict(credentials, code=invite(database, None, "admin"))
    assert staff_client.post(prefix+"/register", json=data).status_code == 422
    data["hospital"] = {"name": "Test clinic", "type": "Clinic", "lat": 13, "lon": 75}
    assert staff_client.post(prefix+"/register", json=data).status_code == 201
    profile = staff_client.get(prefix+"/me").json()
    assert profile["hospital"] == "Test clinic"
    assert profile["facility_id"] > 74
