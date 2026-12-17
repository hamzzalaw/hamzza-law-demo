#!/bin/bash
# تشغيل الـAPI: يستنى قاعدة البيانات، يطبّق المايغريشن الناقص، يزرع أول مرة لو مطلوب، وبعدين يشغّل.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL مطلوب}"

log() { echo "[api] $(date -Is) $*"; }

# 1) استنى Postgres يبقى جاهز (حد أقصى دقيقتين)
log "بانتظار قاعدة البيانات…"
for i in $(seq 1 60); do
  if psql "$DATABASE_URL" -Atqc 'select 1' >/dev/null 2>&1; then
    log "قاعدة البيانات جاهزة"
    break
  fi
  [ "$i" -eq 60 ] && { log "قاعدة البيانات مش راضية تستجيب"; exit 1; }
  sleep 2
done

# 2) جدول تتبّع المايغريشن + تطبيق كل ملف مرة واحدة بالترتيب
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
  if [ "$applied" = "1" ]; then
    log "skip   $name"
    continue
  fi
  log "apply  $name"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$file"
  psql "$DATABASE_URL" -q -c "insert into \"_hamzza_migrations\"(name) values ('$name')"
done

# 3) زرع أول مرة بس: لو مفيش ولا مستخدم. ADMIN_PASSWORD مطلوب وقتها (مفيش باسورد افتراضي).
users=$(psql "$DATABASE_URL" -Atqc 'select count(*) from "User"' 2>/dev/null || echo 0)
if [ "$users" = "0" ]; then
  if [ "${SEED_ON_FIRST_RUN:-off}" = "on" ]; then
    : "${ADMIN_PASSWORD:?ADMIN_PASSWORD مطلوب لأول زرع}"
    log "زرع البيانات الأولى"
    npx tsx database/seeds/seed.ts
  else
    log "قاعدة البيانات فاضية و SEED_ON_FIRST_RUN مش مفعّل — مش هزرع حاجة"
  fi
fi

log "بدء الـAPI على المنفذ ${PORT:-4000}"
exec node apps/api/dist/main.js
