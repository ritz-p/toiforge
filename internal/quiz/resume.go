package quiz

import (
	"fmt"
	"slices"
	"strings"
)

// SavedItem identifies a presentation, never the HTML or the answer key.
type SavedItem struct {
	Flipped    bool
	ID         string
	Version    int
	VariantID  string `json:"variant_id"`
	Format     string
	Order      []string
	Shuffled   bool
	Layout     string
	Decoration string
	Retrieval  bool
}

func Resume(bank []Problem, saved []SavedItem) ([]Item, error) {
	if len(saved) == 0 || len(saved) > len(bank) {
		return nil, fmt.Errorf("invalid round size")
	}
	available := make(map[string]Problem, len(bank))
	for _, p := range bank {
		available[p.ID] = p
	}
	result := make([]Item, 0, len(saved))
	for _, s := range saved {
		p, ok := available[s.ID]
		if !ok || p.Version != s.Version {
			return nil, fmt.Errorf("stale problem %q", s.ID)
		}
		delete(available, s.ID)
		if s.VariantID != "" {
			i := slices.IndexFunc(p.Variants, func(v Variant) bool { return v.ID == s.VariantID && v.Kind == s.Format })
			if i < 0 {
				return nil, fmt.Errorf("unknown variant %q", s.VariantID)
			}
			var err error
			p, err = p.WithVariant(p.Variants[i])
			if err != nil {
				return nil, err
			}
		} else if s.Format != "standard" && s.Format != "related" {
			return nil, fmt.Errorf("invalid format")
		}
		p.Variants = nil
		if !slices.Contains([]string{"vertical", "grid", "horizontal"}, s.Layout) ||
			!slices.Contains([]string{"plain", "indigo", "sand", "slate"}, s.Decoration) {
			return nil, fmt.Errorf("invalid presentation")
		}
		// A saved two-way question can gain distractors without changing
		// its key. Never accept missing answers or arbitrary partial orders.
		if p.Type == "single" && len(s.Order) == 2 && len(p.Choices) > 2 && len(p.Answers) == 1 && slices.Contains(s.Order, p.Answers[0]) {
			order := slices.Clone(s.Order)
			for _, c := range p.Choices[2:] {
				if !strings.HasPrefix(c.ID, "extra_") {
					break
				}
				order = append(order, c.ID)
			}
			s.Order = order
		}
		if len(s.Order) != len(p.Choices) || s.Shuffled && !p.canShuffle() {
			return nil, fmt.Errorf("invalid choice order")
		}
		choices := map[string]Choice{}
		for _, c := range p.Choices {
			choices[c.ID] = c
		}
		p.Choices = slices.Clone(p.Choices)
		for i, id := range s.Order {
			c, ok := choices[id]
			if !ok || !s.Shuffled && p.Choices[i].ID != id {
				return nil, fmt.Errorf("invalid choice %q", id)
			}
			p.Choices[i] = c
			delete(choices, id)
		}
		if s.Flipped && !p.Bidirectional {
			return nil, fmt.Errorf("invalid direction")
		}
		result = append(result, Item{Problem: p, Flipped: s.Flipped, Format: s.Format, VariantID: s.VariantID, Shuffled: s.Shuffled, Layout: s.Layout, Decoration: s.Decoration, Retrieval: s.Retrieval})
	}
	return result, nil
}
