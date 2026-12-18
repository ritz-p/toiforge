package quiz

import (
	"slices"
	"testing"
)

func TestPairMarks(t *testing.T) {
	p := Problem{ID: "example", Version: 1, Type: "matching", Answers: []string{"z", "a", "b"}}
	result := DefaultSchedule().Answer(nil, p, nil, []string{"b", "a", "z"}, Attempt{})
	if result.Record.Attempts != 1 || result.Event.Correct || !slices.Equal(result.Event.PairMarks, []bool{false, true, false}) {
		t.Fatal(result)
	}
	p.Type = "grouping"
	if len(DefaultSchedule().Answer(nil, p, nil, p.Answers, result.Event).Event.PairMarks) > 0 {
		t.Fatal("stale marks")
	}
}
