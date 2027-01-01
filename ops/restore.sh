#!/usr/bin/env bash
set -euo pipefail
# Use a fresh isolated server and stream the dump without writing credentials.
target="pal-restore-$$"
docker run --name "$target" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=evidence -d postgres:17-alpine
trap 'docker rm -fv "$target" >/dev/null' EXIT
for i in $(seq 1 60); do docker exec "$target" pg_isready -h 127.0.0.1 -U evidence && break || sleep 1; done
docker compose exec -T db pg_dump --no-owner -U evidence evidence | docker exec -i "$target" psql -v ON_ERROR_STOP=1 -U evidence evidence
id=$(node -p "require('./evidence/lab-journal.json')[0].folio")
[[ "$id" =~ ^[a-z0-9-]+$ ]]
docker exec "$target" psql -U evidence -Atc "select json_agg(row_to_json(d) order by version) from (select version,actor,key,command::json as command,snapshot::json as snapshot from decision where folio='$id') d" >exports/restored.json
node scripts/replay.cjs exports/restored.json >evidence/restored.json
node scripts/replay.cjs evidence/lab-journal.json >exports/expected.json
cmp exports/expected.json evidence/restored.json
