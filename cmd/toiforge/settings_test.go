package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLearningConfig(t *testing.T) {
	dir := t.TempDir()
	root, _ := filepath.Abs("../../example/content")
	config := filepath.Join(dir, "config.toml")
	put := func(s string) {
		raw := "title='Demo'\nblog_url='https://example.org'\ncontent='" + root + "'\n[learning]\nshuffle_layout=true\nshuffle_questions=false\nshuffle_choices=false\n[learning.layout]\nenabled=['" + s + "']\n"
		if err := os.WriteFile(config, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
	}
	put("grid")
	if err := run([]string{"validate", "-config", config}); err != nil {
		t.Fatal(err)
	}
	put("invalid")
	if err := run([]string{"validate", "-config", config}); err == nil || !strings.Contains(err.Error(), "layout") {
		t.Fatal(err)
	}
}
