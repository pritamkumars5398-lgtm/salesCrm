#!/usr/bin/env bash
# Runs API + Next + a local reverse proxy, then ngrok on the proxy.
# One public URL serves both UI and API/WebSockets.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

NGROK_AUTHTOKEN="3Miw0cpx5LlfmSCj1zRyQTbAcPb_33pFFX7JRQp6KYjvzSmBq"
API_PORT="${API_PORT:-4000}"
WEB_PORT="${WEB_PORT:-3000}"
PROXY_PORT="${PROXY_PORT:-8080}"
NGROK_DOMAIN="$(sed -n 's/^NGROK_DOMAIN=//p' .env 2>/dev/null | tail -n 1)"
NGROK_DOMAIN="${NGROK_DOMAIN:-anthill-unwired-widely.ngrok-free.dev}"
PUBLIC_URL="https://$NGROK_DOMAIN"

cleanup() {
  [[ -n "${NGROK_PID:-}" ]] && kill "$NGROK_PID" >/dev/null 2>&1 || true
  [[ -n "${PROXY_PID:-}" ]] && kill "$PROXY_PID" >/dev/null 2>&1 || true
  [[ -n "${API_PID:-}" ]] && kill "$API_PID" >/dev/null 2>&1 || true
  [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

echo "Starting API on :$API_PORT …"
npm run dev:api >/tmp/salescrm-api.log 2>&1 &
API_PID=$!

for i in $(seq 1 60); do
  curl -sf "http://127.0.0.1:$API_PORT/health" >/dev/null && break
  sleep 0.5
done

echo "Starting Next UI on :$WEB_PORT …"
API_URL="http://127.0.0.1:$API_PORT" \
PUBLIC_APP_URL="$PUBLIC_URL" \
NEXT_PUBLIC_APP_URL="$PUBLIC_URL" \
NEXT_PUBLIC_API_URL="$PUBLIC_URL" \
npm run dev:web >/tmp/salescrm-next.log 2>&1 &
WEB_PID=$!

for i in $(seq 1 60); do
  curl -sf "http://127.0.0.1:$WEB_PORT" >/dev/null && break
  sleep 0.5
done

echo "Starting reverse proxy on :$PROXY_PORT …"
PROXY_PORT="$PROXY_PORT" \
API_URL="http://127.0.0.1:$API_PORT" \
WEB_URL="http://127.0.0.1:$WEB_PORT" \
npm run dev:proxy >/tmp/salescrm-proxy.log 2>&1 &
PROXY_PID=$!
sleep 1

echo "Starting ngrok → proxy :$PROXY_PORT ($NGROK_DOMAIN) …"
npx --yes ngrok http "$PROXY_PORT" \
  --url "https://$NGROK_DOMAIN" \
  --authtoken "$NGROK_AUTHTOKEN" \
  --log stdout \
  --log-format logfmt \
  >/tmp/salescrm-ngrok.log 2>&1 &
NGROK_PID=$!
sleep 2

echo "Ready."
echo "  Public UI+API: $PUBLIC_URL"
echo "  Local UI:      http://localhost:$WEB_PORT"
echo "  Local API:     http://localhost:$API_PORT"
echo "  Local proxy:   http://localhost:$PROXY_PORT"
wait
