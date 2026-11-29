#!/bin/sh
set -eu

if [ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/space-atlas ]; then
    systemctl try-restart space-atlas-http3.service
fi
