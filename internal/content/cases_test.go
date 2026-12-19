package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestCases(t *testing.T) {
	p := quiz.Problem{Number: 1, ID: "x", Title: "test", Version: 1, Difficulty: "beginner", Categories: []string{"test"}, Question: "?", Explanation: "why", Answers: []string{"a"}, Choices: []quiz.Choice{{ID: "a", Text: "one", Explanation: "1"}, {ID: "b", Text: "two", Explanation: "2"}}}
	for _, kind := range []string{"diff", "what_if", "log_correlation", "minimal_fix", "insufficient_info", "state_trace"} {
		p.Type = kind
		p.Panels = []quiz.Panel{{Title: "Before", Body: "x = 1"}, {Title: "After", Body: "x = 2"}}
		if kind == "state_trace" {
			p.Items = []string{"first", "second", "third"}
			p.Answers = []string{"a", "b", "a"}
		}
		if err := validate(p); err != nil || !p.Correct(p.Answers) || p.Correct([]string{"b"}) || p.Correct([]string{"a", "a", "b"}) {
			t.Fatal(kind, err)
		}
		p.Panels = nil
		if validate(p) == nil {
			t.Fatal("missing panels", kind)
		}
	}
	p.Items = nil
	p.Answers = []string{"a"}
	p.Type = "diff"
	p.Panels = []quiz.Panel{{Title: "A", Body: "one"}, {Title: "B", Body: "one"}}
	if validate(p) == nil {
		t.Fatal("identical")
	}
	p.Type = "log_correlation"
	p.Panels = p.Panels[:1]
	if validate(p) == nil {
		t.Fatal("one log")
	}
	p.Type = "single"
	if validate(p) == nil {
		t.Fatal("panel on non-case")
	}
}

func TestTraceDistractors(t *testing.T) {
	q := quiz.Problem{Type: "state_trace", Choices: []quiz.Choice{{ID: "a"}, {ID: "b"}, {ID: "c"}}, Answers: []string{"a", "b", "a"}}
	v := quiz.Variant{Kind: "distractors", Choices: []quiz.Choice{{ID: "other"}}}
	got, err := q.WithVariant(v)
	if err != nil || got.Choices[2].ID != "other" || !got.Correct(q.Answers) {
		t.Fatal(got, err)
	}
	v.Choices = append(v.Choices, quiz.Choice{ID: "extra"})
	if _, err = q.WithVariant(v); err == nil {
		t.Fatal("extra choice accepted")
	}
}
