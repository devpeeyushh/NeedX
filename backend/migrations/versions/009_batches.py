"""Add dated lots without inventing dates or costs for existing balances."""
from alembic import op

revision = "009"
down_revision = "008"


def upgrade():
    op.execute("""
        CREATE FUNCTION stock_day() RETURNS date LANGUAGE sql STABLE AS
            $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;
        CREATE TABLE lots (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            facility_id integer NOT NULL,
            medicine_id text NOT NULL,
            batch text NOT NULL,
            manufactured date NOT NULL,
            expires date NOT NULL CHECK(expires > manufactured),
            units integer NOT NULL CHECK(units >= 0),
            cost numeric(14,2) CHECK(cost >= 0),
            FOREIGN KEY (facility_id,medicine_id) REFERENCES inventory
        );
        CREATE INDEX lot_fefo ON lots(facility_id,medicine_id,expires,id) WHERE units>0;
        CREATE TABLE allocations (
            movement bigint REFERENCES movements,
            lot bigint REFERENCES lots,
            units integer NOT NULL CHECK(units > 0),
            transfer bigint REFERENCES transfers,
            PRIMARY KEY (movement,lot)
        );
        CREATE INDEX dispatched_lots ON allocations(transfer) WHERE transfer IS NOT NULL;
        CREATE VIEW usable_inventory AS
        SELECT i.*, coalesce(l.expired,0) AS expired, coalesce(l.tracked,0) AS tracked,
               greatest(0,i.stock-i.reserved-coalesce(l.expired,0)) AS available
        FROM inventory i LEFT JOIN (
            SELECT facility_id,medicine_id, sum(units) AS tracked,
                   sum(units) FILTER (WHERE expires < stock_day()) AS expired
            FROM lots WHERE units>0 GROUP BY facility_id,medicine_id
        ) l USING(facility_id,medicine_id)
    """)


def downgrade():
    op.execute("DROP VIEW usable_inventory; DROP TABLE allocations,lots; DROP FUNCTION stock_day()")
