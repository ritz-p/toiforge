package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestGrouping(t *testing.T) {
	p := orderingProblem()
	p.Type = "grouping"
	p.Items = []string{"one", "two", "three"}
	p.Answers = []string{"a", "b", "a"}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if !p.Correct(p.Answers) || p.Correct([]string{"a", "a", "b"}) {
		t.Fatal("group assignments")
	}
	p.Answers = []string{"b", "b", "b"}
	if validate(p) == nil {
		t.Fatal("unused group")
	}
}

func TestMatchingVariantMetadata(t *testing.T) {
	p := orderingProblem()
	p.Type = "matching"
	p.Items = []string{"one", "two"}
	p.Variants = []quiz.Variant{{ID: "alt", Kind: "application", Question: "alternative", Explanation: "alt", Answers: p.Answers, Choices: append([]quiz.Choice(nil), p.Choices...)}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	p.Variants[0].Choices[0].ConceptID = "other"
	if validate(p) == nil {
		t.Fatal("replacement-only concept")
	}
}

func TestMatching(t *testing.T) {
	p := orderingProblem()
	p.Type = "matching"
	p.Items = []string{"one", "two"}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if !p.Correct(p.Answers) || p.Correct([]string{"b", "a"}) {
		t.Fatal("position")
	}
	for _, items := range [][]string{nil, {"one"}, {"one", "ONE"}} {
		p.Items = items
		if validate(p) == nil {
			t.Fatal(items)
		}
	}
}

func TestRepair(t *testing.T) {
	p := orderingProblem()
	p.Type = "repair"
	p.Answers = []string{"a"}
	if validate(p) == nil {
		t.Fatal("missing original")
	}
	p.Situation = "before"
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
}

func TestNextStep(t *testing.T) {
	p := orderingProblem()
	p.Type = "next_step"
	p.Answers = []string{"a"}
	if validate(p) == nil {
		t.Fatal("missing context")
	}
	p.Situation = "context"
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	p.Answers = []string{"a", "b"}
	if validate(p) == nil {
		t.Fatal("two next steps")
	}
}

func TestHotspot(t *testing.T) {
	p := orderingProblem()
	p.Type = "hotspot"
	p.Answers = []string{"a"}
	if validate(p) == nil {
		t.Fatal("missing diagram")
	}
	p.Diagram = &quiz.Diagram{Kind: "tree", Title: "選択", Rows: []string{"- root", "-- □", "-- □"}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
}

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
