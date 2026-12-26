// Package web includes the UI modules in the CLI, so the static site and
// offline cache still need just one app.js request.
package web

import (
	"bytes"
	_ "embed"
)

//go:embed navigation.js
var navigation []byte

//go:embed search.js
var search []byte

//go:embed library.js
var library []byte

//go:embed visuals.js
var visuals []byte

//go:embed progress.js
var progress []byte

//go:embed practice.js
var practice []byte

//go:embed offline.js
var offline []byte

func Bundle(app []byte) []byte {
	return bytes.Join([][]byte{[]byte(`"use strict";`), navigation, search, library, visuals, progress, practice, offline, app}, []byte("\n;\n"))
}
