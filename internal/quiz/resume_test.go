package quiz

import "testing"

func TestResume(t *testing.T) {
	p := Problem{ID: "x", Version: 2, Choices: []Choice{{ID: "a"}, {ID: "b"}}, Answers: []string{"a"}, Variants: []Variant{{ID: "rev", Kind: "reverse", Question: "alternate", Explanation: "why", Choices: []Choice{{ID: "c"}, {ID: "d"}}, Answers: []string{"d"}}}}
	s := SavedItem{ID: "x", Version: 2, VariantID: "rev", Format: "reverse", Order: []string{"d", "c"}, Shuffled: true, Layout: "grid", Decoration: "sand", Retrieval: true}
	bank := []Problem{p, {ID: "y"}}
	items, err := Resume(bank, []SavedItem{s})
	if err != nil || len(items) != 1 || !items[0].Correct([]string{"d"}) || items[0].Question != "alternate" || items[0].Choices[0].ID != "d" || p.Variants[0].Choices[0].ID != "c" || !items[0].Retrieval {
		t.Fatal(items, err)
	}
	for _, change := range []func(*SavedItem){
		func(v *SavedItem) { v.ID = "unknown" },
		func(v *SavedItem) { v.Version++ },
		func(v *SavedItem) { v.VariantID = "gone" },
		func(v *SavedItem) { v.Format = "standard" },
		func(v *SavedItem) { v.Order = []string{"d", "d"} },
		func(v *SavedItem) { v.Order = []string{"a", "b"} },
		func(v *SavedItem) { v.Shuffled = false },
	} {
		bad := s
		change(&bad)
		if _, err := Resume(bank, []SavedItem{bad}); err == nil {
			t.Fatal(bad)
		}
	}
	if _, err := Resume(bank, []SavedItem{s, s}); err == nil {
		t.Fatal("duplicate problem")
	}
	p.ShuffleChoices = new(bool)
	if _, err := Resume([]Problem{p}, []SavedItem{s}); err == nil {
		t.Fatal("locked order")
	}
}

func TestResumeAdditionalDistractor(t *testing.T) {
	p := Problem{ID: "x", Type: "single", Version: 1, Answers: []string{"b"}, Choices: []Choice{{ID: "a"}, {ID: "b"}, {ID: "extra_c"}}}
	s := SavedItem{ID: "x", Version: 1, Layout: "vertical", Decoration: "plain", Format: "standard", Shuffled: true, Order: []string{"b", "a"}}
	items, err := Resume([]Problem{p}, []SavedItem{s})
	if err != nil || len(items[0].Choices) != 3 || !items[0].Correct([]string{"b"}) {
		t.Fatal(items, err)
	}
	s.Order = []string{"a", "extra_c"}
	if _, err = Resume([]Problem{p}, []SavedItem{s}); err == nil {
		t.Fatal("missing answer")
	}
}
