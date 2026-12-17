package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/ritz-p/toiforge/internal/quiz"
)

func TestLibraryCategories(t *testing.T) {
	if err := run([]string{"validate", "-config", "../../example/categories.toml"}); err != nil {
		t.Fatal(err)
	}
	bank := []quiz.Problem{{ID: "one", Number: 1, Categories: []string{"Go"}}}
	set := problemSet{Title: "Basics", Category: "Go", Categories: []setCategory{
		{Parent: "Programming", Child: "Go"},
		{Parent: "Programming", Child: "Basics"},
		{Parent: "Review", Child: "Basics"},
		{Parent: "Practice"},
	}}
	if err := validateSets([]problemSet{set}, bank); err != nil {
		t.Fatal(err)
	}
	if set.filter().Category != "Go" {
		t.Fatal("library paths changed the question filter")
	}
	for _, bad := range []setCategory{
		{Child: "orphan"}, {Parent: " "}, {Parent: "A", Child: " "},
		{Parent: "A", Child: "a"}, {Parent: "すべて"}, {Parent: "A", Child: "すべて"},
		{Parent: "programming", Child: "GO"}, {Parent: "practice"},
	} {
		invalid := set
		invalid.Categories = append(invalid.Categories, bad)
		if err := validateSets([]problemSet{invalid}, bank); err == nil {
			t.Errorf("accepted invalid path: %+v", bad)
		}
	}
	set.Category = ""
	if err := validateSets([]problemSet{set}, bank); err == nil {
		t.Error("a library path is not a question filter")
	}
}

func TestNoGrandchildren(t *testing.T) {
	root, err := filepath.Abs("../../example/content")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "categories.toml")
	for _, extra := range []string{"grandchild = 'C'", "children = ['C']"} {
		raw := "title='Demo'\nblog_url='https://example.org'\ncontent='" + root +
			"'\n[[sets]]\ntitle='Test'\ncategory='計算'\ncategories=[{parent='A', child='B', " + extra + "}]\n"
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		if err := run([]string{"validate", "-config", path}); err == nil {
			t.Errorf("accepted nested path with %s", extra)
		}
	}
}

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
