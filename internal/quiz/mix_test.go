package quiz

import (
	"fmt"
	"math/rand/v2"
	"testing"
)

func TestMixBalancesAcrossTitles(t *testing.T) {
	var bank []Problem
	var groups [][]string
	for group, size := range []int{40, 20, 10, 10, 10, 10, 10, 10} {
		var ids []string
		for j := 0; j < size; j++ {
			id := fmt.Sprintf("%d-%d", group, j)
			bank = append(bank, Problem{ID: id, Number: len(bank) + 1, Title: fmt.Sprint(group)})
			ids = append(ids, id)
		}
		groups = append(groups, ids)
	}
	r := rand.New(rand.NewPCG(15, 19))
	s := Session{Groups: groups, Settings: Defaults()}
	extra := map[string]bool{}
	for i := 0; i < 40; i++ {
		for _, n := range []int{1, 5, 8, 10, 20, 50, 100, 0} {
			items, err := s.Deal(bank, bank, n, r)
			want := n
			if n == 0 {
				want = len(bank)
			}
			if err != nil || len(items) != want {
				t.Fatal(n, len(items), err)
			}
			seen := map[string]bool{}
			counts := map[string]int{}
			for _, item := range items {
				if seen[item.ID] {
					t.Fatal("duplicate", item.ID)
				}
				seen[item.ID] = true
				counts[item.Title]++
			}
			if len(counts) != min(want, 8) {
				t.Fatal(n, counts)
			}
			if want <= 80 {
				for title, c := range counts {
					if c < want/8 || c > (want+7)/8 {
						t.Fatal(n, counts)
					}
					if n == 10 && c == 2 {
						extra[title] = true
					}
				}
			}
			if n == 100 && (counts["0"] != 20 || counts["1"] != 20) {
				t.Fatal(counts)
			}
		}
	}
	if len(extra) != 8 {
		t.Fatal("extra slots not rotated", extra)
	}
}

func TestMixDeduplicatesAndKeepsPriorities(t *testing.T) {
	bank := []Problem{{ID: "a", Version: 1}, {ID: "b", Version: 1}, {ID: "c", Version: 1}, {ID: "d", Version: 1}}
	s := Session{Groups: [][]string{{"a", "b", "c"}, {"b", "d", "outside"}}, Mode: "adaptive", Settings: Defaults(), Now: Day, Records: map[string]Record{
		"c": {Version: 1, Attempts: 1, Due: 1}, "d": {Version: 1, Attempts: 1, Due: 1},
	}}
	r := rand.New(rand.NewPCG(4, 7))
	for range 15 {
		items, err := s.Deal(bank, bank, 2, r)
		if err != nil || len(items) != 2 || items[0].ID == items[1].ID {
			t.Fatal(items, err)
		}
		for _, q := range items {
			if q.ID != "c" && q.ID != "d" {
				t.Fatal(q.ID)
			}
		}
		all, err := s.Deal(bank, bank, 0, r)
		if err != nil || len(all) != 4 {
			t.Fatal(all, err)
		}
		seen := map[string]bool{}
		for _, q := range all {
			if seen[q.ID] || q.ID == "outside" {
				t.Fatal(q.ID)
			}
			seen[q.ID] = true
		}
	}
	s.Groups = [][]string{{"a", "b"}, {"b"}}
	if _, err := s.Deal(bank, bank, 3, r); err == nil {
		t.Fatal("insufficient distinct IDs")
	}
}
