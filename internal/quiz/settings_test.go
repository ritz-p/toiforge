package quiz

import (
	"math/rand/v2"
	"testing"
)

func TestTemplates(t *testing.T) {
	r := rand.New(rand.NewPCG(5, 6))
	cfg := Defaults()
	simple := []Choice{{Text: "<p>2</p>"}}
	if l, d := cfg.presentation(simple, r); l != "vertical" || d != "plain" {
		t.Fatal(l, d)
	}
	cfg.ShuffleLayout = true
	cfg.Layout.Enabled = []string{"grid"}
	if l, d := cfg.presentation(simple, r); l != "grid" || d != "plain" {
		t.Fatal(l, d)
	}
	for _, text := range []string{"<p><code>x</code></p>", "これは縦並びを優先したほうが読みやすい長い文章です。"} {
		if l, _ := cfg.presentation([]Choice{{Text: text}}, r); l != "vertical" {
			t.Fatal(l)
		}
	}
	cfg.ShuffleDecoration = true
	cfg.ShuffleLayout = false
	if l, d := cfg.presentation(simple, r); l != "vertical" || d == "plain" {
		t.Fatal(l, d)
	}
	cfg.Layout.Enabled = []string{"unknown"}
	if cfg.Validate() == nil {
		t.Fatal("bad template")
	}
}
func TestSettingsOff(t *testing.T) {
	bank := fixture()
	s := Session{Mode: "related", Settings: Settings{}}
	items, e := s.Deal(bank, bank, 3, rand.New(rand.NewPCG(3, 4)))
	if e != nil {
		t.Fatal(e)
	}
	for i, p := range items {
		if p.Shuffled || p.Retrieval || p.Layout != "vertical" || p.Format != "standard" || i > 0 && items[i-1].Number >= p.Number {
			t.Fatal(p)
		}
	}
}
