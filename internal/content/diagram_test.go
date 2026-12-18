package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestMessageDirection(t *testing.T) {
	p := orderingProblem()
	p.Choices[0].From = "B"
	p.Choices[1].From = "A"
	if validate(p) == nil {
		t.Fatal("missing diagram")
	}
	p.Diagram = &quiz.Diagram{Kind: "sequence", Actors: []string{"A", "B"}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][]string{{"A", "C"}, {"A", "A"}, {"A"}, {"A", "B", "C"}} {
		p.Diagram.Actors = bad
		if validate(p) == nil {
			t.Fatal(bad)
		}
	}
}
