"""Shared access controls for hospital accounts."""
import logging
import os
import secrets
import smtplib
import ssl
from email.message import EmailMessage

from fastapi import HTTPException
from sqlalchemy import text

from app.db import engine
from app.readers import digest


def production():
    mode = os.getenv("NEEDX_ENV", "demo")
    if mode not in ("demo", "production"):
        raise RuntimeError("Set NEEDX_ENV to demo or production")
    return mode == "production"


def mail_enabled():
    return all(os.getenv("SMTP_"+k) for k in ("HOST", "USER", "PASSWORD", "FROM"))


def audit(db, actor, action, reference=None):
    db.execute(text("""
        INSERT INTO audit (actor,facility_id,action,reference)
        SELECT id,facility_id,:action,:ref FROM staff WHERE id=:actor
    """), dict(actor=actor, action=action, ref=str(reference) if reference is not None else None))


def throttle(scope, identity, limit):
    # Commit separately so a rejected login still consumes an attempt.
    with engine.begin() as db:
        db.execute(text("DELETE FROM auth_limits WHERE expires_at<=now()"))
        hits = db.scalar(text("""
            INSERT INTO auth_limits AS a VALUES (:key,1,now()+interval '10 minutes')
            ON CONFLICT (key) DO UPDATE SET hits=a.hits+1 RETURNING hits
        """), dict(key=digest(scope+":"+identity)))
    if hits > limit:
        raise HTTPException(429, "Too many attempts. Try again later.", headers={"Retry-After":"600"})


def send_code(email, purpose, code):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = email
    message["Subject"] = "NeedX password reset" if purpose == "reset" else "Verify your NeedX email"
    message.set_content(f"Your one-time NeedX code is {code}\nIt expires in 15 minutes. "
                        "Ignore this message if you did not request it.")
    try:
        with smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "465")),
                             context=ssl.create_default_context(), timeout=10) as server:
            server.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            server.send_message(message)
    except (OSError, ValueError):
        logging.getLogger(__name__).error("Mail delivery failed. Check SMTP configuration.")


def issue_code(db, email, purpose, tasks):
    if not mail_enabled():
        raise HTTPException(503, "Email delivery is not configured.")
    db.execute(text("DELETE FROM mail_codes WHERE expires_at<=now()"))
    code = secrets.token_urlsafe(18)
    db.execute(text("""
        INSERT INTO mail_codes (email,purpose,fingerprint) VALUES (:email,:purpose,:fingerprint)
        ON CONFLICT (email,purpose) DO UPDATE
        SET fingerprint=excluded.fingerprint, expires_at=excluded.expires_at
    """), dict(email=email, purpose=purpose, fingerprint=digest(code)))
    tasks.add_task(send_code, email, purpose, code)


def consume(db, email, purpose, code):
    consumed = db.scalar(text("""
        DELETE FROM mail_codes WHERE email=:email AND purpose=:purpose
        AND fingerprint=:fingerprint AND expires_at>now() RETURNING 1
    """), dict(email=email, purpose=purpose, fingerprint=digest(code)))
    if not consumed:
        raise HTTPException(400, "Invalid or expired email code.")
