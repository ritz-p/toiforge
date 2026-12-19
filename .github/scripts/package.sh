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
cp web/{index.html,style.css,app.js} "$root/web/"
bundle="$PWD/artifact/toiforge-linux-amd64.tar.gz"
tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$tmp" -czf "$bundle" toiforge

# Test the extracted archive, using an external config just like a content repo.
config="$PWD/toiforge.toml"
mkdir "$tmp/test"
tar -C "$tmp/test" -xzf "$bundle"
cd "$tmp/test/toiforge"
./toiforge validate -config "$config"
./toiforge build -config "$config"
for file in index.html questions.json style.css app.js quiz.wasm wasm_exec.js GO-LICENSE.txt LICENSE; do
    test -s "dist/$file"
done
cmp dist/quiz.wasm .cache/web/quiz.wasm
grep -Fxq "  Content-Security-Policy: frame-ancestors 'none'" dist/_headers
