#!/usr/bin/env bash
# Hit a handful of endpoints against a running API (default http://127.0.0.1:4000).
set -euo pipefail
BASE="${API_BASE:-http://127.0.0.1:4000}"
EMAIL="${SMOKE_EMAIL:-dsales@gmail.com}"
PASS="${SMOKE_PASSWORD:-123456}"
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT

echo "health: $(curl -sf "$BASE/health")"
curl -sf -c "$JAR" -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" >/dev/null
ME=$(curl -sf -b "$JAR" "$BASE/api/auth/me")
AGENT=$(python3 -c "import json,sys; print(json.loads(sys.argv[1])['workspaces'][0]['_id'])" "$ME")
echo "logged in, agent=$AGENT"

fail=0
check() {
  local code
  code=$(curl -s -b "$JAR" -o /tmp/smoke_body.json -w "%{http_code}" "$1")
  if [[ "$code" == "200" || "$code" == "201" ]]; then
    echo "OK  $code $1"
  else
    echo "FAIL $code $1 $(head -c 160 /tmp/smoke_body.json)"
    fail=$((fail+1))
  fi
}

check "$BASE/api/agents"
check "$BASE/api/agents/summary"
check "$BASE/api/leads?agentId=$AGENT&page=1&limit=1"
check "$BASE/api/settings?agentId=$AGENT"
check "$BASE/api/dashboard?agentId=$AGENT"
check "$BASE/api/lead-fields?agentId=$AGENT"
check "$BASE/api/conversations?agentId=$AGENT"

if [[ "$fail" -gt 0 ]]; then
  echo "smoke failed: $fail"
  exit 1
fi
echo "smoke ok"
