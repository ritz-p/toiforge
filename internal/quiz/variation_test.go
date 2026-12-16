package quiz

import (
	"math/rand/v2"
	"slices"
	"testing"
)

func TestDeal(t *testing.T) {
	a := Problem{ID: "a", Number: 1, Version: 1, ConceptID: "math", Choices: []Choice{{ID: "yes"}, {ID: "no"}}, Answers: []string{"yes"}}
	b := a
	b.ID = "b"
	b.Number = 2
	c := a
	c.ID = "c"
	c.Number = 3
	c.ConceptID = ""
	pool := []Problem{a, b, c}
	s := Session{Mode: "related", Shuffle: true, Settings: Defaults(), Records: map[string]Record{"a": {Version: 1, Attempts: 1}}}
	r := rand.New(rand.NewPCG(1, 1))
	for range 30 {
		items, err := s.Deal(pool, pool, 2, r)
		if err != nil || len(items) != 2 || items[0].ID == items[1].ID || !(items[0].ID == "b" && items[0].Format == "related" || items[1].ID == "b" && items[1].Format == "related") {
			t.Fatal(items, err)
		}
		if !items[0].Correct([]string{"yes"}) || items[0].Correct([]string{"no"}) {
			t.Fatal(items)
		}
	}
	items, err := s.Deal(pool, []Problem{c}, 1, r)
	if err != nil || items[0].ID != "c" || items[0].Format != "standard" {
		t.Fatal(items)
	}
	a.ShuffleChoices = new(bool)
	a.Variants = []Variant{{ID: "alt", Kind: "distractors", Choices: []Choice{{ID: "other"}}}}
	item, err := present(a, "distractors", true, r)
	if err != nil || item.Shuffled || item.Choices[1].ID != "other" || !slices.Equal(a.Answers, item.Answers) || a.Choices[1].ID != "no" {
		t.Fatal(item, err)
	}
}
