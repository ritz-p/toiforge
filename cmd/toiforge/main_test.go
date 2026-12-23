package main

import (
	"encoding/json"
	"github.com/ritz-p/toiforge/internal/quiz"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuild(t *testing.T) {
	root, err := filepath.Abs("../..")
	if err != nil {
		t.Fatal(err)
	}
	t.Chdir(t.TempDir())
	for _, file := range []string{"web", ".cache/web"} {
		if err := os.MkdirAll(file, 0755); err != nil {
			t.Fatal(err)
		}
	}
	for _, file := range []string{"web/style.css", "web/app.js", "web/learning.js", ".cache/web/wasm_exec.js", ".cache/web/quiz.wasm", ".cache/web/GO-LICENSE.txt", "LICENSE"} {
		if err := os.WriteFile(file, []byte("stub"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile("web/index.html", []byte("<title>{{.Title}}</title>"), 0644); err != nil {
		t.Fatal(err)
	}
	runBuild := func(args ...string) error {
		return run(append([]string{"build", "-config", filepath.Join(root, "toiforge.toml")}, args...))
	}
	read := func() string {
		data, e := os.ReadFile("dist/questions.json")
		if e != nil {
			t.Fatal(e)
		}
		return string(data)
	}
	if e := runBuild("-category", "整数", "-n", "all"); e != nil {
		t.Fatal(e)
	}
	var bank []quiz.Problem
	if e := json.Unmarshal([]byte(read()), &bank); e != nil || len(bank) != 2 || bank[0].Number != 3 || bank[1].Number != 4 {
		t.Fatal(e, bank)
	}
	args := []string{"-range", "2:4", "-n", "2", "-seed", "7"}
	if e := runBuild(args...); e != nil {
		t.Fatal(e)
	}
	before := read()
	if e := runBuild(args...); e != nil || read() != before {
		t.Fatal("non reproducible", e)
	}
	if !strings.Contains(before, "choices") {
		t.Fatal("missing choices")
	}
	for _, bad := range [][]string{{"-range", "8:3"}, {"-range", "0:2"}, {"-n", "0"}, {"-n", "-1"}, {"-n", "5"}, {"-category", "none"}, {"-range", "1:2", "-category", "整数"}} {
		if e := runBuild(bad...); e == nil {
			t.Fatal(bad)
		}
		if before != read() {
			t.Fatal("overwrote working build", bad)
		}
	}
}

func TestEmptyReferenceBaseline(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		r := qualityReport{}
		if enabled {
			r.Links = references(nil)
		}
		data, err := json.Marshal(r)
		if err != nil {
			t.Fatal(err)
		}
		var obj map[string]json.RawMessage
		if err = json.Unmarshal(data, &obj); err != nil {
			t.Fatal(err)
		}
		if raw, exists := obj["links"]; exists != enabled || enabled && string(raw) != "[]" {
			t.Fatal(string(data))
		}
	}
}
