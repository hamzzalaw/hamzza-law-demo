#!/bin/bash
# مشرف بسيط: بيشغّل الـAPI والواجهة والنفق، وبيعيد تشغيل أي واحد فيهم لو وقع.
# بيشتغل في الخلفية (setsid) وبيعيد الفحص كل ١٥ ثانية. مش بيحل مشكلة إعادة تشغيل
# الجهاز نفسه — ده محتاج خدمة نظام (systemd) على سيرفر حقيقي.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG=/tmp/supervisor.log
URLFILE=/tmp/current-url.txt
V=$(cat /tmp/vapid.txt 2>/dev/null)
PUB=$(echo "$V" | sed -n 1p); PRIV=$(echo "$V" | sed -n 2p)
export DATABASE_URL="postgresql://x:x@localhost:5432/x"
export PGLITE_DIR="$ROOT/.pglite"
export JWT_SECRET=devsecret123
export PORT=4000
export API_URL="http://localhost:4000/api"
export DOCUMENT_STORAGE_DIR="$ROOT/.storage/documents"
export REMINDER_WORKER=off
export TESSDATA_PREFIX="$ROOT/vendor/tessdata"
export VAPID_PUBLIC_KEY="$PUB" VAPID_PRIVATE_KEY="$PRIV" VAPID_SUBJECT="mailto:demo@example.com"

log() { echo "$(date -Is) $*" >> "$LOG"; }

start_api() {
  (cd "$ROOT" && setsid node apps/api/dist/main.js >> /tmp/api.log 2>&1 &)
  log "api started"
}
start_web() {
  (cd "$ROOT/apps/web" && API_URL="$API_URL" setsid npx next start -p 3000 >> /tmp/web.log 2>&1 &)
  log "web started"
}
start_tunnel() {
  # النفق الأساسي: ssh reverse tunnel من localhost.run (مفيش حساب ومجاني).
  # لو فشل، بنرجع لنفق cloudflared المؤقت.
  rm -f /tmp/lhr-live.log
  (setsid ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=20 -o ExitOnForwardFailure=yes \
      -R 80:localhost:3000 nokey@localhost.run >> /tmp/lhr-live.log 2>&1 &)
  for i in $(seq 1 20); do
    U=$(grep -oE "https://[a-z0-9]+\.app\.lhr\.life" /tmp/lhr-live.log 2>/dev/null | head -1)
    [ -n "$U" ] && { echo "$U" > "$URLFILE"; log "ssh tunnel $U"; return; }
    sleep 2
  done
  log "ssh tunnel failed, trying cloudflared"
  rm -f /tmp/tunnel-live.log
  (setsid /tmp/cloudflared tunnel --url http://localhost:3000 --no-autoupdate --protocol http2 >> /tmp/tunnel-live.log 2>&1 &)
  for i in $(seq 1 30); do
    U=$(grep -o "https://[a-z0-9-]*\.trycloudflare\.com" /tmp/tunnel-live.log 2>/dev/null | head -1)
    [ -n "$U" ] && { echo "$U" > "$URLFILE"; log "cloudflared $U"; return; }
    sleep 2
  done
  log "no tunnel url"
}

log "supervisor start"
while true; do
  curl -sf -m 3 -o /dev/null http://localhost:4000/api/health || start_api
  curl -sf -m 3 -o /dev/null http://localhost:3000/login || start_web
  (pgrep -f "nokey@localhost.run" > /dev/null || pgrep -f "cloudflared tunnel --url" > /dev/null) || start_tunnel
  sleep 15
done
