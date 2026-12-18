"""Revocable reader credentials for the synthetic network."""
from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""
        CREATE TABLE readers (
            username text PRIMARY KEY,
            token_hash text NOT NULL UNIQUE,
            expires_at timestamptz NOT NULL
        )
    """)


def downgrade():
    op.execute("DROP TABLE readers")
