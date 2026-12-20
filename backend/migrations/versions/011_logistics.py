"""Fleet availability, dispatched journeys and one-use handover credentials."""
from alembic import op

revision = "011"
down_revision = "010"


def upgrade():
    op.execute("""
        CREATE TABLE fleet (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            facility integer NOT NULL REFERENCES facilities,
            kind text NOT NULL CHECK(kind IN ('vehicle','driver')),
            label text NOT NULL,
            chilled boolean NOT NULL DEFAULT false,
            active boolean NOT NULL DEFAULT true,
            CHECK(kind='vehicle' OR NOT chilled)
        );
        CREATE UNIQUE INDEX fleet_labels ON fleet(facility,kind,lower(label));
        CREATE TABLE journeys (
            transfer bigint PRIMARY KEY REFERENCES transfers,
            vehicle bigint REFERENCES fleet,
            driver bigint REFERENCES fleet,
            urgent boolean NOT NULL,
            chilled boolean NOT NULL,
            route text NOT NULL,
            km numeric NOT NULL CHECK(km>=0),
            cost numeric NOT NULL CHECK(cost>=0),
            minutes integer NOT NULL CHECK(minutes>0),
            started timestamptz NOT NULL DEFAULT now(),
            finished timestamptz,
            delay integer NOT NULL DEFAULT 0 CHECK(delay>=0),
            stopped timestamptz,
            excursion boolean NOT NULL DEFAULT false,
            warning boolean NOT NULL DEFAULT false,
            proof text, valid_until timestamptz, confirmed_by bigint REFERENCES staff,
            CHECK((vehicle IS NULL)=(driver IS NULL))
        );
        CREATE UNIQUE INDEX one_vehicle ON journeys(vehicle) WHERE finished IS NULL;
        CREATE UNIQUE INDEX one_driver ON journeys(driver) WHERE finished IS NULL;
    """)


def downgrade():
    op.execute("DROP TABLE journeys, fleet")
