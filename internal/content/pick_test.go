package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestOrderingWithUnusedCandidates(t *testing.T) {
	p := orderingProblem()
	p.Choices = append(p.Choices, quiz.Choice{ID: "c", Text: "対象外", Explanation: "今回不要"})
	for _, bad := range []int{-1, 0, 1, 3, 4} {
		p.Pick = bad
		if validate(p) == nil {
			t.Fatal("invalid pick", bad)
		}
	}
	p.Pick = 2
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	if !p.Correct(p.Answers) {
		t.Fatal("valid steps")
	}
	for _, ids := range [][]string{{"b", "a"}, {"a", "c"}, {"a", "b", "c"}, {"a", "a"}} {
		if p.Correct(ids) {
			t.Fatal(ids)
		}
	}
	p.Type = "multiple"
	if validate(p) == nil {
		t.Fatal("pick only applies to ordering")
	}
}
