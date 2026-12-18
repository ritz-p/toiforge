package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestStages(t *testing.T) {
	p := orderingProblem()
	p.Type = "staged"
	p.Stages = []string{"first", "left", "right"}
	p.Choices = nil
	for i, id := range []string{"a", "b", "c", "d", "e", "f"} {
		p.Choices = append(p.Choices, quiz.Choice{ID: id, Stage: i/2 + 1, Next: []int{2, 3, 0, 0, 0, 0}[i], Text: id, Explanation: id})
	}
	p.Answers = []string{"b", "f"}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if !p.Correct(p.Answers) || p.Correct([]string{"f", "b"}) {
		t.Fatal("path")
	}
	for _, bad := range [][]string{{"b"}, {"a", "f"}, {"b", "f", "a"}, {"b", "unknown"}} {
		alt := p
		alt.Answers = bad
		if validate(alt) == nil {
			t.Fatal(bad)
		}
	}
	for _, bad := range []int{-1, 0, 1, 3, 4} {
		p.Choices[0].Next = bad
		if validate(p) == nil {
			t.Fatal(bad)
		}
	}
}
