package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoad(t *testing.T) {
	dir := t.TempDir()
	data, e := os.ReadFile("../../example/content/demo.yaml")
	if e != nil {
		t.Fatal(e)
	}
	put := func(file, s string) {
		if e := os.WriteFile(filepath.Join(dir, file), []byte(s), 0600); e != nil {
			t.Fatal(e)
		}
	}
	put("one.yml", string(data))
	bank, e := Load(dir)
	if e != nil || len(bank) != 4 {
		t.Fatal(e)
	}
	put("two.yaml", string(data))
	put("unknown.yaml", "mistyped: true")
	_, e = Load(dir)
	if e == nil {
		t.Fatal("expected load errors")
	}
	for _, s := range []string{"duplicate id", "duplicate number", "mistyped"} {
		if !strings.Contains(e.Error(), s) {
			t.Fatal(e)
		}
	}
}
func TestValidate(t *testing.T) {
	ps, e := Load("../../example/content")
	if e != nil {
		t.Fatal(e)
	}
	p := ps[0]
	p.Answers = []string{"invalid"}
	p.References = []quiz.Reference{{URL: "javascript:alert(0)", Title: "x"}}
	err := validate(p)
	if err == nil || !strings.Contains(err.Error(), "answer invalid") || !strings.Contains(err.Error(), "reference") {
		t.Fatal(err)
	}
}
func TestSafeMarkdown(t *testing.T) {
	ps := []quiz.Problem{{Question: "**bold**\n\n<script>alert(1)</script>"}}
	if err := Render(ps); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(ps[0].Question, "<script>") || !strings.Contains(ps[0].Question, "<strong>bold</strong>") {
		t.Fatal(ps)
	}
}
