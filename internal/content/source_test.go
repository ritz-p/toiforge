package content

import "testing"

func TestLineSelection(t *testing.T) {
	p := orderingProblem()
	p.Type = "line_select"
	p.Source = "spec:\n\n  count: 2\n  value: <tag>\n"
	p.Answers = []string{"a"}
	p.Choices[0].Line = 3
	p.Choices[1].Line = 4
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{-1, 0, 2, 3, 5} {
		p.Choices[1].Line = n
		if validate(p) == nil {
			t.Fatal(n)
		}
	}
	p.Choices[1].Line = 4
	yes := true
	p.ShuffleChoices = &yes
	if validate(p) == nil {
		t.Fatal("shuffled source")
	}
	p.Type = "single"
	if validate(p) == nil {
		t.Fatal("source on unrelated type")
	}
}
