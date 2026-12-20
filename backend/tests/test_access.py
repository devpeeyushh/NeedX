from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.access import throttle
from app.regional import change
from app.staff import invite
from test_stock import base, join


def test_mail_recovery_and_revocation(database, staff_client, monkeypatch):
    inbox = []
    for key in ("HOST", "USER", "PASSWORD", "FROM"):
        monkeypatch.setenv("SMTP_"+key, "test")
    monkeypatch.setenv("NEEDX_ENV", "production")
    monkeypatch.setattr("app.access.send_code", lambda address, purpose, code: inbox.append(code))
    c = staff_client
    assert c.get(base+"/me").status_code == 400
    path = "https://testserver"+base
    email = uuid4().hex+"@example.org"
    creds = dict(email=email, password="test-password-for-verification")
    register = dict(creds, code=invite(database, 1, "admin"))
    assert c.post(path+"/register", json=register).status_code == 400
    assert c.post(path+"/email-code", json=dict(email=email, purpose="verify")).status_code == 202
    created = c.post(path+"/register", json=dict(register, verification=inbox[-1]))
    assert created.is_success and "Secure" in created.headers["set-cookie"]
    assert c.get(path+"/me").json()["verified"]
    reset = dict(email=email, purpose="reset")
    assert c.post(path+"/email-code", json=reset).json() == c.post(
        path+"/email-code", json=dict(reset,email="unknown@example.org")).json()
    assert len(inbox) == 2
    new = dict(email=email, verification=inbox[-1], password="replacement-password")
    assert c.post(path+"/reset-password", json=dict(new,verification=inbox[0])).status_code == 400
    assert c.post(path+"/reset-password", json=new).is_success
    assert c.post(path+"/reset-password", json=new).status_code == 400
    assert c.get(path+"/me").status_code == 401
    assert c.post(path+"/login", json=creds).status_code == 401
    assert c.post(path+"/login", json=new).is_success
    assert c.post(path+"/revoke").is_success
    assert c.get(path+"/me").status_code == 401
    assert c.post(path+"/email-code", json=reset).is_success
    database.execute(text("UPDATE mail_codes SET expires_at=now() WHERE email=:email"), {"email":email})
    assert c.post(path+"/reset-password", json=dict(new,verification=inbox[-1])).status_code == 400


def test_regional_audit(database, staff_client):
    c = staff_client
    join(database, c, 2, "viewer")
    assert c.get(base+"/audit").status_code == 403
    join(database, c, 1, "admin")
    profile = c.get(base+"/me").json()
    rows = c.get(base+"/audit").json()
    assert {r["hospital"] for r in rows} == {profile["hospital"]}
    with pytest.raises(ValueError):
        change(database, profile["id"], True)
    database.execute(text("UPDATE staff SET verified=true WHERE id=:id"), profile)
    change(database, profile["id"], True)
    assert c.get(base+"/me").status_code == 401
    assert c.post(base+"/login", json=dict(email=profile["email"], password="test-password-only")).is_success
    result = c.get(base+"/audit")
    assert len({r["hospital"] for r in result.json()}) == 2
    assert "password_hash" not in result.text and profile["email"] not in result.text
    assert c.get(base+"/audit?before=0").status_code == 422


def test_limit_persists_across_requests():
    bucket = uuid4().hex
    throttle("test",bucket,1)
    with pytest.raises(HTTPException) as exc:
        throttle("test",bucket,1)
    assert exc.value.status_code == 429
