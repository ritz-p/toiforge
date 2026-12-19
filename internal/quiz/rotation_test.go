package quiz

import (
	"math/rand/v2"
	"testing"
)

func TestRotateAndSave(t *testing.T) {
	p := Problem{ID: "lang", Version: 2, Type: "single", Question: "base", Answers: []string{"a"}, Variants: []Variant{
		{ID: "first", Kind: "paraphrase", Question: "A"},
		{ID: "second", Kind: "paraphrase", Question: "B"},
		{ID: "third", Kind: "application", Question: "C", Answers: []string{"a"}, Explanation: "reason"},
	}}
	bank := []Problem{p}
	r := rand.New(rand.NewPCG(5, 6))
	s := Session{Settings: Defaults(), Mode: "standard", Records: map[string]Record{"lang": {Version: 1, Attempts: 7, LastVariant: "first"}}}
	s.Settings.RotateVariants = true
	for i, want := range []string{"", "first", "second", "third", "", "first"} {
		items, err := s.Deal(bank, bank, 1, r)
		if err != nil || items[0].VariantID != want {
			t.Fatalf("deal %d: %v %v", i, items, err)
		}
		s.Records[p.ID] = DefaultSchedule().Answer(bank, items[0].Problem, s.Records, nil, Attempt{VariantID: items[0].VariantID}).Record
	}
	s.Mode = "paraphrase"
	got, err := s.Deal(bank, bank, 1, r)
	if err != nil || got[0].VariantID != "second" {
		t.Fatal(got, err)
	}
	s.Mode = "related"
	got, err = s.Deal(bank, bank, 1, r)
	if err != nil || got[0].Format != "paraphrase" {
		t.Fatal(got, err)
	}
	if len(bank[0].Variants) != 3 {
		t.Fatal("mutated bank")
	}
}
