package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"testing"
)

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
