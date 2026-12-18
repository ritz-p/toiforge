package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestTemplates(t *testing.T) {
	for _, tc := range []struct {
		kind      string
		good, bad []string
	}{
		{"tree", []string{"- root", "-- □"}, []string{"- root", "--- □"}},
		{"array", []string{"0 | □ | a"}, []string{"0 | □"}},
		{"table", []string{"A | B", "a | □"}, []string{"A | □", "a | b"}},
		{"state", []string{"step | x", "a | □"}, []string{"step | x", "a | □ | b"}},
		{"graph", []string{"A + B -> □ | note"}, []string{"A + B -> □ + D | note"}},
	} {
		p := orderingProblem()
		p.Type = "fill"
		p.Answers = []string{"b"}
		p.Diagram = &quiz.Diagram{Title: "例", Kind: tc.kind, Rows: tc.good}
		if err := validate(p); err != nil {
			t.Fatal(tc, err)
		}
		p.Diagram.Rows = tc.bad
		if validate(p) == nil {
			t.Fatal(tc)
		}
	}
}
