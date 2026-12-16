package quiz

import (
	"math/rand/v2"
	"testing"
)

func TestReviewStages(t *testing.T) {
	p := Problem{ID: "a", Version: 1, Answers: []string{"a"}, ConceptID: "shared", Choices: []Choice{{ID: "a"}, {ID: "b"}}, Variants: []Variant{
		{Kind: "paraphrase", Question: "other?"},
		{Kind: "application", Question: "case?", Choices: []Choice{{ID: "x"}, {ID: "y"}}, Answers: []string{"y"}, Explanation: "case"},
	}}
	cfg := Defaults()
	cfg.ShuffleLayout = true
	cfg.Retrieval = true
	cfg.Layout.Enabled = []string{"grid"}
	s := Session{Mode: "adaptive", Records: map[string]Record{}, Settings: cfg, Now: Day}
	r := rand.New(rand.NewPCG(1, 7))
	deal := func(pool ...Problem) Item {
		items, e := s.Deal(pool, pool, 1, r)
		if e != nil {
			t.Fatal(e)
		}
		return items[0]
	}
	for i, want := range []string{"standard", "standard", "standard", "paraphrase", "application", "application"} {
		q := deal(p)
		if q.Format != want || q.Shuffled != (i > 0) || q.Retrieval != (i >= 4) || (q.Layout == "grid") != (i == 2) {
			t.Fatal(i, q)
		}
		if i == 3 {
			peer := p
			peer.ID = "b"
			first := deal(p, peer)
			if first.Format != "related" || first.ID != "b" {
				t.Fatal(first)
			}
			s.Settings.ConceptReview = false
			if deal(p, peer).ID != "a" {
				t.Fatal("disabled related priority")
			}
			s.Settings.ConceptReview = true
		}
		result := cfg.Review.Answer([]Problem{p}, q.Problem, s.Records, q.Answers, Attempt{At: s.Now})
		days := []int64{3, 7, 14, 30, 30, 30}
		if result.Record.Due-s.Now != days[i]*Day {
			t.Fatal(result)
		}
		s.Records["a"] = result.Record
		if deal(p).Format != "standard" {
			t.Fatal("early review changed method")
		}
		s.Now = result.Record.Due
	}
	p.Variants = nil
	if deal(p).Format != "standard" {
		t.Fatal("missing variant")
	}
	cfg.Review.RetryDays = 2
	failure := cfg.Review.Answer([]Problem{p}, p, s.Records, nil, Attempt{At: s.Now})
	if failure.Record.Due != s.Now+2*Day || failure.Record.Streak != 0 {
		t.Fatal(failure)
	}
}

func TestStats(t *testing.T) {
	gap := 10 * Day
	s := Summarize([]Attempt{
		{ID: "1", First: true, Concept: "m", Format: "standard", Layout: "vertical", Decoration: "plain"},
		{ID: "1", Correct: true, Concept: "m", Elapsed: &gap, Format: "reverse", Layout: "grid", Decoration: "plain", Retrieval: true},
		{ID: "2", First: true, Related: true, Correct: true, Concept: "m", Format: "standard", Layout: "vertical", Decoration: "plain"},
	})
	if s.Concepts["m"] != (Score{3, 2}) || s.Groups["初見"] != (Score{2, 1}) || s.Groups["初見の類題"].Total != 1 ||
		s.Design["配置・装飾の変化あり"].Total != 1 || s.Intervals["7–13 日"].Total != 1 || s.Formats["逆方向"].Correct != 1 {
		t.Fatal(s)
	}
}
