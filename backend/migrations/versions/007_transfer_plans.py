"""Identify requests created together and preserve reserve checks at approval."""
from alembic import op

revision = "007"
down_revision = "006"


def upgrade():
    op.execute("ALTER TABLE transfers ADD COLUMN plan_id uuid")
    op.execute("CREATE INDEX transfer_plans ON transfers(plan_id) WHERE plan_id IS NOT NULL")


def downgrade():
    op.execute("ALTER TABLE transfers DROP COLUMN plan_id")
