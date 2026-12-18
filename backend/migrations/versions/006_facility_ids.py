"""Repair ID allocation for installations seeded after staff migrations."""
from alembic import op

revision = "006"
down_revision = "005"


def upgrade():
    op.execute("""
        LOCK TABLE facilities IN EXCLUSIVE MODE;
        SELECT setval('facility_ids', max(id), true)
        FROM facilities
        HAVING max(id) >= (SELECT last_value FROM facility_ids)
    """)


def downgrade():
    # Advancing a sequence is safe across schema versions. Never rewind it.
    pass
