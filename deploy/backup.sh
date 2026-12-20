#!/bin/sh
set -eu
umask 077
mkdir -p /backups
snapshot() {
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    tmp="/backups/.needx-$stamp.tmp"
    pg_dump -Fc --no-acl --no-owner --exclude-table-data=staff_sessions \
        --exclude-table-data=mail_codes --exclude-table-data=auth_limits \
        --exclude-table-data=invitations --exclude-table-data=readers -f "$tmp"
    pg_restore -l "$tmp" >/dev/null
    mv "$tmp" "/backups/needx-$stamp.dump"
    find /backups -maxdepth 1 -name 'needx-*.dump' -type f -mtime +13 -delete
    echo "Verified archive catalog for $stamp"
}
snapshot
if [ "${1:-}" = once ]; then exit 0; fi
while sleep 86400; do snapshot; done
