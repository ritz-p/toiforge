package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestFill(t *testing.T) {
	p := orderingProblem()
	p.Type = "fill"
	p.Diagram = &quiz.Diagram{Kind: "sequence", Actors: []string{"A", "B"}, Rows: []string{"A -> B: □", "B -> A: □"}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if p.Correct([]string{"b", "a"}) || !p.Correct(p.Answers) {
		t.Fatal("wrong order")
	}
	p.Answers = []string{"b"}
	if validate(p) == nil {
		t.Fatal("wrong count")
	}
	for _, row := range []string{"A -> A: □", "A -> C: □", "A -> B: □ | note", "A -> B: x□", "bad", ""} {
		p.Diagram.Rows = []string{row}
		if validate(p) == nil {
			t.Fatal(row)
		}
	}
	p.Diagram.Rows = []string{"A -> B: □"}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	p.Diagram = nil
	if validate(p) == nil {
		t.Fatal("missing template")
	}
}
