package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestPresentation(t *testing.T) {
	for _, x := range []struct {
		s    string
		flag bool
	}{
		{"`x", true}, {"```go\nx", true}, {"```\n\n```", true}, {"```go\n`x\n```", false},
		{"> ```yaml\n> x: 1\n> ```", false}, {"次の図を見てください", true},
		{"```sequence\nA -> B: data\nC -> A: ok\n```", true}, {"```table\n表\nx | y\na | b\n```", false},
	} {
		flag := false
		PresentationWarnings(quiz.Problem{Question: x.s}, func(string, string) { flag = true })
		if flag != x.flag {
			t.Fatal(x.s)
		}
	}
	q := quiz.Problem{Type: "fill", Question: "図の3行目は？", Diagram: &quiz.Diagram{Kind: "sequence", Actors: []string{"A", "B"}, Rows: []string{"A -> B: □"}}, Answers: []string{"a"}}
	count := 0
	PresentationWarnings(q, func(string, string) { count++ })
	if count != 1 {
		t.Fatal(count)
	}
}
