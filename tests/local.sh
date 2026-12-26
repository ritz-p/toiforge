#!/usr/bin/env bash
set -euo pipefail
test -s dist/sync.js
export WRANGLER_SEND_METRICS=false
port=${PORT:-18988}
export URL="http://localhost:$port"
config=$(mktemp .sync-XXXXXXXX.toml)
state=$(mktemp -d)
trap 'if [[ -n "${pid:-}" ]]; then kill -- "-$pid" 2>/dev/null || true; fi; rm -f "$config"' EXIT
# The suite uses a single loopback address for many separate browsers.
sed -e "s|http://localhost:8787|$URL|" -e 's/limit = [0-9]*,/limit = 500,/' wrangler.sync.toml > "$config"
wrangler=(npx --offline --yes wrangler@4.174.0)
"${wrangler[@]}" d1 migrations apply DB --local --config "$config" --persist-to "$state"
setsid "${wrangler[@]}" dev --local --ip 127.0.0.1 --port "$port" --config "$config" --persist-to "$state" >"$state/local.log" 2>&1 &
pid=$!
echo "Local Wrangler logs: $state/local.log"
python3 tests/migration.py
node tests/history-merge.cjs
node tests/transfer.cjs
curl --noproxy '*' --retry 20 --retry-connrefused --retry-delay 1 -fsS -H 'X-ToiForge: 1' "$URL/api/session" || { cat "$state/local.log"; exit 1; }
node tests/passkeys.cjs
node tests/guards.mjs
node tests/api.mjs
node tests/account.cjs
node tests/lesson.cjs
node tests/appearance.cjs
node tests/cards.cjs
node tests/simple.cjs
node tests/practice.cjs
node tests/flow.cjs
node tests/cross.cjs
node tests/history-security.cjs
node tests/cases.cjs
