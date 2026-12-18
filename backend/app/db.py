import os

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url


def connect():
    url = make_url(os.environ["DATABASE_URL"])
    if url.get_backend_name() not in ("postgresql", "postgres"):
        raise ValueError("NeedX requires PostgreSQL")
    return create_engine(url.set(drivername="postgresql+psycopg"), pool_pre_ping=True)


engine = connect()
