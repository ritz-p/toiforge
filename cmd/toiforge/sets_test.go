package main

import (
	"testing"

	"github.com/ritz-p/toiforge/internal/quiz"
)

func TestProblemSets(t *testing.T) {
	if err := run([]string{"validate", "-config", "../../example/sets.toml"}); err != nil {
		t.Fatal(err)
	}
	bank := []quiz.Problem{
		{ID: "first", Number: 1, Categories: []string{"math"}, Tags: []string{"odd"}, Articles: []quiz.Article{{Slug: "1"}}},
		{ID: "second", Number: 2, Categories: []string{"math"}, Tags: []string{"even"}, Articles: []quiz.Article{{Slug: "2"}}},
	}
	valid := problemSet{Title: "Intro", Category: "math", Tag: "odd", Article: "1"}
	if err := validateSets([]problemSet{valid}, bank); err != nil {
		t.Fatal(err)
	}
	for _, sets := range [][]problemSet{
		{{Title: " ", Category: "math"}},
		{{Title: "No filter"}},
		{valid, {Title: " Intro ", Category: "math"}},
		{{Title: "Missing", Article: "3"}},
		{{Title: "Intersection", Article: "2", Tag: "odd"}},
	} {
		if validateSets(sets, bank) == nil {
			t.Errorf("accepted invalid sets: %+v", sets)
		}
	}
}
