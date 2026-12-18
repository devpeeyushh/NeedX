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

## Shared Command Center

Build the frontend from the project root with npm run setup and npm run build before starting FastAPI. Open http://127.0.0.1:8000/dashboard?shared=1 and paste the reader key into the form. The key stays in memory until a reload or disconnect. Revocation takes effect on the next request. Refresh fetches the latest balances. The regular /dashboard route, Simulator, network story and offline file still use browser-local demo data.

For the integration test, start Uvicorn on port 8017 against a seeded test database. With the Python environment active and DATABASE_URL set, run node shared.test.js from frontend. The test creates and revokes an isolated reader.

## Hospital accounts

Run python -m app.staff 1 to issue a single-use administrator invitation for hospital 1, or python -m app.staff new to authorize a new synthetic hospital. Share the invitation privately. Invitations expire after 24 hours. Administrators can invite managers and viewers for their own hospital. Sessions expire after eight hours. Use only synthetic data and local test credentials. Serve over HTTPS beyond loopback.

New facilities start with zero balances for the catalog. They are excluded from the forecast network until consumption history is available. Run the fixture tests on a fresh test database before onboarding new facilities or changing balances.
