package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestCourses(t *testing.T) {
	c := config{Sets: []problemSet{{Slug: "a"}, {Slug: "b"}}}
	for _, bad := range [][]course{{{"", []string{"a"}}}, {{"X", nil}}, {{"X", []string{"c"}}}, {{"X", []string{"a", "a"}}}, {{"X", []string{"a"}}, {"X", []string{"b"}}}} {
		c.Courses = bad
		if c.validateCourses() == nil {
			t.Fatalf("accepted %v", bad)
		}
	}
	c.Courses = []course{{"X", []string{"b", "a"}}, {"Y", []string{"a"}}}
	if err := c.validateCourses(); err != nil {
		t.Fatal(err)
	}
}
func TestTitleKey(t *testing.T) {
	q := quiz.Problem{Number: 1, Title: "journalctl -o json の読み取り", Type: "single", Answers: []string{"a"}, Choices: []quiz.Choice{{ID: "a", Text: "`journalctl -o json`"}, {ID: "b", Text: "other"}}}
	for _, want := range []bool{true, false} {
		found := false
		for _, h := range reviewHints(q) {
			if h.Rule == "title_key" {
				found = true
			}
		}
		if found != want {
			t.Fatal(q.Title)
		}
		q.Title = "ログの読み取り"
	}
}
