"""Hospital access for the synthetic network. Issue initial invitations from the CLI."""
import argparse
import secrets
from typing import Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr
from sqlalchemy import text

from app.db import engine
from app.live import publish
from app.readers import digest

hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_hex(32))
cookie = "needx_staff"


def transaction():
    with engine.begin() as db:
        yield db


def require_header(request: Request):
    if request.method != "GET" and request.headers.get("x-needx") != "staff":
        raise HTTPException(403, "Missing workspace header")


router = APIRouter(prefix="/api/v1/staff", dependencies=[Depends(require_header)])


class Credentials(BaseModel):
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
        SELECT s.id, s.email, s.role, s.facility_id, f.name AS hospital
        FROM staff_sessions t JOIN staff s ON s.id=t.staff_id
        JOIN facilities f ON f.id=s.facility_id
        WHERE t.fingerprint=:hash AND t.expires_at > now()
    """), {"hash": digest(request.cookies.get(cookie, ""))}).mappings().first()
    if not user:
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
                        secure=request.url.scheme == "https", path="/api/v1/staff")
    return {"signed_in": True}


@router.post("/register", status_code=201)
def register(body: Registration, request: Request, response: Response, db=Depends(transaction)):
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
    return start_session(db, staff_id, response, request)


@router.post("/login")
def login(body: Credentials, request: Request, response: Response, db=Depends(transaction)):
    row = db.execute(text("SELECT id,password_hash FROM staff WHERE email=:email"),
                     {"email": str(body.email).lower()}).first()
    try:
        if hasher.verify(row.password_hash if row else dummy, body.password.get_secret_value()) and row:
            return start_session(db, row.id, response, request)
    except VerifyMismatchError:
        pass
    raise HTTPException(401, "Email or password incorrect.")


@router.post("/logout")
def logout(request: Request, response: Response, db=Depends(transaction)):
    db.execute(text("DELETE FROM staff_sessions WHERE fingerprint=:hash"),
               {"hash": digest(request.cookies.get(cookie, ""))})
    response.delete_cookie(cookie, path="/api/v1/staff")
    return {"signed_in": False}


@router.get("/me")
def me(user=Depends(current)):
    return user


@router.post("/invitations", status_code=201)
def create_invitation(body: Invitation, user=Depends(current), db=Depends(transaction)):
    authorize(user, "admin")
    return {"code": invite(db, user["facility_id"], body.role)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hospital", help="Existing facility ID or new")
    args = parser.parse_args()
    with engine.begin() as db:
        facility = None if args.hospital == "new" else int(args.hospital)
        code = invite(db, facility, "admin")
    print(code)
