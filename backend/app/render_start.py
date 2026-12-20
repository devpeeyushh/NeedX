"""Entrypoint for one Render web service behind Render's managed TLS endpoint."""
import os

from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url
from starlette.datastructures import Headers
from starlette.responses import PlainTextResponse
import uvicorn


def validate(env):
    required = ("DATABASE_URL", "RESEND_API_KEY", "RESEND_FROM", "RENDER_EXTERNAL_HOSTNAME")
    for key in required:
        if not env.get(key, "").strip():
            raise RuntimeError("Missing Render setting: "+key)
    if env.get("NEEDX_ENV") != "production":
        raise RuntimeError("Render requires NEEDX_ENV=production")
    url = make_url(env["DATABASE_URL"])
    if (url.get_backend_name() not in ("postgres", "postgresql") or not url.host
            or "-pooler." in url.host or not url.database):
        raise RuntimeError("Use the direct Neon PostgreSQL connection string. Disable pooling.")
    if url.query.get("sslmode") not in ("require", "verify-ca", "verify-full"):
        raise RuntimeError("Keep the TLS settings from Neon's connection string.")


class RenderIngress:
    """Only serve the configured public origin. Do not trust caller-provided client IPs."""
    def __init__(self, app, hostname):
        self.app = app
        self.hostname = hostname.lower()

    async def __call__(self, scope, receive, send):
        kind = scope["type"]
        if kind in ("http", "websocket") and scope["path"] not in ("/health", "/ready"):
            headers = Headers(scope=scope)
            # Public HTTP is redirected at Render's edge. Reject a conflicting scheme.
            if (headers.get("host","").lower() != self.hostname
                    or headers.get("x-forwarded-proto","https").lower() not in ("https","wss")):
                if kind == "websocket":
                    await send({"type":"websocket.close", "code":1008})
                else:
                    await PlainTextResponse("Invalid public origin", status_code=400)(scope,receive,send)
                return
            scope = dict(scope, scheme="wss" if kind=="websocket" else "https")
        await self.app(scope,receive,send)


def initialize():
    from app.db import engine
    from app.seed import seed

    # Serialize bootstrap across replicas. The lock is released on exit or disconnect.
    with engine.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(721009,12)"))
        command.upgrade(Config("alembic.ini"), "head")
        print(seed(), flush=True)


def main():
    validate(os.environ)
    initialize()
    from app.main import app
    origin = os.environ["RENDER_EXTERNAL_HOSTNAME"]
    uvicorn.run(RenderIngress(app, origin), host="0.0.0.0", port=int(os.getenv("PORT","10000")),
                proxy_headers=False, ws_max_size=4096, access_log=False)


if __name__ == "__main__":
    main()
