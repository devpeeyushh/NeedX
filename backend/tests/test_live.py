import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.live import scoped, Feed
from app.main import app

path = "/api/v1/staff/live"


def test_socket_requires_origin_and_credentials():
    with TestClient(app) as client:
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(path, headers={"Origin": "https://outside.invalid"}):
                pass
        with client.websocket_connect(path, headers={"Origin": "http://testserver"}) as ws:
            ws.send_json({"scope": "reader", "key": "invalid"})
            assert ws.receive()["code"] == 4401


def test_private_notifications():
    change = {"kind": "transfer", "hospitals": [1, 2], "status": "pending", "transfer": 90}
    assert scoped(change, 1) == scoped(change, 2) == change
    assert scoped(change, 3) is None
    assert scoped(dict(change, status="approved"), 3) == {"kind": "map"}
    assert scoped({"kind": "stock", "hospitals": [2], "medicine": "MED_02"}, 1) == {"kind": "map"}


def test_slow_client_resync():
    from asyncio import Queue
    feed = Feed()
    client = Queue(maxsize=1)
    feed.clients.add(client)
    feed.distribute({"kind": "sync"})
    feed.distribute({"kind": "stock"})
    assert client.get_nowait() == {"kind": "sync"}


def test_only_committed_notifications_reach_reader():
    from uuid import uuid4
    from app.db import engine
    from app.live import publish
    from app.readers import issue, revoke

    name = uuid4().hex
    try:
        with TestClient(app) as client:
            with client.websocket_connect(path, headers={"Origin": "http://testserver"}) as ws:
                ws.send_json({"scope": "reader", "key": issue(name)})
                initial = ws.receive_json()
                if initial["kind"] == "offline":
                    initial = ws.receive_json()
                assert initial["kind"] == "sync"
                with engine.connect() as db:
                    publish(db, "stock", [1], action="rollback")
                    db.rollback()
                    publish(db, "stock", [1], action="receipt")
                    db.commit()
                assert ws.receive_json()["action"] == "receipt"
                revoke(name)
                with engine.begin() as db:
                    publish(db, "stock", [1], action="loss")
                assert ws.receive()["code"] == 4401
    finally:
        revoke(name)
