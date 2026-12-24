#!/bin/sh
# Creates .env for docker-compose.prod.yml with random secrets.
# Usage: scripts/create-prod-env.sh panel.example.com
set -eu
cd "$(dirname "$0")/.."

[ $# -eq 1 ] || { echo "Usage: $0 <domain>" >&2; exit 1; }
[ ! -e .env ] || { echo ".env already exists; not overwriting it." >&2; exit 1; }

umask 077
cat > .env <<EOF
# Lets plain "docker compose ..." use the production stack on this server.
COMPOSE_FILE=docker-compose.prod.yml

DOMAIN=$1

ADMIN_USERNAME=admin
ADMIN_PASSWORD=$(openssl rand -hex 12)

POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SIGNING_KEY=$(openssl rand -hex 32)
MQTT_API_PASSWORD=$(openssl rand -hex 24)
# For the ESP32 firmware; the username is "device".
MQTT_DEVICE_PASSWORD=$(openssl rand -hex 16)

# true = API documentation at https://<domain>/scalar/
OPENAPI_ENABLED=false
EOF
echo "Created .env. The admin password is in it (ADMIN_PASSWORD)."
