package main

import (
	"errors"
	"os"
)

// frame-ancestors is only effective in a response header. Cloudflare
// Workers Static Assets reads this file from the published directory.
const staticHeaders = `/*
  Content-Security-Policy: frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`

func writeHeaders() error {
	// Preserve any custom hosting rules on incremental builds.
	if _, err := os.Lstat("dist/_headers"); !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return write("_headers", []byte(staticHeaders))
}
