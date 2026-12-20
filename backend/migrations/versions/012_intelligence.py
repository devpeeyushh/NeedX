"""Daily regional snapshots and reviewed demand recommendations."""
from alembic import op

revision = "012"
down_revision = "011"


def upgrade():
    op.execute("""
        CREATE TABLE regional_briefs(
          day date PRIMARY KEY, captured timestamptz NOT NULL DEFAULT now(), summary jsonb NOT NULL
        );
        CREATE TABLE decisions(
          plan uuid PRIMARY KEY, facility integer NOT NULL REFERENCES facilities,
          actor bigint NOT NULL REFERENCES staff, medicine text NOT NULL REFERENCES medicines,
          horizon integer NOT NULL CHECK(horizon IN (7,14,30)),
          gap integer NOT NULL, outstanding integer NOT NULL, residual integer NOT NULL,
          created timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX recent_decisions ON decisions(facility,created DESC)
    """)


def downgrade():
    op.execute("DROP TABLE decisions, regional_briefs")
