package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestSpotError(t *testing.T) {
	p := orderingProblem()
	p.Type = "spot_error"
	p.Answers = []string{"a"}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	p.Diagram = &quiz.Diagram{Kind: "sequence", Actors: []string{"A", "B"}, Rows: []string{"A -> B: □", "B -> A: □"}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	yes := true
	p.ShuffleChoices = &yes
	if validate(p) == nil {
		t.Fatal("shuffled targets")
	}
	p.ShuffleChoices = nil
	p.Diagram.Rows = p.Diagram.Rows[:1]
	if validate(p) == nil {
		t.Fatal("missing target")
	}
}
