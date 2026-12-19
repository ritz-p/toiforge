package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"math/rand/v2"
	"strings"
	"testing"
)

func TestTaskVariant(t *testing.T) {
	p := quiz.Problem{ID: "test", Number: 1, Version: 1, Type: "matching", Difficulty: "beginner", Categories: []string{"Go"}, Bidirectional: true, Title: "Title", Question: "one", Explanation: "base", Items: []string{"a", "b"}, Answers: []string{"a", "b"}, Choices: []quiz.Choice{{ID: "a", Text: "1", Explanation: "one", ConceptID: "base"}, {ID: "b", Text: "2", Explanation: "two"}}}
	task := &quiz.Task{Type: "line_select", Question: "Choose **y**", Source: "x\ny", Answers: []string{"y"}, Choices: []quiz.Choice{{ID: "x", Text: "x", Line: 1, Explanation: "x"}, {ID: "y", Text: "y", Line: 2, Explanation: "y"}}, Explanation: "right"}
	p.Variants = []quiz.Variant{{ID: "v", Kind: "application", Task: task}}
	if err := validate(p); err != nil {
		t.Fatal(err)
	}
	task.Choices[1].Line = 3
	if validate(p) == nil {
		t.Fatal("invalid source accepted")
	}
	task.Choices[1].Line = 2
	bank := []quiz.Problem{p}
	if err := Render(bank); err != nil {
		t.Fatal(err)
	}
	s := quiz.Session{Settings: quiz.Defaults(), Mode: "application", Records: map[string]quiz.Record{"test": {Version: 1, Attempts: 1}}}
	items, err := s.Deal(bank, bank, 1, rand.New(rand.NewPCG(1, 2)))
	if err != nil {
		t.Fatal(err)
	}
	q := items[0]
	if q.Shuffled || q.Flipped || len(q.Items) != 0 || !q.Correct([]string{"y"}) || q.Correct([]string{"x"}) || !strings.Contains(q.Question, "<strong>y</strong>") {
		t.Fatal(q)
	}
	saved := quiz.SavedItem{ID: q.ID, Version: 1, VariantID: "v", Format: q.Format, Order: []string{"x", "y"}, Layout: q.Layout, Decoration: q.Decoration}
	resumed, err := quiz.Resume(bank, []quiz.SavedItem{saved})
	if err != nil || resumed[0].Source != q.Source || !resumed[0].Correct(q.Answers) {
		t.Fatal(err, resumed)
	}
	if bank[0].Type != "matching" || !bank[0].Correct(p.Answers) {
		t.Fatal("original mutated")
	}
}
