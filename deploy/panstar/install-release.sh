#!/usr/bin/env bash
set -Eeuo pipefail

base=/srv/space-atlas
revision=${SSH_ORIGINAL_COMMAND:-${1:-}}
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected a full release revision' >&2; exit 2; }

exec 9>"$base/publish.lock"
flock -x 9
current=$(readlink "$base/current" || true)
previous=${current##*/}
release="$base/releases/$revision"
unit="space-atlas-cloud@$revision.service"
latest_commit() {
  git ls-remote https://github.com/Cola113/space-atlas.git refs/heads/main | cut -f1
}
if [[ $previous == "$revision" ]]; then
  cat >/dev/null
  echo "Already live: $revision"
  exit
fi

if [[ -e $release ]]; then
  systemctl disable --now "$unit" >/dev/null 2>&1 || true
  rm -rf -- "$release"
fi
staging=$(mktemp -d "$base/releases/.incoming.XXXXXXXX")
switched=0
verified=0
installed=0
point_to() {
  ln -sfn "releases/$1" "$base/.next"
  mv -Tf "$base/.next" "$base/current"
}
cleanup() {
  status=$?
  trap - EXIT
  if (( status != 0 && verified == 0 )); then
    if (( switched )); then
      if [[ -n $previous ]]; then point_to "$previous"; else rm -f "$base/current"; fi
    fi
    if (( installed )); then
      systemctl disable --now "$unit" >/dev/null 2>&1 || true
      rm -rf -- "$release"
    fi
  fi
  rm -rf -- "$staging"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

python3 -c '
import sys, tarfile
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|gz") as archive:
    archive.extractall(sys.argv[1], filter="data")
' "$staging"
[[ $(<"$staging/dist/deploy-revision.txt") == "$revision" ]]
for scene in solar-system black-hole orion-nebula whirlpool-galaxy; do
  test -s "$staging/dist/$scene/index.html"
  grep -Fq "/__atlas/$revision/assets/" "$staging/dist/$scene/index.html"
done
test -s "$staging/dist/surface/triton.webp"
test -s "$staging/dist/ephemeris/saturn/1971.bin"

chmod 0755 "$staging"
mv "$staging" "$release"
installed=1
install -d -o space-atlas -g www-data -m 0770 "$release/cloud-cache"
if [[ -n $previous ]]; then
  rsync -r --exclude='*.tmp' "$base/releases/$previous/cloud-cache/" "$release/cloud-cache/"
  chown -R space-atlas:www-data "$release/cloud-cache"
fi
ln -s "/run/space-atlas-$revision/cloud.sock" "$release/cloud.sock"
export PATH="/opt/space-atlas/node/bin:$PATH"
(
  cd "$release"
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund
)

# Archive all files before publishing the HTML that references this revision.
/usr/local/lib/space-atlas/archive-release "$release/dist" "$revision"
systemctl enable --now "$unit"
socket="$release/cloud.sock"
for attempt in {1..30}; do
  if curl --fail --silent --max-time 2 --unix-socket "$socket" http://localhost/api/clouds > /dev/null; then
    break
  fi
  sleep 1
done
curl --fail --silent --show-error --max-time 3 --unix-socket "$socket" http://localhost/api/clouds >/dev/null

if [[ -n ${SSH_ORIGINAL_COMMAND:-} ]] && [[ $(latest_commit) != "$revision" ]]; then
  echo "The candidate is no longer on main: $revision" >&2
  exit 1
fi

point_to "$revision"
switched=1
for domain in space.colafun.xyz atlas.icola.cc; do
  origin="https://$domain"
  curl_args=(--fail --silent --show-error --max-time 8 --resolve "$domain:443:127.0.0.1")
  [[ $(curl "${curl_args[@]}" -o /dev/null -w '%{redirect_url}' "$origin/") == "$origin/solar-system/" ]]
  [[ $(curl "${curl_args[@]}" "$origin/deploy-revision.txt") == "$revision" ]]
done
for scene in solar-system black-hole orion-nebula whirlpool-galaxy; do
  html=$(curl --fail --silent --show-error --max-time 8 "http://127.0.0.1:8450/$scene/")
  [[ $html == *"/__atlas/$revision/assets/"* ]]
done
curl --fail --silent --show-error --max-time 8 -o /dev/null "http://127.0.0.1:8450/__atlas/$revision/ephemeris/saturn/1971.bin"
curl --fail --silent --show-error --max-time 8 http://127.0.0.1:8450/api/clouds >/dev/null
verified=1

if [[ -n $previous ]]; then
  [[ $previous =~ ^[0-9a-f]{40}$ ]]
  systemctl disable --now "space-atlas-cloud@$previous.service"
  rm -rf -- "$base/releases/$previous"
fi
echo "Live: $revision"
