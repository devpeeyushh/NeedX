"""Issue or revoke per-reader keys without storing the raw credentials."""
import argparse
from hashlib import sha256
import secrets

from sqlalchemy import text

from app.db import engine


def digest(token):
    return sha256(token.encode()).hexdigest()


def issue(username):
    token = secrets.token_urlsafe(32)
    with engine.begin() as db:
        db.execute(text("""
            INSERT INTO readers VALUES (:name, :digest, now() + interval '7 days')
            ON CONFLICT (username) DO UPDATE
            SET token_hash = excluded.token_hash, expires_at = excluded.expires_at
        """), {"name": username, "digest": digest(token)})
    return token


def revoke(username):
    with engine.begin() as db:
        db.execute(text("DELETE FROM readers WHERE username=:name"), {"name": username})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["issue", "revoke"])
    parser.add_argument("username")
    args = parser.parse_args()
    if args.action == "issue":
        print(issue(args.username))
    else:
        revoke(args.username)
