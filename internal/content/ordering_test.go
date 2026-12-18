package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func orderingProblem() quiz.Problem {
	return quiz.Problem{ID: "steps", Number: 1, Version: 1, Title: "順序", Type: "ordering", Difficulty: "intermediate", Categories: []string{"例"}, ConceptID: "shared", Question: "順番は？", Explanation: "順序",
		Choices: []quiz.Choice{{ID: "b", Text: "次", Explanation: "後"}, {ID: "a", Text: "初", Explanation: "先"}}, Answers: []string{"a", "b"}}
}

func TestOrdering(t *testing.T) {
	p := orderingProblem()
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if !p.Correct([]string{"a", "b"}) || p.Correct([]string{"b", "a"}) || p.Correct([]string{"a"}) || p.Correct([]string{"a", "a"}) {
		t.Fatal("strict order")
	}
	for _, a := range [][]string{{"a"}, {"a", "a"}, {"a", "c"}, {"a", "b", "c"}} {
		p.Answers = a
		if validate(p) == nil {
			t.Fatal(a)
		}
	}
	p = orderingProblem()
	p.Type = "multiple"
	if !p.Correct([]string{"b", "a"}) {
		t.Fatal("multiple is unordered")
	}
}
