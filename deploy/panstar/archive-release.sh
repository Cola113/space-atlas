#!/usr/bin/env bash
set -euo pipefail
export AWS_SHARED_CREDENTIALS_FILE=/etc/space-atlas/r2.credentials
export AWS_DEFAULT_REGION=auto
export AWS_RETRY_MODE=standard
export AWS_MAX_ATTEMPTS=8
endpoint=$(</etc/space-atlas/r2.endpoint)
bucket=s3://space-atlas-release-assets
/opt/space-atlas/ops/bin/aws --endpoint-url "$endpoint" s3 sync "$1/" "$bucket/$2/" \
  --no-follow-symlinks --only-show-errors --cache-control 'public, max-age=31536000, immutable'
curl --fail --silent --show-error --retry 3 --max-time 10 \
  "https://atlas-assets.icola.cc/$2/deploy-revision.txt" | grep -Fx "$2"
