#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${RENEWED_LINEAGE:-}" != /etc/letsencrypt/live/space-atlas ]]; then
    exit 0
fi

tls_directory=/etc/sing-box/tls
releases="$tls_directory/releases"
certificate=/etc/letsencrypt/live/space-atlas/fullchain.pem
private_key=/etc/letsencrypt/live/space-atlas/privkey.pem
fingerprint=$(openssl x509 -in "$certificate" -noout -fingerprint -sha256 | cut -d= -f2 | tr -d ':')
release="atlas-${fingerprint,,}"
release_path="$releases/$release"
temporary=$(mktemp -d "$releases/.incoming.XXXXXXXX")
previous=$(readlink "$tls_directory/current" || true)

rollback() {
    status=$?
    if (( status != 0 )); then
        if [[ -n "$previous" ]]; then
            ln -sfn "$previous" "$tls_directory/.current.rollback"
            mv -Tf "$tls_directory/.current.rollback" "$tls_directory/current"
        else
            rm -f "$tls_directory/current"
        fi
    fi
    if [[ -d "$temporary" ]]; then
        rm -f "$temporary/fullchain.pem" "$temporary/privkey.pem"
        rmdir "$temporary" || true
    fi
    exit "$status"
}
trap rollback EXIT

install -o sing-box -g sing-box -m 0644 "$certificate" "$temporary/fullchain.pem"
install -o sing-box -g sing-box -m 0600 "$private_key" "$temporary/privkey.pem"
certificate_key=$(openssl x509 -in "$temporary/fullchain.pem" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum | cut -d' ' -f1)
private_key_key=$(openssl pkey -in "$temporary/privkey.pem" -pubout -outform DER | sha256sum | cut -d' ' -f1)
[[ "$certificate_key" == "$private_key_key" ]]

if [[ -e "$release_path" ]]; then
    rm -f "$temporary/fullchain.pem" "$temporary/privkey.pem"
    rmdir "$temporary"
else
    mv "$temporary" "$release_path"
fi
chown sing-box:sing-box "$release_path"
chmod 0750 "$release_path"
ln -sfn "releases/$release" "$tls_directory/.current.next"
mv -Tf "$tls_directory/.current.next" "$tls_directory/current"

/usr/sbin/runuser -u sing-box -- /usr/bin/sing-box check -C /etc/sing-box
/usr/bin/systemctl reload sing-box
trap - EXIT
