#!/usr/bin/env bash
# Starts the Express API (with /ws/plivo) behind ngrok, and the Next UI locally.
# Plivo webhooks + WebSockets must reach the API process — not the UI.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Your SalesCRM Ngrok Token (kept here on purpose: .env is not shared in dev)
NGROK_AUTHTOKEN="3Miw0cpx5LlfmSCj1zRyQTbAcPb_33pFFX7JRQp6KYjvzSmBq"
API_PORT="${API_PORT:-4000}"
WEB_PORT="${WEB_PORT:-3000}"

NGROK_DOMAIN="$(sed -n 's/^NGROK_DOMAIN=//p' .env 2>/dev/null | tail -n 1)"
NGROK_DOMAIN="${NGROK_DOMAIN:-anthill-unwired-widely.ngrok-free.dev}"

cleanup() {
  [[ -n "${NGROK_PID:-}" ]] && kill "$NGROK_PID" >/dev/null 2>&1 || true
  [[ -n "${API_PID:-}" ]] && kill "$API_PID" >/dev/null 2>&1 || true
  [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

echo "Starting API on :$API_PORT …"
npm run dev:api >/tmp/salescrm-api.log 2>&1 &
API_PID=$!

# Wait for API health
for i in $(seq 1 60); do
  curl -sf "http://127.0.0.1:$API_PORT/health" >/dev/null && break
  sleep 0.5
done

echo "Starting ngrok → API :$API_PORT ($NGROK_DOMAIN) …"
npx --yes ngrok http "$API_PORT" \
  --domain "$NGROK_DOMAIN" \
  --authtoken "$NGROK_AUTHTOKEN" \
  --log stdout \
  --log-format logfmt \
  >/tmp/salescrm-ngrok.log 2>&1 &
NGROK_PID=$!
sleep 2

export API_URL="http://127.0.0.1:$API_PORT"
export PUBLIC_APP_URL="https://$NGROK_DOMAIN"
export NEXT_PUBLIC_APP_URL="https://$NGROK_DOMAIN"

echo "Starting Next UI on :$WEB_PORT (API_URL=$API_URL, PUBLIC_APP_URL=$PUBLIC_APP_URL) …"
npm run dev:web &
WEB_PID=$!

echo "Ready."
echo "  UI:     http://localhost:$WEB_PORT"
echo "  API/WS: https://$NGROK_DOMAIN  (and http://localhost:$API_PORT)"
wait
