"""Hospital supplier directory and purchase ledger."""
from alembic import op

revision = "010"
down_revision = "009"


def upgrade():
    op.execute("""
        CREATE TABLE suppliers (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            facility_id integer REFERENCES facilities NOT NULL,
            name text NOT NULL, contact text NOT NULL, lead integer NOT NULL CHECK(lead BETWEEN 0 AND 365),
            active boolean NOT NULL DEFAULT true, UNIQUE(facility_id,id)
        );
        CREATE UNIQUE INDEX vendor_name ON suppliers(facility_id,lower(name));
        CREATE TABLE purchases (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            facility_id integer NOT NULL, supplier bigint NOT NULL, medicine_id text NOT NULL,
            units integer NOT NULL CHECK(units>0), cost numeric(14,2) NOT NULL CHECK(cost>=0),
            status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','ordered','received','cancelled')),
            request_id uuid UNIQUE NOT NULL, created timestamptz NOT NULL DEFAULT now(),
            expected date, received timestamptz, movement bigint UNIQUE REFERENCES movements,
            FOREIGN KEY (facility_id,supplier) REFERENCES suppliers(facility_id,id),
            FOREIGN KEY (facility_id,medicine_id) REFERENCES inventory
        );
        CREATE INDEX facility_orders ON purchases(facility_id,medicine_id,status);
    """)


def downgrade():
    op.execute("DROP TABLE purchases,suppliers")
