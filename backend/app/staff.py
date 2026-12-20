"""Hospital access for the synthetic network. Issue initial invitations from the CLI."""
import argparse
import secrets
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, BackgroundTasks, Query, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr
from sqlalchemy import text

from app.db import engine
from app.access import audit, consume, issue_code, mail_enabled, production, throttle
from app.live import publish
from app.readers import digest

hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_hex(32))
cookie = "needx_staff"


def transaction():
    with engine.begin() as db:
        yield db


def require_header(request: Request):
    action = request.url.path.rstrip("/").split("/")[-1]
    if action in ("register", "login", "email-code", "reset-password"):
        throttle("auth-ip", request.client.host if request.client else "unknown", 60)
    elif production() and request.method != "GET":
        throttle("write", request.client.host, 300)
    if request.method != "GET" and request.headers.get("x-needx") != "staff":
        raise HTTPException(403, "Missing workspace header")


router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Credentials(BaseModel):
    verification: str = Field(default="", max_length=64)
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: SecretStr = Field(min_length=12, max_length=128)


class Facility(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=100)
    type: str = Field(min_length=2, max_length=60)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Registration(Credentials):
    code: str = Field(min_length=12, max_length=128)
    hospital: Facility | None = None


class Invitation(BaseModel):
    role: Literal["manager", "viewer"]


def invite(db, facility_id, role):
    code = secrets.token_urlsafe(24)
    db.execute(text("""
        INSERT INTO invitations (fingerprint, facility_id, role)
        VALUES (:hash, :facility, :role)
    """), {"hash": digest(code), "facility": facility_id, "role": role})
    return code


def current(request: Request, db=Depends(transaction)):
    user = db.execute(text("""
        SELECT s.id, s.email, s.role, s.verified, s.regional, s.facility_id, f.name AS hospital
        FROM staff_sessions t JOIN staff s ON s.id=t.staff_id
        JOIN facilities f ON f.id=s.facility_id
        WHERE t.fingerprint=:hash AND t.expires_at > now()
    """), {"hash": digest(request.cookies.get(cookie, ""))}).mappings().first()
    if not user or (production() and not user.verified):
        raise HTTPException(401, "Sign in to your hospital workspace.")
    expected = request.headers.get("x-staff-id")
    if expected and expected != str(user.id):
        raise HTTPException(401, "Account changed in another tab. Sign in again.")
    return dict(user)


def authorize(user, *roles):
    if user["role"] not in roles:
        raise HTTPException(403, "Your role cannot perform this action.")


def start_session(db, user_id, response, request):
    token = secrets.token_urlsafe(32)
    db.execute(text("DELETE FROM staff_sessions WHERE fingerprint=:old OR expires_at <= now()"),
               {"old": digest(request.cookies.get(cookie, ""))})
    db.execute(text("INSERT INTO staff_sessions (fingerprint,staff_id) VALUES (:hash,:id)"),
               {"hash": digest(token), "id": user_id})
    response.set_cookie(cookie, token, max_age=28800, httponly=True, samesite="strict",
                        secure=production() or request.url.scheme == "https", path="/api/v1/staff")
    return {"signed_in": True}


class MailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    purpose: Literal["verify", "reset"]


@router.get("/access")
def settings():
    return {"email": mail_enabled(), "required": production()}


def limit_mail(body: MailRequest):
    throttle("mail", str(body.email).lower(), 4)
    return body


@router.post("/email-code", status_code=202)
def email_code(tasks: BackgroundTasks, body=Depends(limit_mail), db=Depends(transaction)):
    email = str(body.email).lower()
    if not mail_enabled():
        raise HTTPException(503, "Email delivery is not configured.")
    if body.purpose == "verify" or db.scalar(text("SELECT 1 FROM staff WHERE email=:email"), {"email":email}):
        issue_code(db, email, body.purpose, tasks)
    return {"accepted": True}


@router.post("/reset-password")
def reset_password(body: Credentials, db=Depends(transaction)):
    email = str(body.email).lower()
    account = db.scalar(text("SELECT id FROM staff WHERE email=:email FOR UPDATE"), {"email": email})
    consume(db, email, "reset", body.verification)
    if not account:
        raise HTTPException(400, "Invalid or expired email code.")
    db.execute(text("UPDATE staff SET password_hash=:password,verified=true WHERE id=:id"),
               dict(password=hasher.hash(body.password.get_secret_value()), id=account))
    db.execute(text("DELETE FROM staff_sessions WHERE staff_id=:id"), {"id": account})
    db.execute(text("DELETE FROM mail_codes WHERE email=:email"), {"email":email})
    audit(db, account, "Password reset")
    return {"signed_in": False}


