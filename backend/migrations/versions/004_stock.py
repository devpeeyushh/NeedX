"""Keep a ledger of staff inventory changes and reserve approved stock."""
from alembic import op

revision = "004"
down_revision = "003"


def upgrade():
    op.execute("""
        ALTER TABLE inventory ADD COLUMN reserved integer NOT NULL DEFAULT 0
            CHECK (reserved >= 0 AND reserved <= stock);
        CREATE TABLE movements (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            actor bigint NOT NULL REFERENCES staff,
            facility_id integer NOT NULL,
            medicine_id text NOT NULL,
            kind text NOT NULL CHECK (kind IN ('receipt','usage','loss','dispatch','delivery')),
            delta integer NOT NULL CHECK (delta <> 0),
            balance numeric NOT NULL CHECK (balance >= 0),
            note text NOT NULL,
            request_id uuid UNIQUE NOT NULL,
            recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            FOREIGN KEY (facility_id,medicine_id) REFERENCES inventory
        );
        CREATE INDEX movements_history ON movements (facility_id, id DESC)
    """)


def downgrade():
    op.execute("DROP TABLE movements; ALTER TABLE inventory DROP COLUMN reserved")
