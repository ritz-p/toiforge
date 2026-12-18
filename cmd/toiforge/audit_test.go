package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"testing"
)

func TestDistributions(t *testing.T) {
	bank := []quiz.Problem{{ID: "a", Number: 1, Type: "matching", Difficulty: "advanced", Categories: []string{"DB"}, Tags: []string{"a"}}, {ID: "b", Number: 2, Type: "single", Difficulty: "advanced", Categories: []string{"DB"}}}
	r := audit(bank, problemSet{Title: "all", Category: "db"}, problemSet{Title: "one", Category: "DB", Tag: "a"})
	s := r.Sets[0]
	if s.Questions != 2 || s.Types["matching"] != 1 || s.TopTypePercent != 50 || s.TopDifficultyPercent != 100 || s.Difficulty["beginner"] != 0 || r.Sets[1].Questions != 1 || r.Sets[1].TopTypePercent != 100 || len(audit(bank).Sets) != 0 {
		t.Fatal(r)
	}
}

func TestMissingPeers(t *testing.T) {
	r := audit([]quiz.Problem{
		{Number: 9, Type: "matching", ConceptID: "a", Choices: []quiz.Choice{{ConceptID: "b"}, {ConceptID: "b"}, {ConceptID: "a"}, {ConceptID: "c"}}},
		{Number: 7, Type: "matching", ConceptID: "b", Choices: []quiz.Choice{{ConceptID: "b"}}},
		{Number: 8, Type: "repair", ConceptID: "a"},
		{Number: 1, Type: "single", ConceptID: "c", Variants: []quiz.Variant{{ID: "v"}}},
	})
	if len(r.WithoutPeers) != 2 || r.WithoutPeers["b"] != 7 || r.WithoutPeers["c"] != 1 || len(r.ItemsWithoutPractice) != 1 || !slices.Equal(r.ItemsWithoutPractice["b"], []int{7, 9}) {
		t.Fatal(r)
	}
}

func TestAudit(t *testing.T) {
	r := audit([]quiz.Problem{
		{Number: 9, ConceptID: "a", Question: "x\n y"},
		{Number: 3, ConceptID: "a", Question: "x\n y\n"},
		{Number: 5, ConceptID: "b", Question: "x\ny"},
		{Number: 1, Question: "x\ny"},
	})
	if r.Questions != 4 || r.ConceptCount != 2 || r.WithPeers != 1 || r.Coverage != 50 || !slices.Equal(r.Missing, []int{1}) || !slices.Equal(r.Concepts["a"], []int{3, 9}) || len(r.Duplicates) != 2 || !slices.Equal(r.Duplicates[0], []int{1, 5}) || !slices.Equal(r.Duplicates[1], []int{3, 9}) {
		t.Fatalf("%+v", r)
	}
	if r := audit([]quiz.Problem{{Number: 1}}); r.Coverage != 0 || r.ConceptCount != 0 || len(r.Missing) != 1 {
		t.Fatalf("%+v", r)
	}
}
