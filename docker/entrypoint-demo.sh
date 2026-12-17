#!/bin/bash
# Demo entrypoint: migrate + seed + demo data, then run API (internal) and web (public port) together.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL required}"
API_PORT="${API_PORT:-4000}"
WEB_PORT="${PORT:-3000}"
log() { echo "[demo] $(date -Is) $*"; }

log "waiting for the database"
for i in $(seq 1 60); do
  if psql "$DATABASE_URL" -Atqc 'select 1' >/dev/null 2>&1; then log "database ready"; break; fi
  [ "$i" -eq 60 ] && { log "database unreachable"; exit 1; }
  sleep 2
done

psql "$DATABASE_URL" -q <<'SQL'
CREATE TABLE IF NOT EXISTS "_hamzza_migrations" (
  name        text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
SQL

shopt -s nullglob
for dir in database/migrations/*/; do
  name="$(basename "$dir")"
  file="${dir}migration.sql"
  [ -f "$file" ] || continue
  applied=$(psql "$DATABASE_URL" -Atqc "select count(*) from \"_hamzza_migrations\" where name = '$name'")
  if [ "$applied" = "1" ]; then continue; fi
  log "apply $name"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$file"
  psql "$DATABASE_URL" -q -c "insert into \"_hamzza_migrations\"(name) values ('$name')"
done

users=$(psql "$DATABASE_URL" -Atqc 'select count(*) from "User"' 2>/dev/null || echo 0)
if [ "$users" = "0" ]; then
  log "first run: seeding"
  npx tsx database/seeds/seed.ts
fi

log "demo data"
npx tsx database/seeds/demo.ts || log "demo seed failed (continuing)"

# Demo only: keep the documented login working for every visitor instead of forcing a change.
psql "$DATABASE_URL" -q -c "update \"User\" set \"mustChangePassword\" = false where username = 'admin';" || true

log "starting API on $API_PORT"
PORT="$API_PORT" node apps/api/dist/main.js &
API_PID=$!

log "starting web on $WEB_PORT"
cd apps/web
API_URL="http://127.0.0.1:${API_PORT}/api" PORT="$WEB_PORT" node /app/node_modules/next/dist/bin/next start -p "$WEB_PORT" &
WEB_PID=$!

trap 'kill $API_PID $WEB_PID 2>/dev/null || true' TERM INT
wait -n || true
kill $API_PID $WEB_PID 2>/dev/null || true
log "one of the processes exited; shutting down"
