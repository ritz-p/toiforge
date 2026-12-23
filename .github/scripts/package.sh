#!/usr/bin/env bash
set -euo pipefail

# Run from the source root in the project's Go container.
export CGO_ENABLED=0
go mod verify
go test ./...
go vet ./...
GOOS=js GOARCH=wasm go vet ./cmd/wasm

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
root="$tmp/toiforge"
mkdir -p "$root"/{web,.cache/web} artifact
GOOS=linux GOARCH=amd64 go build -mod=readonly -buildvcs=false -trimpath -ldflags='-s -w' -o "$root/toiforge" ./cmd/toiforge
GOOS=js GOARCH=wasm go build -mod=readonly -buildvcs=false -trimpath -ldflags='-s -w' -o "$root/.cache/web/quiz.wasm" ./cmd/wasm
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" "$root/.cache/web/"
cp "$(go env GOROOT)/LICENSE" "$root/.cache/web/GO-LICENSE.txt"
cp LICENSE "$root/"
cp web/{index.html,style.css,app.js,learning.js} "$root/web/"
bundle="$PWD/artifact/toiforge-linux-amd64.tar.gz"
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$tmp" -czf "$bundle" toiforge

# Test the extracted archive, using an external config just like a content repo.
config="$PWD/toiforge.toml"
mkdir "$tmp/test"
tar -C "$tmp/test" -xzf "$bundle"
cd "$tmp/test/toiforge"
./toiforge validate -config "$config"
./toiforge build -config "$config"
for file in index.html questions.json style.css app.js learning.js quiz.wasm wasm_exec.js GO-LICENSE.txt LICENSE; do
    test -s "dist/$file"
done
cmp dist/quiz.wasm .cache/web/quiz.wasm
grep -Fq "  Content-Security-Policy: frame-ancestors 'none'" dist/_headers
test ! -e dist/sync.js
test ! -e dist/worker
test ! -e .dev.vars
for member in worker migrations wrangler.sync.toml .dev.vars.example web/sync.js web/history-merge.js; do
    test ! -e "$member"
done

# Build a separate overlay for local integration and manual review only.
cd - >/dev/null
root="$tmp/addon/toiforge"
mkdir -p "$root/web"
cp web/{history-merge.js,sync.js} "$root/web/"
# Allowlist only reusable Worker source and the local template. Never ship dev credentials or test identities.
mkdir -p "$root"/{worker,migrations}
cp worker/package{,-lock}.json "$root/worker/"
cp worker/{index,auth,passkeys,history,sessions,privacy,guards}.mjs "$root/worker/"
cp migrations/*.sql "$root/migrations/"
cp wrangler.sync.toml .dev.vars.example "$root/"
overlay="$PWD/artifact/toiforge-sync.tar.gz"
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$tmp/addon" -czf "$overlay" toiforge
tar -C "$tmp/test" -xzf "$overlay"
cd "$tmp/test/toiforge"
test -s worker/index.mjs
test -s migrations/0001_accounts.sql
test -s migrations/0002_recent_authentication.sql
test -s migrations/0005_passkeys.sql
test -s worker/passkeys.mjs
test -s worker/package-lock.json
test ! -e worker/node_modules
printf 'account_sync = true\naccount_notice = true\nsite_url = "https://example.org"\n' > "$tmp/test.toml"
cat "$config" >> "$tmp/test.toml"
./toiforge build -config "$tmp/test.toml" -content "$(dirname "$config")/example/content"
test -s dist/history-merge.js
test -s dist/sync.js
grep -q 'src="/sync.js"' dist/index.html
grep -q 'href="/account-info"' dist/index.html
