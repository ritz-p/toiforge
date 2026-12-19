package main

import (
	"errors"
	"os"
	"strings"
)

// frame-ancestors is only effective in a response header. Cloudflare
// Workers Static Assets reads this file from the published directory.
const staticHeaders = `/*
  Content-Security-Policy: frame-ancestors 'none'; default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`

const legacyHeaders = `/*
  Content-Security-Policy: frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`

func writeHeaders(sync bool) error {
	syncHeaders := strings.Replace(staticHeaders, "'wasm-unsafe-eval'",
		"'wasm-unsafe-eval' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com", 1)
	// Preserve any custom hosting rules on incremental builds.
	if info, err := os.Lstat("dist/_headers"); !errors.Is(err, os.ErrNotExist) {
		if err != nil || !info.Mode().IsRegular() {
			return err
		}
		old, err := os.ReadFile("dist/_headers")
		if err != nil {
			return err
		}
		switch string(old) {
		case staticHeaders, syncHeaders, legacyHeaders:
		default:
			return nil
		}
	}
	if sync {
		return write("_headers", []byte(syncHeaders))
	}
	return write("_headers", []byte(staticHeaders))
}
