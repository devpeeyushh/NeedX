#!/bin/sh
set -eu
psql -X -v ON_ERROR_STOP=1 --username postgres --dbname needx <<'SQL'
\getenv secret APP_PASSWORD
CREATE ROLE needx LOGIN PASSWORD :'secret' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER DATABASE needx OWNER TO needx;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
