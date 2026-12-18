# Shared inventory

Run from backend with Python 3.12 and an empty PostgreSQL 17 database. Supply DATABASE_URL through your environment. Use a dedicated test database for tests.

    python -m pip install -r requirements-test.txt
    python -m alembic upgrade head
    python -m app.seed
    python -m pytest

The import is transactional. Repeating the same import leaves balances alone. Conflicting data fails the import.

data/history.csv has no header. Each row contains a facility ID, medicine ID and 90 daily usage counts from oldest to newest. January 1, 2025 is an artificial starting date. The importer compares the latest seven observations of every pair to data/sample.json. All data is synthetic.
