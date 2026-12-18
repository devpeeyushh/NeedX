"""Create inventory balances and daily consumption history."""

from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""
        CREATE TABLE facilities (
            id integer PRIMARY KEY,
            name text NOT NULL,
            type text NOT NULL,
            lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
            lon double precision NOT NULL CHECK (lon BETWEEN -180 AND 180)
        );
        CREATE TABLE medicines (
            id text PRIMARY KEY,
            name text UNIQUE NOT NULL,
            unit text NOT NULL
        );
        CREATE TABLE inventory (
            facility_id integer REFERENCES facilities,
            medicine_id text REFERENCES medicines,
            stock numeric NOT NULL CHECK (stock >= 0),
            PRIMARY KEY (facility_id, medicine_id)
        );
        CREATE TABLE consumption (
            facility_id integer,
            medicine_id text,
            day date NOT NULL,
            units integer NOT NULL CHECK (units >= 0),
            PRIMARY KEY (facility_id, medicine_id, day),
            FOREIGN KEY (facility_id, medicine_id) REFERENCES inventory
        );
        CREATE TABLE dataset (
            id boolean PRIMARY KEY DEFAULT TRUE CHECK (id),
            fingerprint text NOT NULL,
            first_day date NOT NULL
        );
    """)


def downgrade():
    op.execute("DROP TABLE dataset, consumption, inventory, medicines, facilities")
