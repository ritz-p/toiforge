package main

import (
	"os"
	"strings"
	"testing"
)

func TestStaticHeaders(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.Mkdir("dist", 0755); err != nil {
		t.Fatal(err)
	}
	if err := writeHeaders(false); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile("dist/_headers")
	if err != nil || !strings.HasPrefix(string(b), "/*\n") ||
		!strings.Contains(string(b), "frame-ancestors 'none'") ||
		!strings.Contains(string(b), "X-Content-Type-Options: nosniff") {
		t.Fatal(err, string(b))
	}
	if err := os.WriteFile("dist/_headers", []byte("custom"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeHeaders(true); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile("dist/_headers"); err != nil || string(b) != "custom" {
		t.Fatal("replaced custom rules")
	}
}
