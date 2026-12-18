package main

import (
	"bytes"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestReadIcon(t *testing.T) {
	dir := t.TempDir()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 16, 16))); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "icon.png")
	if err := os.WriteFile(path, buf.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	got, err := readIcon(dir, "icon.png")
	if err != nil || !bytes.Equal(got, buf.Bytes()) {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, buf.Bytes()[:buf.Len()-10], 0600); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"../icon.png", "missing.png", ".", path, "icon.png"} {
		if _, err := readIcon(dir, bad); err == nil {
			t.Fatal(bad)
		}
	}
}
