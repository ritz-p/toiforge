package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
)

// Variants share the parent's ID and version; a transfer item needs its own problem ID.
type Variant struct {
	ID          string   `json:"id"`
	Kind        string   `json:"kind"`
	Question    string   `json:"question,omitempty"`
	Choices     []Choice `json:"choices,omitempty"`
	Answers     []string `json:"answers,omitempty"`
	Explanation string   `json:"explanation,omitempty"`
}

type Item struct {
	Flipped    bool   `json:"flipped,omitempty"`
	Layout     string `json:"layout"`
	Decoration string `json:"decoration"`
	Retrieval  bool   `json:"retrieval"`
	Problem
	Format    string `json:"format"`
	VariantID string `json:"variant_id"`
	Shuffled  bool   `json:"shuffled"`
}

func (p Problem) WithVariant(v Variant) (Problem, error) {
	// Alternate prompts may change the example or its assumptions.
	if v.Question != "" {
		p.FullCode = ""
		p.Environment = ""
	}
	switch v.Kind {
	case "paraphrase":
		if v.Question == "" || v.Choices != nil || v.Answers != nil {
			return p, fmt.Errorf("paraphrase requires only a new prompt and optional explanation")
		}
		p.Question = v.Question
	case "distractors":
		if v.Question != "" || v.Answers != nil || len(v.Choices) == 0 || len(v.Choices) != len(p.Choices)-len(p.Answers) {
			return p, fmt.Errorf("supply one replacement per incorrect choice")
		}
		p.Choices = slices.Clone(p.Choices)
		j := 0
		for i, c := range p.Choices {
			if slices.Contains(p.Answers, c.ID) {
				continue
			}
			if j >= len(v.Choices) {
				return p, fmt.Errorf("invalid original answer IDs")
			}
			p.Choices[i] = v.Choices[j]
			j++
		}
		if j != len(v.Choices) {
			return p, fmt.Errorf("incorrect number of replacements")
		}
	case "application", "reverse":
		if v.Question == "" || v.Explanation == "" || len(v.Answers) != len(p.Answers) {
			return p, fmt.Errorf("requires a new prompt, explanation and the original number of correct answers")
		}
		p.Question, p.Choices, p.Answers = v.Question, v.Choices, v.Answers
	default:
		return p, fmt.Errorf("unknown kind %q", v.Kind)
	}
	if v.Explanation != "" {
		p.Explanation = v.Explanation
	}
	p.Variants = nil
	return p, nil
}

func (p Problem) HasFormat(format string) bool {
	return slices.ContainsFunc(p.Variants, func(v Variant) bool { return v.Kind == format })
}

func present(p Problem, format string, shuffle bool, r *rand.Rand) (Item, error) {
	item := Item{Problem: p, Format: "standard"}
	var options []Variant
	for _, v := range p.Variants {
		if v.Kind == format {
			options = append(options, v)
		}
	}
	if len(options) > 0 {
		v := options[r.IntN(len(options))]
		q, err := p.WithVariant(v)
		if err != nil {
			return Item{}, err
		}
		item.Problem = q
		item.Format = v.Kind
		item.VariantID = v.ID
	}
	item.Variants = nil
	item.Shuffled = shuffle && p.canShuffle()
	if item.Shuffled {
		item.Choices = slices.Clone(item.Choices)
		r.Shuffle(len(item.Choices), func(i, j int) { item.Choices[i], item.Choices[j] = item.Choices[j], item.Choices[i] })
	}
	return item, nil
}

type Session struct {
	Groups   [][]string
	Now      int64
	Mode     string
	Shuffle  bool
	Settings Settings
	Records  map[string]Record
}

func (s Session) Deal(bank, pool []Problem, n int, r *rand.Rand) ([]Item, error) {
	if s.Mode == "adaptive" {
		if err := s.Settings.Review.Validate(); err != nil {
			return nil, err
		}
	}
	if n < 0 || n > len(pool) {
		return nil, fmt.Errorf("対象は %d 問です。出題数を変更してください", len(pool))
	}
	// Rank the filtered pool before taking N. Each problem can appear at most once.
	ps, err := Pick(pool, 0, s.Shuffle || n > 0 || len(s.Groups) > 0, false, r)
	if err != nil {
		return nil, err
	}
	plans := s.plans(bank, ps)
	if n > 0 {
		slices.SortStableFunc(ps, func(a, b Problem) int {
			return plans[b.ID].priority - plans[a.ID].priority
		})
	}
	if len(s.Groups) > 0 {
		ps, err = balanced(ps, s.Groups, n, r)
		if err != nil {
			return nil, err
		}
	} else if n > 0 {
		ps = ps[:n]
		if !s.Shuffle {
			slices.SortFunc(ps, func(a, b Problem) int { return a.Number - b.Number })
		}
	}
	out := make([]Item, 0, len(ps))
	for _, p := range ps {
		plan := plans[p.ID]
		item, err := present(p, plan.mode, plan.settings.ShuffleChoices, r)
		if err != nil {
			return nil, err
		}
		if plan.mode == "related" {
			item.Format = "related"
		}
		item.Flipped = p.Bidirectional && Current(s.Records, p).Attempts%2 == 1
		item.Layout, item.Decoration = plan.settings.presentation(item.Choices, r)
		// Only the generic choice lists can switch between columns and rows.
		switch item.Type {
		case "line_select", "spot_error", "hotspot", "matching", "grouping", "staged":
			item.Layout = "vertical"
		}
		item.Retrieval = plan.settings.Retrieval && item.Type != "line_select" && item.Type != "spot_error" && item.Type != "hotspot"
		out = append(out, item)
	}
	return out, nil
}
