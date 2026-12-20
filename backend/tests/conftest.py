from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.db import engine
from app.main import app
from app.staff import transaction


@pytest.fixture
def database():
    with engine.connect() as db:
        outer = db.begin()

        def nested():
            with db.begin_nested():
                yield db

        app.dependency_overrides[transaction] = nested
        try:
            yield db
        finally:
            app.dependency_overrides.pop(transaction)
            outer.rollback()


@pytest.fixture
def staff_client(database):
    with TestClient(app, client=(uuid4().hex, 50000), headers={"X-NeedX": "staff"}) as client:
        yield client
