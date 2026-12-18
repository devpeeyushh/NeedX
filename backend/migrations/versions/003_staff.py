"""Invite-based hospital onboarding and expiring staff sessions."""
from alembic import op

revision = "003"
down_revision = "002"


def upgrade():
    op.execute("""
        CREATE SEQUENCE facility_ids;
        SELECT setval('facility_ids', coalesce(max(id), 0) + 1, false) FROM facilities;
        CREATE TABLE staff (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            email text UNIQUE NOT NULL,
            password_hash text NOT NULL,
            facility_id integer NOT NULL REFERENCES facilities,
            role text NOT NULL CHECK (role IN ('admin','manager','viewer'))
        );
        CREATE TABLE invitations (
            fingerprint text PRIMARY KEY,
            facility_id integer REFERENCES facilities,
            role text NOT NULL CHECK (role IN ('admin','manager','viewer')),
            expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
            CHECK (facility_id IS NOT NULL OR role = 'admin')
        );
        CREATE TABLE staff_sessions (
            fingerprint text PRIMARY KEY,
            staff_id bigint NOT NULL REFERENCES staff ON DELETE CASCADE,
            expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours'
        );
    """)


def downgrade():
    op.execute("DROP TABLE staff_sessions, invitations, staff; DROP SEQUENCE facility_ids")
