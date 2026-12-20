package content

import "testing"

func TestLessonFigures(t *testing.T) {
	for _, tc := range []struct {
		kind, rows string
		ok         bool
	}{
		{"timespan", "api | 0 | 90\ndb | 8 | 78", true},
		{"timespan", "x | 3 | 2", false}, {"timespan", "x | 0 | Inf", false},
		{"messages", "a | b | 1\nb | c | 2", true}, {"messages", "a | a | 1", false},
		{"topology", "router | proxy | TCP", true}, {"memory", "ptr | xs | array", true},
		{"queryplan", "- join | 8 | total\n-- scan | 3 | once", true},
		{"queryplan", "-- scan | 3 | once", false},
		{"rangeplot", "t0 | 0 | out\nt1 | 1 | in", true},
		{"rangeplot", "t0 | 1 | out\nt1 | 0 | out", false},
		{"rangeplot", "t0 | NaN | in\nt1 | 2 | in", false},
		{"setmap", "a | both | b", true}, {"beforeafter", "key |  | new", false},
	} {
		if validVisual(tc.kind, "例\n"+tc.rows) != tc.ok {
			t.Errorf("%s %q", tc.kind, tc.rows)
		}
	}
}
