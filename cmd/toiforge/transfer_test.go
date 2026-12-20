package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestTransferHints(t *testing.T) {
	a := quiz.Problem{Number: 1, ConceptID: "topic", Type: "single", Question: "~~~table\nx\nanswer | value\n~~~", Choices: []quiz.Choice{{ID: "a", Text: "answer"}, {ID: "b", Text: "another"}}, Answers: []string{"a"}}
	b := a
	b.Number = 2
	b.Answers = []string{"b"}
	bank := []quiz.Problem{a, b}
	if distribution("test", bank).SingleSizes[2] != 2 {
		t.Fatal("distribution")
	}
	if h := transferHints(bank); len(h) != 2 || h[0].Rule != "visual_key" || h[1].Rule != "concept_result" {
		t.Fatal(h)
	}
	a.Question = "```table\nx\nanswer | value\n```"
	if hints := transferHints([]quiz.Problem{a}); len(hints) != 1 || hints[0].Rule != "visual_key" {
		t.Fatal(hints)
	}
}
