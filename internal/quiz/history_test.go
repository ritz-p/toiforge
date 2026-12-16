package quiz

import "testing"

func TestAnswerHistory(t *testing.T) {
	a := Problem{ID: "a", ConceptID: "c", Version: 1, Answers: []string{"ok"}}
	b := a
	b.ID = "b"
	bank := []Problem{a, b}
	rs := map[string]Record{"a": {Version: 1, Attempts: 7, Correct: 5, Last: Day, Streak: 1}}
	one := DefaultSchedule().Answer(bank, a, rs, []string{"ok"}, Attempt{At: 4 * Day})
	if one.Event.First || one.Event.Related || *one.Event.Elapsed != 3*Day || one.Record.Attempts != 8 || one.Record.Due != 11*Day {
		t.Fatal(one)
	}
	bank[0].Version++ // A new version does not erase earlier exposure to the same concept.
	two := DefaultSchedule().Answer(bank, b, rs, nil, Attempt{At: 5 * Day})
	if !two.Event.First || !two.Event.Related || two.Event.Elapsed != nil || two.Record.Due != 6*Day {
		t.Fatal(two)
	}
	stats := Summarize([]Attempt{one.Event, two.Event})
	if stats.Concepts["c"] != (Score{2, 1}) || stats.Groups["初見の類題"].Total != 1 || stats.Groups["復習"].Correct != 1 {
		t.Fatal(stats)
	}
	a.Version++
	a.ConceptID = ""
	next := DefaultSchedule().Answer(bank, a, rs, nil, Attempt{At: 6 * Day})
	if !next.Event.First || next.Event.Related || next.Record.Attempts != 1 {
		t.Fatal(next)
	}
}
