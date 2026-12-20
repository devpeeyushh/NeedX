from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from sqlalchemy import text
from app.readers import digest, issue, revoke
from app.main import app
from app.render_start import RenderIngress, validate


def test_console_credentials(database):
    scripts = Path(__file__).resolve().parents[2]/"deploy"/"render"
    invitation = database.execute(text((scripts/"invite.sql").read_text())).one()
    assert database.scalar(text("SELECT facility_id FROM invitations WHERE fingerprint=:key"),
                           {"key":digest(invitation.invitation_code)}) == 1
    query = text((scripts/"reader.sql").read_text())
    old = database.execute(query).one()
    new = database.execute(query).one()
    assert old.reader_key != new.reader_key
    assert database.scalar(text("SELECT token_hash FROM readers WHERE username='presentation'")) == digest(new.reader_key)


def test_render_configuration():
    env = dict(NEEDX_ENV="production", RESEND_FROM="demo@example.org", RESEND_API_KEY="test",
               RENDER_EXTERNAL_HOSTNAME="test.onrender.com",
               DATABASE_URL="postgresql://user:example@ep-demo.neon.tech/db?sslmode=require&channel_binding=require")
    validate(env)
    for patch in (dict(RESEND_API_KEY=""),dict(NEEDX_ENV="demo"),
                  dict(DATABASE_URL=env["DATABASE_URL"].replace("ep-demo","ep-demo-pooler")),
                  dict(DATABASE_URL=env["DATABASE_URL"].split("?")[0])):
        with pytest.raises(RuntimeError):
            validate({**env,**patch})


def test_https_and_wss(monkeypatch):
    monkeypatch.setenv("NEEDX_ENV","production")
    monkeypatch.setenv("RESEND_FROM","demo@example.org")
    monkeypatch.setenv("RESEND_API_KEY","test")
    host="needx-test.onrender.com"
    with TestClient(RenderIngress(app,host),base_url="http://"+host,client=(uuid4().hex,5000)) as c:
        assert c.get("/health",headers={"host":"internal"}).is_success
        assert c.get("/ready").is_success
        assert c.get("/api/v1/staff/access",headers={"host":"other"}).status_code==400
        assert c.get("/api/v1/staff/access",headers={"x-forwarded-proto":"http"}).status_code==400
        result=c.get("/api/v1/staff/access",headers={"x-forwarded-proto":"https"})
        assert result.json()==dict(required=True,email=True)
        assert "strict-transport-security" in result.headers
        with c.websocket_connect("ws://"+host+"/api/v1/staff/live",headers={"origin":"https://"+host}) as ws:
            ws.send_json({"scope":"reader","key":"unissued"})
            assert ws.receive()["code"]==4401
        username = uuid4().hex
        try:
            key = issue(username)
            with c.websocket_connect("ws://"+host+"/api/v1/staff/live",headers={"origin":"https://"+host}) as ws:
                ws.send_json({"scope":"reader","key":key})
                event = ws.receive_json()
                if event["kind"]=="offline":
                    event=ws.receive_json()
                assert event["kind"]=="sync"
        finally:
            revoke(username)
