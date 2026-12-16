package quiz

import (
	"math/rand/v2"
	"reflect"
	"slices"
	"testing"
)

func fixture() []Problem {
	return []Problem{
		{ID: "x", Number: 11, Categories: []string{"Go"}},
		{ID: "y", Number: 3, Categories: []string{"Go", "Web"}, Tags: []string{"map"}, Articles: []Article{{Slug: "numbers"}}, Difficulty: "beginner"},
		{ID: "z", Number: 7, Categories: []string{"Rust"}},
		{ID: "w", Number: 9, Categories: []string{"Go"}},
	}
}
func TestMatch(t *testing.T) {
	for _, tc := range []struct {
		f    Filter
		want []int
	}{
		{Filter{}, []int{3, 7, 9, 11}},
		{Filter{From: 3, To: 9}, []int{3, 7, 9}},
		{Filter{From: 7, To: 7}, []int{7}},
		{Filter{From: 7, To: 11, Category: "go"}, []int{9, 11}},
		{Filter{Category: "WEB", Article: "numbers", Difficulty: "beginner", Tag: "map"}, []int{3}},
		{Filter{Category: "Rust", Tag: "map"}, nil},
		{Filter{IDs: []string{}}, nil},
		{Filter{IDs: []string{"x", "z"}}, []int{7, 11}},
	} {
		got, e := Match(fixture(), tc.f)
		if e != nil {
			t.Fatal(e)
		}
		var nums []int
		for _, p := range got {
			nums = append(nums, p.Number)
		}
		if !slices.Equal(nums, tc.want) {
			t.Errorf("%v -> %v, want %v", tc.f, nums, tc.want)
		}
	}
	if _, e := Match(fixture(), Filter{From: 5, To: 4}); e == nil {
		t.Fatal("reversed range accepted")
	}
}
func TestPick(t *testing.T) {
	pool, _ := Match(fixture(), Filter{Category: "Go"})
	for seed := range 100 {
		rng := func() *rand.Rand { return rand.New(rand.NewPCG(uint64(seed), 0)) }
		a, e := Pick(pool, 2, false, false, rng())
		if e != nil || len(a) != 2 || a[0].ID == a[1].ID {
			t.Fatal(a, e)
		}
		b, _ := Pick(pool, 2, false, false, rng())
		if !reflect.DeepEqual(a, b) {
			t.Fatal("seed mismatch")
		}
		all, _ := Pick(pool, 0, false, false, rng())
		if len(all) != 3 || all[0].Number != 3 || all[1].Number != 9 || all[2].Number != 11 {
			t.Fatal(all)
		}
	}
	for _, n := range []int{-1, 4} {
		if _, e := Pick(pool, n, false, false, nil); e == nil {
			t.Fatal(n)
		}
	}
	if _, e := Pick(nil, 0, false, false, nil); e == nil {
		t.Fatal("empty pool")
	}
}
func TestGrade(t *testing.T) {
	p := Problem{Answers: []string{"a", "c"}}
	if !p.Correct([]string{"c", "a"}) || p.Correct([]string{"a", "a"}) || p.Correct([]string{"a"}) || p.Correct(nil) {
		t.Fatal("incorrect multi-choice grading")
	}
}
