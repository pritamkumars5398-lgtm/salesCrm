#!/usr/bin/env bash

set -euo pipefail

# Your SalesCRM Ngrok Token (kept here on purpose: .env is not shared in dev)
NGROK_AUTHTOKEN="3Miw0cpx5LlfmSCj1zRyQTbAcPb_33pFFX7JRQp6KYjvzSmBq"
PORT="3000"

# Domain comes from .env so the tunnel and PUBLIC_APP_URL can never drift apart.
NGROK_DOMAIN="$(sed -n 's/^NGROK_DOMAIN=//p' .env 2>/dev/null | tail -n 1)"
NGROK_DOMAIN="${NGROK_DOMAIN:-anthill-unwired-widely.ngrok-free.dev}"

start_ngrok() {
  local cmd=(
    npx ngrok http "$PORT"
    --domain "$NGROK_DOMAIN"
    --authtoken "$NGROK_AUTHTOKEN"
    --log stdout
    --log-format logfmt
  )

  # Run quietly in the background and capture PID
  "${cmd[@]}" >/tmp/salescrm-ngrok.log 2>&1 &
  NGROK_PID=$!
}

start_ngrok

# Function to cleanly kill Ngrok on Ctrl+C
cleanup() {
  if kill -0 "$NGROK_PID" >/dev/null 2>&1; then
    kill "$NGROK_PID" >/dev/null 2>&1 || true
  fi
}

trap cleanup EXIT INT TERM

# Give Ngrok 2 seconds to boot
sleep 2

if ! kill -0 "$NGROK_PID" >/dev/null 2>&1; then
  echo "Failed to start ngrok. Check /tmp/salescrm-ngrok.log"
  exit 1
fi

echo -e "\n============================================================"
echo "🚀 ngrok is running perfectly for SalesCRM!"

# Extract and print URL
FRONTEND_URL="$(sed -n 's/.*url=\(https:[^ ]*\).*/\1/p' /tmp/salescrm-ngrok.log | tail -n 1 || true)"
if [[ -z "$FRONTEND_URL" ]]; then
  FRONTEND_URL="$(grep -Eo 'https://[^ ]*ngrok[^ ]*' /tmp/salescrm-ngrok.log | tail -n 1 || true)"
fi

if [[ -n "$FRONTEND_URL" ]]; then
  echo "🔗 Public Webhook URL: $FRONTEND_URL"
else
  echo "Could not read URL. Check /tmp/salescrm-ngrok.log"
fi
echo -e "============================================================\n"

echo "Starting Sales CRM & Telephony Bridge on port $PORT..."

# Start unified Next.js + Plivo Telephony Bridge server in foreground
node server.js
