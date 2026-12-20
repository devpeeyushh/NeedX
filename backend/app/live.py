"""One PostgreSQL listener per worker. Sockets receive hints, HTTP owns state."""
import asyncio
from contextlib import asynccontextmanager, suppress
import json
import logging
from threading import Event, Thread

import psycopg
from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy import text

from app.db import engine
from app.briefs import schedule
from app.access import production, mail_enabled, throttle
from app.readers import digest

log = logging.getLogger(__name__)


def publish(db, kind, hospitals, **details):
    payload = json.dumps(dict(kind=kind, hospitals=hospitals, **details))
    # PostgreSQL discards notifications if the enclosing transaction rolls back.
    db.execute(text("SELECT pg_notify('needx_changes', :data)"), {"data": payload})


def listen(loop, distribute, stop):
    url = engine.url.set(drivername="postgresql").render_as_string(hide_password=False)
    while not stop.is_set():
        try:
            with psycopg.connect(url, autocommit=True, connect_timeout=5) as connection:
                connection.execute("LISTEN needx_changes")
                loop.call_soon_threadsafe(distribute, {"kind": "sync"})
                while not stop.is_set():
                    for notice in connection.notifies(timeout=1):
                        loop.call_soon_threadsafe(distribute, json.loads(notice.payload))
                        if stop.is_set():
                            return
        except (psycopg.Error, ValueError):
            log.warning("Inventory listener disconnected. Retrying.")
            loop.call_soon_threadsafe(distribute, {"kind": "offline"})
            stop.wait(2)


class Feed:
    def __init__(self):
        self.online = False
        self.clients = set()

    def distribute(self, change):
        if change["kind"] in ("offline", "sync"):
            self.online = change["kind"] == "sync"
        for queue in self.clients:
            if queue.full():
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait({"kind": "sync" if self.online else "offline"})
            else:
                queue.put_nowait(change)


@asynccontextmanager
async def lifespan(app):
    if production() and not mail_enabled():
        raise RuntimeError("Production requires Resend or SMTP configuration")
    feed = app.state.feed = Feed()
    stop = Event()
    worker = Thread(target=listen, args=(asyncio.get_running_loop(), feed.distribute, stop), daemon=True)
    worker.start()
    reports = Thread(target=schedule, args=(stop,), daemon=True)
    reports.start()
    try:
        yield
    finally:
        stop.set()
        await asyncio.to_thread(worker.join, 6)
        await asyncio.to_thread(reports.join, 6)


def identity(scope, fingerprint):
    with engine.connect() as db:
        if scope == "reader":
            return db.scalar(text("""
                SELECT -1 FROM readers WHERE token_hash=:key AND expires_at>now()
            """), {"key": fingerprint})
        return db.scalar(text("""
            SELECT s.facility_id FROM staff_sessions t JOIN staff s ON s.id=t.staff_id
            WHERE t.fingerprint=:key AND t.expires_at>now() AND (s.verified OR :demo)
        """), {"key": fingerprint, "demo": not production()})


def scoped(change, facility):
    if change["kind"] == "logistics" and facility not in change["hospitals"]:
        return {"kind":"map"} if facility == -1 else None
    if change["kind"] == "purchasing" and facility not in change["hospitals"]:
        return None
    if facility == -1 or facility in change.get("hospitals", ()):
        return change
    if change["kind"] in ("offline", "sync", "ping", "directory"):
        return change
    # Other hospitals can refresh the public risk layer without learning
    # who requested a transfer or what stock was moved.
    if change["kind"] == "stock" or change.get("status") in ("approved", "cancelled", "received", "dispatched"):
        return {"kind": "map"}
    return None


async def stream(socket: WebSocket):
    expected = ("https" if socket.url.scheme == "wss" else "http") + "://" + socket.url.netloc
    if (production() and socket.url.scheme != "wss") or socket.headers.get("origin") != expected:
        await socket.close(code=1008)
        return
    if production():
        from fastapi import HTTPException
        try:
            await asyncio.to_thread(throttle, "socket", socket.client.host, 120)
        except HTTPException:
            await socket.close(code=1008)
            return
    await socket.accept()
    feed = socket.app.state.feed
    queue = asyncio.Queue(maxsize=32)
    closed = None
    try:
        hello = await asyncio.wait_for(socket.receive_json(), 8)
        if not isinstance(hello, dict) or hello.get("scope") not in ("reader", "staff"):
            await socket.close(code=4401)
            return
        scope = hello["scope"]
        token = hello.get("key") if scope == "reader" else socket.cookies.get("needx_staff")
        if not isinstance(token, str) or not 1 <= len(token) <= 128:
            await socket.close(code=4401)
            return
        key = digest(token)
        feed.clients.add(queue)
        queue.put_nowait({"kind": "sync" if feed.online else "offline"})
        closed = asyncio.create_task(socket.receive())
        while True:
            pending = asyncio.create_task(queue.get())
            try:
                done, _ = await asyncio.wait([pending, closed], timeout=15,
                                             return_when=asyncio.FIRST_COMPLETED)
                if closed in done:
                    if closed.result()["type"] != "websocket.disconnect":
                        await socket.close(code=1008)
                    return
                event = pending.result() if pending in done else {"kind": "ping"}
            finally:
                pending.cancel()
            facility = await asyncio.to_thread(identity, scope, key)
            if facility is None:
                await socket.close(code=4401)
                return
            message = scoped(event, facility)
            if message:
                await socket.send_json(message)
    except (ValueError, TimeoutError):
        await socket.close(code=1008)
    except WebSocketDisconnect:
        pass
    finally:
        feed.clients.discard(queue)
        if closed:
            closed.cancel()
            with suppress(asyncio.CancelledError, WebSocketDisconnect):
                await closed
