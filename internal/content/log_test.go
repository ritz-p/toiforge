package content

import "testing"

func TestLogEvidence(t *testing.T) {
	p := orderingProblem()
	p.Type = "log_diagnosis"
	p.Answers = []string{"a"}
	p.Source = "start\n\ntimeout\n"
	for _, e := range [][]int{nil, {0}, {-1}, {1, 1}, {2}, {3, 1}, {4}} {
		p.Evidence = e
		if validate(p) == nil {
			t.Fatal(e)
		}
	}
	p.Evidence = []int{1, 3}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	p.Choices[0].Line = 3
	if validate(p) == nil {
		t.Fatal("line on log")
	}
	p.Choices[0].Line = 0
	p.Type = "single"
	p.Source = ""
	if validate(p) == nil {
		t.Fatal("evidence on other type")
	}
}
