#!/bin/sh
# Require an empty, separately created destination. Never overwrite active data.
set -eu
target=${1:?Pass the empty recovery database name}
file=${2:?Pass the archive path}
case "$target" in needx_restore_*) ;; *) echo 'Expected needx_restore_ prefix' >&2; exit 1;; esac
case "$target" in *[!a-zA-Z0-9_]*) exit 1;; esac
test "$target" != "$PGDATABASE"
test -f "$file"
test "$(psql -XAt -v ON_ERROR_STOP=1 -d "$target" -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 0
pg_restore --exit-on-error --single-transaction --no-acl --no-owner -d "$target" "$file"
psql -X -v ON_ERROR_STOP=1 -d "$target" <<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM inventory)
       OR NOT EXISTS (SELECT 1 FROM dataset)
       OR EXISTS (SELECT 1 FROM staff_sessions)
       OR EXISTS (SELECT 1 FROM readers)
       OR EXISTS (SELECT 1 FROM invitations)
       OR EXISTS (SELECT 1 FROM mail_codes)
       OR EXISTS (SELECT 1 FROM inventory WHERE stock < reserved) THEN
        RAISE EXCEPTION 'Recovery checks failed';
    END IF;
END $$;
SELECT version_num FROM alembic_version;
SELECT count(*) AS restored_balances FROM inventory;
SQL
