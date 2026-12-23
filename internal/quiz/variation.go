package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
)

// Variants share the parent's ID and version; a transfer item needs its own problem ID.
type Variant struct {
	Task        *Task    `json:"task,omitempty"`
	ID          string   `json:"id"`
	Kind        string   `json:"kind"`
	Question    string   `json:"question,omitempty"`
	Choices     []Choice `json:"choices,omitempty"`
	Answers     []string `json:"answers,omitempty"`
	Explanation string   `json:"explanation,omitempty"`
}

// Task replaces all presentation and grading fields. Only identity, scope and
// citations are shared with the original. In particular no old evidence leaks.
type Task struct {
	Alternatives   [][]string `json:"alternatives,omitempty"`
	Difficulty     string     `json:"difficulty,omitempty"`
	Panels         []Panel    `json:"panels,omitempty"`
	Type           string     `json:"type"`
	Question       string     `json:"question"`
	Explanation    string     `json:"explanation"`
	Choices        []Choice   `json:"choices"`
	Answers        []string   `json:"answers"`
	Source         string     `json:"source,omitempty"`
	Evidence       []int      `json:"evidence,omitempty"`
	Items          []string   `json:"items,omitempty"`
	Pick           int        `json:"pick,omitempty"`
	Diagram        *Diagram   `json:"diagram,omitempty"`
	Stages         []string   `json:"stages,omitempty"`
	Situation      string     `json:"situation,omitempty"`
	Environment    string     `json:"environment,omitempty"`
	FullCode       string     `yaml:"full_code" json:"full_code,omitempty"`
	ShuffleChoices *bool      `yaml:"shuffle_choices" json:"shuffle_choices,omitempty"`
}

func (t Task) apply(p Problem) Problem {
	if t.Difficulty != "" {
		p.Difficulty = t.Difficulty
	}
	p.Alternatives = t.Alternatives
	p.Panels = t.Panels
	p.Type, p.Question, p.Explanation = t.Type, t.Question, t.Explanation
	p.Choices, p.Answers, p.Source, p.Evidence = t.Choices, t.Answers, t.Source, t.Evidence
	p.Items, p.Pick, p.Diagram, p.Stages, p.Situation = t.Items, t.Pick, t.Diagram, t.Stages, t.Situation
	p.Environment, p.FullCode, p.ShuffleChoices = t.Environment, t.FullCode, t.ShuffleChoices
	p.Bidirectional = false
	p.Variants = nil
	return p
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
	if v.Task != nil {
		if !slices.Contains([]string{"application", "reverse", "paraphrase"}, v.Kind) || v.Question != "" || v.Choices != nil || v.Answers != nil || v.Explanation != "" {
			return p, fmt.Errorf("task must be a standalone application, reverse or paraphrase")
		}
		return v.Task.apply(p), nil
	}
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
		if v.Question != "" || v.Answers != nil || len(v.Choices) == 0 {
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
		p.Alternatives = nil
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
	item.Shuffled = shuffle && item.canShuffle()
	if item.Shuffled {
		item.Choices = slices.Clone(item.Choices)
		r.Shuffle(len(item.Choices), func(i, j int) { item.Choices[i], item.Choices[j] = item.Choices[j], item.Choices[i] })
	}
	return item, nil
}

// rotate keeps the original in the cycle. Explicit formats get first
// preference, except for the exact task answered last time.
func rotate(p Problem, rec Record, mode string) (Problem, string) {
	if rec.Attempts == 0 || len(p.Variants) == 0 {
		return p, mode
	}
	last := -1
	var preferred []Variant
	for i, v := range p.Variants {
		if v.ID == rec.LastVariant {
			last = i
			continue
		}
		if v.Kind == mode {
			preferred = append(preferred, v)
		}
	}
	if len(preferred) > 0 {
		p.Variants = preferred
		return p, mode
	}
	if last+1 == len(p.Variants) {
		return p, "standard"
	}
	v := p.Variants[last+1]
	p.Variants = []Variant{v}
	return p, v.Kind
}

type Session struct {
	// An empty variant ID explicitly requests the original question.
	Preferred map[string]string
	Groups    [][]string
	Now       int64
	Mode      string
	Shuffle   bool
	Settings  Settings
	Records   map[string]Record
}

func (s Session) selectRound(bank, pool []Problem, n int, r *rand.Rand) ([]Problem, map[string]plan, error) {
	if s.Mode == "adaptive" {
		if err := s.Settings.Review.Validate(); err != nil {
			return nil, nil, err
		}
	}
	if n < 0 || n > len(pool) {
		return nil, nil, fmt.Errorf("対象は %d 問です。出題数を変更してください", len(pool))
	}
	// Rank the filtered pool before taking N. Each problem can appear at most once.
	ps, err := Pick(pool, 0, s.Shuffle || n > 0 || len(s.Groups) > 0, false, r)
	if err != nil {
		return nil, nil, err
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
			return nil, nil, err
		}
	} else if n > 0 {
		ps = ps[:n]
		if !s.Shuffle {
			slices.SortFunc(ps, func(a, b Problem) int { return a.Number - b.Number })
		}
	}
	return ps, plans, nil
}

