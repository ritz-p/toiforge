package main

import (
	"encoding/json"
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestPracticeShape(t *testing.T) {
	a := quiz.Problem{ID: "x", ConceptID: "sum", Number: 1, Question: "let x = 3; print(x+1)"}
	b := a
	b.Number = 2
	b.Question = "let y = 5; print(y+1)"
	c := b
	c.Question = "let y = 5; print(y-1)"
	if got := practiceHints([]quiz.Problem{a, b, c}); len(got) != 1 || got[0].Rule != "literal_variant" {
		t.Fatalf("shape: %v", got)
	}
}
func TestPracticeCatalog(t *testing.T) {
	q := quiz.Problem{ID: "x", Number: 1, Question: "<p>A &amp; B</p>", Categories: []string{"abc"}, Variants: []quiz.Variant{{ID: "second", Kind: "paraphrase", Question: "別問"}}}
	bank := []quiz.Problem{q}
	cfg := config{Sets: []problemSet{{Category: "abc"}, {Category: "abc"}}}
	files := map[string][]byte{}
	if err := splitBank(&cfg, bank, files); err != nil {
		t.Fatal(err)
	}
	offlineAssets(files, []byte("original"), cfg.offlineBooks)
	first := string(files["offline.js"])
	offlineAssets(files, []byte("original"), cfg.offlineBooks)
	if string(files["offline.js"]) != first {
		t.Fatal("unstable cache key")
	}
	offlineAssets(files, []byte("updated glossary"), cfg.offlineBooks)
	if string(files["offline.js"]) == first {
		t.Fatal("stale cache key")
	}
	var data struct {
		Search string
		Bank   []struct{ Chunk, Question string }
	}
	if err := json.Unmarshal(files[cfg.Catalog], &data); err != nil {
		t.Fatal(err)
	}
	if len(data.Bank) != 1 || data.Bank[0].Question != "" || len(files[data.Bank[0].Chunk]) == 0 || len(files["offline.js"]) == 0 {
		t.Fatal("wrong partition")
	}
	var terms [][]string
	if err := json.Unmarshal(files[data.Search], &terms); err != nil || len(terms) != 1 || len(terms[0]) != 2 || terms[0][0] != "A & B" || terms[0][1] != "別問" {
		t.Fatalf("wrong index: %v", terms)
	}
}

func TestCatalogKeepsLinksWithoutChoiceBodies(t *testing.T) {
	p := quiz.Problem{ID: "x", Type: "single", Answers: []string{"a"}, Choices: []quiz.Choice{
		{ID: "a", Text: "text1"}, {ID: "b", Text: "text2", ConfusedWith: "other"},
	}}
	cfg := config{}
	files := map[string][]byte{}
	if err := splitBank(&cfg, []quiz.Problem{p}, files); err != nil {
		t.Fatal(err)
	}
	var result struct{ Bank []quiz.Problem }
	if err := json.Unmarshal(files[cfg.Catalog], &result); err != nil {
		t.Fatal(err)
	}
	if c := result.Bank[0].Choices[1]; c.ConfusedWith != "other" || c.Text != "" {
		t.Fatal(c)
	}
}
