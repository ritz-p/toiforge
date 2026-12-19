package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"unicode/utf8"
)

type Settings struct {
	RotateVariants    bool           `toml:"rotate_variants" json:"rotate_variants"`
	Review            Schedule       `toml:"review" json:"review"`
	Adaptive          bool           `toml:"adaptive_review" json:"adaptive_review"`
	ShuffleQuestions  bool           `toml:"shuffle_questions" json:"shuffle_questions"`
	ShuffleChoices    bool           `toml:"shuffle_choices" json:"shuffle_choices"`
	ShuffleLayout     bool           `toml:"shuffle_layout" json:"shuffle_layout"`
	ShuffleDecoration bool           `toml:"shuffle_decoration" json:"shuffle_decoration"`
	Retrieval         bool           `toml:"retrieval_practice" json:"retrieval_practice"`
	ConceptReview     bool           `toml:"concept_review" json:"concept_review"`
	Layout            LayoutSettings `toml:"layout" json:"layout"`
}
type LayoutSettings struct {
	Enabled []string `toml:"enabled" json:"enabled"`
}

func Defaults() Settings {
	return Settings{Review: DefaultSchedule(), ShuffleQuestions: true, ShuffleChoices: true, ConceptReview: true,
		Layout: LayoutSettings{Enabled: []string{"vertical", "grid", "horizontal"}}}
}

func (s Settings) Validate() error {
	if err := s.Review.Validate(); err != nil {
		return err
	}
	if len(s.Layout.Enabled) == 0 {
		return fmt.Errorf("learning.layout.enabled must contain a template")
	}
	seen := map[string]bool{}
	for _, v := range s.Layout.Enabled {
		if seen[v] || !slices.Contains([]string{"vertical", "grid", "horizontal"}, v) {
			return fmt.Errorf("unknown or duplicate layout %q", v)
		}
		seen[v] = true
	}
	return nil
}

// Choose only from the displayed texts, independently of the answer key.
func (s Settings) presentation(choices []Choice, r *rand.Rand) (string, string) {
	layout, decoration := "vertical", "plain"
	if s.ShuffleDecoration {
		decoration = []string{"indigo", "sand", "slate"}[r.IntN(3)]
	}
	if !s.ShuffleLayout {
		return layout, decoration
	}
	longest := 0
	for _, c := range choices {
		text := strings.TrimSpace(c.Text)
		text = strings.TrimSuffix(strings.TrimPrefix(text, "<p>"), "</p>")
		if strings.ContainsAny(text, "<\n\r") {
			return layout, decoration
		}
		longest = max(longest, utf8.RuneCountInString(text))
	}
	var allowed []string
	for _, v := range s.Layout.Enabled {
		if v == "vertical" || v == "grid" && longest <= 18 || v == "horizontal" && longest <= 8 && len(choices) <= 4 {
			allowed = append(allowed, v)
		}
	}
	if len(allowed) > 0 {
		layout = allowed[r.IntN(len(allowed))]
	}
	return layout, decoration
}
