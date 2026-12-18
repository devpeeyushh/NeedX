"""Track transfer requests and the staff responsible for each transition."""
from alembic import op

revision = "005"
down_revision = "004"


def upgrade():
    op.execute("""
        CREATE TABLE transfers (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            recipient integer NOT NULL REFERENCES facilities,
            donor integer NOT NULL REFERENCES facilities,
            medicine_id text NOT NULL REFERENCES medicines,
            units integer NOT NULL CHECK (units > 0),
            request_id uuid NOT NULL UNIQUE,
            status text NOT NULL DEFAULT 'pending' CHECK (
              status IN ('pending','approved','rejected','cancelled','dispatched','received')),
            CHECK (recipient <> donor)
        );
        CREATE INDEX transfers_donor ON transfers (donor, id DESC);
        CREATE INDEX transfers_recipient ON transfers (recipient, id DESC);
        CREATE TABLE transfer_events (
            transfer_id bigint REFERENCES transfers,
            status text,
            actor bigint NOT NULL REFERENCES staff,
            recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            PRIMARY KEY (transfer_id, status)
        )
    """)


def downgrade():
    op.execute("DROP TABLE transfer_events, transfers")
