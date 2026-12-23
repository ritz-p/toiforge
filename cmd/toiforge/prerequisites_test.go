package main

import (
	"testing"

	"github.com/ritz-p/toiforge/internal/quiz"
)

func TestPrerequisites(t *testing.T) {
	bank := []quiz.Problem{{ConceptID: "a"}, {ConceptID: "b"}, {Type: "matching", Choices: []quiz.Choice{{ConceptID: "c"}}}}
	if err := validatePrerequisites(map[string][]string{"a": {"b", "c"}, "b": {"c"}}, bank); err != nil {
		t.Fatal(err)
	}
	for _, graph := range []map[string][]string{
		{"a": {"d"}}, {"d": {"a"}}, {"a": {"a"}}, {"a": {"b", "b"}}, {"a": {"b"}, "b": {"a"}},
	} {
		if validatePrerequisites(graph, bank) == nil {
			t.Fatal(graph)
		}
	}
}
