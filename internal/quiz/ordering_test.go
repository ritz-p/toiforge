package quiz

import (
	"math/rand/v2"
	"testing"
)

func TestOrderingTransfer(t *testing.T) {
	p := Problem{Type: "ordering", ID: "order", Number: 2, Version: 1, ConceptID: "shared", Choices: []Choice{{ID: "b"}, {ID: "a"}}, Answers: []string{"a", "b"}}
	peer := Problem{ID: "peer", Version: 1, ConceptID: "shared", Number: 1}
	bank := []Problem{peer, p}
	records := map[string]Record{"peer": {Version: 1, Attempts: 1}}
	s := Session{Settings: Defaults(), Records: records, Mode: "related"}
	items, err := s.Deal(bank, bank, 1, rand.New(rand.NewPCG(1, 2)))
	if err != nil || items[0].ID != "order" || items[0].Format != "related" {
		t.Fatal(items, err)
	}
	for i, ids := range [][]string{{"b", "a"}, {"a", "b"}} {
		result := s.Settings.Review.Answer(bank, p, records, ids, Attempt{At: Day * int64(i+1), Format: "related"})
		if result.Event.Correct != (i == 1) || result.Event.Related != (i == 0) || result.Record.Streak != i || result.Record.Due <= result.Record.Last || Summarize([]Attempt{result.Event}).Formats["並べ替え（類題優先）"].Total != 1 {
			t.Fatal(result)
		}
		records[p.ID] = result.Record
	}
}
