# Phase 6 deployment and recovery

This optional stack serves the combined API and frontend from one hostname. It is separate from the existing Vercel site and the localhost demo. Use synthetic data only. No cloud accounts are created by this repository.

## Prepare an isolated host

Use Docker Compose on Linux with DNS for a dedicated hostname and incoming TCP ports 80 and 443. Leave the existing Vercel hostname alone. Caddy terminates TLS and proxies WebSockets. The API only trusts proxy headers from the gateway at 172.29.83.2. If the network conflicts, update both the subnet and the trusted gateway address. The database has no published port.

From the project root, create a private configuration file once.

    umask 077
    cp -n deploy/production.env.example .env.production
    chmod 600 .env.production

Fill every blank value privately. Set NEEDX_DOMAIN to a bare hostname. Generate two independent random hex passwords with `openssl rand -hex 32`. The postgres operator uses POSTGRES_PASSWORD. The application uses APP_PASSWORD. These values initialize an empty volume. Changing an environment variable alone will not rotate database credentials. Provide an SMTP server supporting implicit TLS, a login and an authorized sender. Single-quote values containing dollar signs. Keep secrets outside Git and restrict access to Docker.

    dc() { docker compose --env-file .env.production -f compose.production.yaml "$@"; }
    dc config --quiet
    dc up -d --build --wait
    dc ps
    dc exec api python -m app.staff 1

Use the last command privately. It prints a one-time administrator invitation for hospital 1. Visit /staff over HTTPS, choose Register, request an email code, and enter both codes. Visit /ready to check database and migration readiness. Confirm that the workspace reaches Live, verify a second session and test recovery with a controlled mailbox. Check the gateway certificate and alerts for failing backups before allowing other testers. The API starts in production mode, migrates the database and seeds the synthetic dataset. Avoid using an existing unrelated database. Use `dc down` to stop the stack and keep volumes.

## Access and limits

Production requires SMTP configuration and a verified staff email. A previously unverified account needs a code at login. Codes expire after 15 minutes and a new code replaces the previous one for that address and purpose. Resetting a password ends existing sessions. Failed email delivery is logged server-side without codes. Delivery runs in-process with no persistent retry queue.

Hospital administrators can view Audit for their own hospital. An operator can grant or remove read-only cross-hospital audit access for an administrator using the numeric staff ID. Granting requires a verified account. Either change ends that user's sessions. These commands do not expand inventory write access.

    dc exec api python -m app.regional grant 123
    dc exec api python -m app.regional remove 123

The audit log starts at migration 008. It records successful staff actions, stock movement and transfer references. It does not reconstruct old events or log all failed attempts. Operator actions display the affected staff ID. The log is stored in the application database and is not tamper-proof.

Limits use shared ten-minute windows. Authentication allows 60 requests per client IP, 12 sign-in attempts per address and four email requests per address. Production also limits staff writes, shared reader requests and socket connections by IP. Account for shared hospital gateways and test expected load. The read-only reader key remains a separate network-wide credential. Protect it and revoke unused keys.

## Backups and recovery drill

The backup service creates a PostgreSQL archive on startup and daily, keeps approximately 14 days, and checks archive catalogs. Sessions, reader keys, invitations, mail codes and throttle buckets are excluded. Archives include account hashes, email addresses and stock history. Protect the volume and arrange separate encrypted off-host storage and alerting before relying on these backups. Host failure can destroy both local volumes.

Run a manual backup or list recent archives with the same dc function.

    dc exec backup sh /ops/backup.sh once
    dc exec backup ls -lt /backups

Restore only trusted archives. Use a new database name beginning with needx_restore_ and replace the sample filename with a listed archive. This drill leaves the live database untouched.

    dc exec db createdb -U postgres -O needx needx_restore_drill
    dc exec backup sh /ops/restore.sh needx_restore_drill /backups/needx-YYYYMMDDTHHMMSSZ.dump

The restore script requires an empty public schema, restores in one transaction and checks balances and excluded account data. Compare counts and recent transfers against the expected recovery point, then test with an isolated application instance. For a real cutover, pause writes, preserve the original database, and explicitly select the reviewed recovery database in the API URL and backup PGDATABASE before restarting. Replace reader credentials, review restored accounts and issue new invitations as needed. Do not switch production over as part of a drill.

## Before any real-world deployment

This is a synthetic training system. Independent access review, privacy and retention review, monitored off-host backups, a tested recovery objective and a deployment-specific security assessment are still needed. No patient data should be entered.
