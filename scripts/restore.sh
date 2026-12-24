#!/bin/sh
# Replaces the production database with a dump made by scripts/backup.sh.
# Usage: scripts/restore.sh backups/rainharvest-....dump
set -eu
[ $# -eq 1 ] && [ -s "$1" ] || { echo "Usage: $0 <dump file>" >&2; exit 1; }
dump=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")/.."

printf 'This DELETES the current production data and restores %s.\nType "restore" to continue: ' "$1"
read -r answer
[ "$answer" = restore ] || { echo "Cancelled."; exit 1; }

compose() { docker compose -f docker-compose.prod.yml "$@"; }
sql() { db=$1; shift; compose exec -T db psql -q -v ON_ERROR_STOP=1 -U rainharvest -d "$db" "$@"; }

# Reject a damaged file before touching the database.
compose exec -T db pg_restore --list < "$dump" > /dev/null

compose stop api
sql postgres -c 'DROP DATABASE IF EXISTS rainharvest WITH (FORCE)' -c 'CREATE DATABASE rainharvest'
# TimescaleDB needs its restore mode; the extension version must match the dump's.
sql rainharvest -c 'CREATE EXTENSION IF NOT EXISTS timescaledb' -c 'SELECT timescaledb_pre_restore()' > /dev/null
compose exec -T db pg_restore -U rainharvest -d rainharvest --exit-on-error < "$dump"
sql rainharvest -c 'SELECT timescaledb_post_restore()' -c 'ANALYZE' > /dev/null
compose start api
echo "Restored."
