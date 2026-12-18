# Shared inventory

Run from backend with Python 3.12 and an empty PostgreSQL 17 database. Supply DATABASE_URL through your environment. Use a dedicated test database for tests.

    python -m pip install -r requirements-test.txt
    python -m alembic upgrade head
    python -m app.seed
    python -m pytest

The import is transactional. Repeating the same import leaves balances alone. Conflicting data fails the import.

data/history.csv has no header. Each row contains a facility ID, medicine ID and 90 daily usage counts from oldest to newest. January 1, 2025 is an artificial starting date. The importer compares the latest seven observations of every pair to data/sample.json. All data is synthetic.

## Read-only API

    python -m app.readers issue analyst
    python -m uvicorn app.main --host 127.0.0.1 --port 8000

Open /docs and use Authorize with the issued key. Keys expire in seven days. Reissuing for the same username invalidates the previous key. Revoke with python -m app.readers revoke analyst. Each reader sees the entire synthetic network. Store keys privately and use HTTPS outside loopback.

The /api/v1 routes provide network, alerts, recommendations/{facility_id} and history/{facility_id}/{medicine_id}. The forecast still uses the most recent seven days with weights 1,1,2,2,4,4,6. The 90-day history is available for analysis. No stock write endpoints exist.