@router.post("/register", status_code=201)
def register(body: Registration, request: Request, response: Response, db=Depends(transaction)):
    if production() or body.verification:
        consume(db, str(body.email).lower(), "verify", body.verification)
    invitation = db.execute(text("""
        DELETE FROM invitations WHERE fingerprint=:hash AND expires_at > now()
        RETURNING facility_id, role
    """), {"hash": digest(body.code)}).first()
    if not invitation:
        raise HTTPException(400, "Invitation expired, invalid or already used.")
    facility = invitation.facility_id
    if facility is None:
        if not body.hospital:
            raise HTTPException(422, "Choose New hospital and enter its details.")
        facility = db.scalar(text("""
            INSERT INTO facilities VALUES (nextval('facility_ids'),:name,:type,:lat,:lon)
            RETURNING id
        """), body.hospital.model_dump())
        db.execute(text("INSERT INTO inventory SELECT :id, id, 0 FROM medicines"), {"id": facility})
        publish(db, "directory", [])
    elif body.hospital:
        raise HTTPException(422, "This code belongs to an existing hospital.")
    staff_id = db.scalar(text("""
        INSERT INTO staff (email,password_hash,facility_id,role)
        VALUES (:email,:password,:facility,:role) ON CONFLICT (email) DO NOTHING RETURNING id
    """), {"email": str(body.email).lower(), "password": hasher.hash(body.password.get_secret_value()),
           "facility": facility, "role": invitation.role})
    if not staff_id:
        raise HTTPException(409, "Email already registered.")
    if body.verification:
        db.execute(text("UPDATE staff SET verified=true WHERE id=:id"), {"id":staff_id})
    audit(db, staff_id, "Registered")
    return start_session(db, staff_id, response, request)


def limit_login(body: Credentials):
    throttle("sign-in", str(body.email).lower(), 12)
    return body


@router.post("/login")
def login(request: Request, response: Response, body=Depends(limit_login), db=Depends(transaction)):
    row = db.execute(text("SELECT id,password_hash,verified FROM staff WHERE email=:email FOR UPDATE"),
                     {"email": str(body.email).lower()}).first()
    try:
        if hasher.verify(row.password_hash if row else dummy, body.password.get_secret_value()) and row:
            if not row.verified and (production() or body.verification):
                if not body.verification:
                    raise HTTPException(403, "Verify your email before signing in.")
                consume(db, str(body.email).lower(), "verify", body.verification)
                db.execute(text("UPDATE staff SET verified=true WHERE id=:id"), {"id":row.id})
            audit(db, row.id, "Signed in")
            return start_session(db, row.id, response, request)
    except VerifyMismatchError:
        pass
    raise HTTPException(401, "Email or password incorrect.")


@router.post("/logout")
def logout(request: Request, response: Response, db=Depends(transaction)):
    actor = db.scalar(text("DELETE FROM staff_sessions WHERE fingerprint=:hash RETURNING staff_id"),
                      {"hash": digest(request.cookies.get(cookie, ""))})
    if actor:
        audit(db, actor, "Signed out")
    response.delete_cookie(cookie, path="/api/v1/staff")
    return {"signed_in": False}


@router.post("/revoke")
def revoke_sessions(response: Response, user=Depends(current), db=Depends(transaction)):
    db.execute(text("DELETE FROM staff_sessions WHERE staff_id=:id"), {"id": user["id"]})
    response.delete_cookie(cookie, path="/api/v1/staff")
    audit(db, user["id"], "Revoked all sessions")
    return {"signed_in": False}


@router.get("/audit")
def activity(before: int | None = Query(None, gt=0, le=9223372036854775807), user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    rows = db.execute(text("""
        SELECT a.id, a.action, a.actor, a.reference, a.occurred_at, f.name AS hospital
        FROM audit a JOIN facilities f ON a.facility_id=f.id
        WHERE (:regional OR a.facility_id=:facility)
          AND a.id < coalesce(CAST(:before AS bigint),9223372036854775807)
        ORDER BY a.id DESC LIMIT 50
    """), dict(regional=user["regional"], facility=user["facility_id"], before=before))
    return [dict(row) for row in rows.mappings()]


@router.get("/me")
def me(user=Depends(current)):
    return user


@router.post("/invitations", status_code=201)
def create_invitation(body: Invitation, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    audit(db, user["id"], "Invited " + body.role)
    return {"code": invite(db, user["facility_id"], body.role)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hospital", help="Existing facility ID or new")
    args = parser.parse_args()
    with engine.begin() as db:
        facility = None if args.hospital == "new" else int(args.hospital)
        code = invite(db, facility, "admin")
    print(code)
