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
		{"- ```go\n  x\n  ```", false}, {"次の図 ![図](https://example.org/a.png)", false}, {"```table\n表\na | b\n1  |  A\n```", false}, {"`x", true}, {"```go\nx", true}, {"```\n\n```", true}, {"```go\n`x\n```", false},
		{"> ```yaml\n> x: 1\n> ```", false}, {"次の図を見てください", true},
		{"次の図を見てください。\n\n    A -> B\n    B -> C", false},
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

func TestActorCountIsNotBlankCount(t *testing.T) {
	q := quiz.Problem{Type: "ordering", Question: "図の2つの登場人物", Diagram: &quiz.Diagram{Kind: "sequence", Actors: []string{"A", "B"}}}
	PresentationWarnings(q, func(_, msg string) { t.Error(msg) })
}
