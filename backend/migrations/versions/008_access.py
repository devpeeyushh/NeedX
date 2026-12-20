"""Account recovery, audit history and shared authentication limits."""
from alembic import op

revision = "008"
down_revision = "007"


def upgrade():
    op.execute("""
        ALTER TABLE staff ADD COLUMN verified boolean NOT NULL DEFAULT false;
        ALTER TABLE staff ADD COLUMN regional boolean NOT NULL DEFAULT false;
        CREATE TABLE mail_codes (
            email text NOT NULL, purpose text NOT NULL, fingerprint text NOT NULL,
            expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
            PRIMARY KEY (email,purpose)
        );
        CREATE TABLE auth_limits (
            key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
        );
        CREATE TABLE audit (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            actor bigint REFERENCES staff, facility_id integer REFERENCES facilities,
            action text NOT NULL, reference text, occurred_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX facility_audit ON audit(facility_id,id DESC);
        CREATE INDEX session_owner ON staff_sessions(staff_id);
        CREATE INDEX transfer_approval ON transfers(donor,medicine_id) WHERE status='approved';
    """)


def downgrade():
    op.execute("""
        DROP INDEX transfer_approval, session_owner;
        DROP TABLE audit, auth_limits, mail_codes;
        ALTER TABLE staff DROP COLUMN regional, DROP COLUMN verified
    """)
