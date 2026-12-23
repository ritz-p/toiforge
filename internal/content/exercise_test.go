package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestAlternatePaths(t *testing.T) {
	p := quiz.Problem{Type: "ordering", Choices: []quiz.Choice{{ID: "a"}, {ID: "b"}, {ID: "c"}}, Answers: []string{"a", "b", "c"}, Alternatives: [][]string{{"b", "a", "c"}}}
	if !validExercise(p) || !p.Correct(p.Answers) || !p.Correct(p.Alternatives[0]) || p.Correct([]string{"c", "a", "b"}) {
		t.Fatal("order")
	}
	for _, bad := range [][]string{{"x", "b", "c"}, {"b", "b", "c"}, {"a", "b"}, p.Answers} {
		p.Alternatives = [][]string{bad}
		if validExercise(p) {
			t.Fatal(bad)
		}
	}
	p = quiz.Problem{Type: "branch_case", Stages: []string{"A", "B", "C"}, Choices: []quiz.Choice{
		{ID: "a", Stage: 1, Next: 2}, {ID: "b", Stage: 1, Next: 3}, {ID: "c", Stage: 2}, {ID: "d", Stage: 2}, {ID: "e", Stage: 3}, {ID: "f", Stage: 3}},
		Answers: []string{"a", "c"}, Alternatives: [][]string{{"b", "f"}}}
	if !validExercise(p) || !p.Correct(p.Alternatives[0]) {
		t.Fatal("branch")
	}
	p.Alternatives = [][]string{{"a", "f"}}
	if validExercise(p) {
		t.Fatal("unreachable step")
	}
}
func TestChartData(t *testing.T) {
	p := quiz.Problem{Type: "chart", Panels: []quiz.Panel{{Body: "09 | -3\n10 | 0"}}}
	if !validExercise(p) {
		t.Fatal("chart")
	}
	for _, bad := range []string{"09 | NaN", "10 | 2", "09 | Infinity", "09 | 1_2", "09"} {
		p.Panels[0].Body = "10 | 1\n" + bad
		if validExercise(p) {
			t.Fatal(bad)
		}
	}
}

func TestMissingStages(t *testing.T) {
	for _, kind := range []string{"incident", "terminal_session"} {
		if validExercise(quiz.Problem{Type: kind, Answers: []string{"a", "b", "c"}}) {
			t.Fatal(kind)
		}
	}
}
