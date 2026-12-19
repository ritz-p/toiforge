package quiz

import (
	"math/rand/v2"
	"testing"
)

func TestPreferredPractice(t *testing.T) {
	p := Problem{ID: "x", Type: "single", Version: 1, Question: "base", Variants: []Variant{
		{ID: "a", Kind: "paraphrase", Question: "A"}, {ID: "b", Kind: "paraphrase", Question: "B"},
	}}
	bank := []Problem{p}
	r := rand.New(rand.NewPCG(1, 2))
	s := Session{Settings: Defaults(), Mode: "adaptive", Preferred: map[string]string{"x": "b"}}
	s.Settings.RotateVariants = true
	s.Records = map[string]Record{"x": {Version: 1, Attempts: 2, Streak: 2}}
	for _, id := range []string{"b", "", "a"} {
		s.Preferred["x"] = id
		out, err := s.Deal(bank, bank, 1, r)
		if err != nil || out[0].VariantID != id || len(bank[0].Variants) != 2 {
			t.Fatal(out, err)
		}
	}
	s.Preferred["x"] = "gone"
	if _, err := s.Deal(bank, bank, 1, r); err == nil {
		t.Fatal("unknown variant")
	}
	s.Mode = "paraphrase"
	if _, err := s.Deal(bank, bank, 1, r); err != nil {
		t.Fatal(err)
	}
}
