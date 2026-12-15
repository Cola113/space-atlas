#!/bin/sh
set -eu
[ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/space-atlas ] || exit 0
# systemd re-reads the credentials on restart. Keep the UDP socket active.
systemctl try-restart space-atlas-http3.service