// SelectIDs schedules against the complete catalog without needing question bodies.
func (s Session) SelectIDs(bank, pool []Problem, n int, r *rand.Rand) ([]string, error) {
	ps, _, err := s.selectRound(bank, pool, n, r)
	if err != nil {
		return nil, err
	}
	ids := make([]string, len(ps))
	for i, p := range ps {
		ids[i] = p.ID
	}
	return ids, nil
}

// DealSelected keeps the scheduled order after loading the requested bodies.
// Adaptive targets depend on the original pool, including unselected peers.
func (s Session) DealSelected(bank, pool []Problem, ids []string, r *rand.Rand) ([]Item, error) {
	byID := make(map[string]Problem, len(pool))
	for _, p := range pool {
		byID[p.ID] = p
	}
	ps := make([]Problem, len(ids))
	for i, id := range ids {
		p, ok := byID[id]
		if !ok || p.Question == "" {
			return nil, fmt.Errorf("missing or duplicate question %q", id)
		}
		ps[i] = p
		delete(byID, id)
	}
	return s.presentRound(ps, s.plans(bank, pool), r)
}

func (s Session) Deal(bank, pool []Problem, n int, r *rand.Rand) ([]Item, error) {
	ps, plans, err := s.selectRound(bank, pool, n, r)
	if err != nil {
		return nil, err
	}
	return s.presentRound(ps, plans, r)
}

func (s Session) presentRound(ps []Problem, plans map[string]plan, r *rand.Rand) ([]Item, error) {
	out := make([]Item, 0, len(ps))
	for _, p := range ps {
		plan := plans[p.ID]
		if id, ok := s.Preferred[p.ID]; ok && (s.Mode == "standard" || s.Mode == "adaptive") {
			// Resolve suggestions against the original bank. The browser only
			// supplies IDs and cannot replace a task or its grading key.
			plan.mode = "standard"
			if id != "" {
				i := slices.IndexFunc(p.Variants, func(v Variant) bool { return v.ID == id })
				if i < 0 {
					return nil, fmt.Errorf("unknown practice variant %q for %s", id, p.ID)
				}
				p.Variants = p.Variants[i : i+1]
				plan.mode = p.Variants[0].Kind
			}
		} else if s.Settings.RotateVariants {
			p, plan.mode = rotate(p, Current(s.Records, p), plan.mode)
		}
		item, err := present(p, plan.mode, plan.settings.ShuffleChoices, r)
		if err != nil {
			return nil, err
		}
		if plan.mode == "related" {
			item.Format = "related"
		}
		item.Flipped = item.Bidirectional && Current(s.Records, p).Attempts%2 == 1
		item.Layout, item.Decoration = plan.settings.presentation(item.Choices, r)
		// Only the generic choice lists can switch between columns and rows.
		switch Interaction(item.Type) {
		case "line_select", "spot_error", "hotspot", "multi_hotspot", "impact", "matching", "grouping", "state_trace", "staged":
			item.Layout = "vertical"
		}
		item.Retrieval = plan.settings.Retrieval && item.Type != "line_select" && item.Type != "spot_error" && item.Type != "hotspot" && item.Type != "impact" && item.Type != "multi_hotspot"
		out = append(out, item)
	}
	return out, nil
}
