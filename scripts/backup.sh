#!/bin/sh
# Dumps the production database to backups/ and deletes dumps older than 14 days.
set -eu
cd "$(dirname "$0")/.."

umask 077
mkdir -p backups
file="backups/rainharvest-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$file.part"' EXIT

docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U rainharvest -d rainharvest -Fc > "$file.part"
mv "$file.part" "$file"
find backups -name 'rainharvest-*.dump' -mtime +14 -delete
echo "$file"
