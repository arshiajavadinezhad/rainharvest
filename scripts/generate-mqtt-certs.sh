#!/bin/sh
# Creates our own CA (once) and the broker's TLS certificate in docker/mosquitto/certs/.
# Usage: scripts/generate-mqtt-certs.sh <domain or IP> [more domains or IPs]
# Run it again to renew the server certificate; the CA, and so the firmware, stays the same.
set -eu
cd "$(dirname "$0")/.."

[ $# -ge 1 ] || { echo "Usage: $0 <domain or IP> [...]" >&2; exit 1; }

umask 077
dir=docker/mosquitto/certs
mkdir -p "$dir"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

if [ ! -e "$dir/ca.crt" ]; then
  cat > "$tmp/ca.cnf" <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = RainHarvest MQTT CA
[ext]
basicConstraints = critical,CA:TRUE
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
EOF
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 \
    -config "$tmp/ca.cnf" -keyout "$dir/ca.key" -out "$dir/ca.crt" 2>/dev/null
  echo "Created a new CA."
elif [ ! -e "$dir/ca.key" ]; then
  echo "$dir/ca.key is missing. Copy it back from your backup to renew the certificate." >&2
  exit 1
fi

san=""
for name in "$@"; do
  case "$name" in
    *:*) type=IP ;;
    *[!0-9.]*) type=DNS ;;
    *) type=IP ;;
  esac
  san="$san${san:+,}$type:$name"
done

cat > "$tmp/server.ext" <<EOF
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = $san
authorityKeyIdentifier = keyid
EOF
openssl req -newkey rsa:2048 -nodes -sha256 -subj "/CN=$1" \
  -keyout "$tmp/server.key" -out "$tmp/server.csr" 2>/dev/null
openssl x509 -req -sha256 -days 1095 -in "$tmp/server.csr" \
  -CA "$dir/ca.crt" -CAkey "$dir/ca.key" -set_serial "0x$(openssl rand -hex 16)" \
  -extfile "$tmp/server.ext" -out "$tmp/server.crt" 2>/dev/null
openssl verify -CAfile "$dir/ca.crt" "$tmp/server.crt" >/dev/null

# Overwrite in place: the running container has these files mounted.
cat "$tmp/server.key" > "$dir/server.key"
cat "$tmp/server.crt" > "$dir/server.crt"
echo "Created $dir/server.crt for $san, valid for 3 years."
echo "Firmware needs $dir/ca.crt. Move $dir/ca.key off the server and keep it safe."
