package quiz

import (
	"fmt"
	"slices"
)

// A stage describes the wait after a success and the subsequent review.
// An incorrect response resets the streak and uses RetryDays.
type Schedule struct {
	RetryDays int     `toml:"retry_days" json:"retry_days"`
	Stages    []Stage `toml:"stages" json:"stages"`
}
type Stage struct {
	Days      int    `toml:"days" json:"days"`
	Format    string `toml:"format" json:"format"`
	Choices   bool   `toml:"choices" json:"choices"`
	Design    bool   `toml:"design" json:"design"`
	Related   bool   `toml:"related" json:"related"`
	Retrieval bool   `toml:"retrieval" json:"retrieval"`
}

func DefaultSchedule() Schedule {
	return Schedule{RetryDays: 1, Stages: []Stage{
		{Days: 3, Choices: true},
		{Days: 7, Choices: true, Design: true},
		{Days: 14, Choices: true, Format: "paraphrase", Related: true},
		{Days: 30, Choices: true, Format: "application", Retrieval: true},
	}}
}
func (s Schedule) Validate() error {
	if s.RetryDays < 1 || s.RetryDays > 36500 || len(s.Stages) == 0 {
		return fmt.Errorf("learning.review: specify retry_days (1..36500) and at least one stage")
	}
	for i, stage := range s.Stages {
		if stage.Days < 1 || stage.Days > 36500 || !slices.Contains([]string{"", "standard", "distractors", "paraphrase", "application", "reverse"}, stage.Format) {
			return fmt.Errorf("learning.review.stages[%d]: invalid days or format", i)
		}
	}
	return nil
}

func (s Schedule) next(streak int) Stage {
	if streak <= 0 {
		return Stage{Days: s.RetryDays}
	}
	return s.Stages[min(streak, len(s.Stages))-1]
}

func (s Session) due(p Problem) Stage {
	rec := Current(s.Records, p)
	if rec.Attempts == 0 || rec.Due > s.Now {
		return Stage{}
	}
	return s.Settings.Review.next(rec.Streak)
}

type plan struct {
	settings Settings
	mode     string
	priority int
}

func (s Session) plans(bank, pool []Problem) map[string]plan {
	targets := map[string]bool{}
	if s.Mode == "adaptive" && s.Settings.ConceptReview {
		for _, p := range pool {
			if p.ConceptID != "" && s.due(p).Related {
				targets[p.ConceptID] = true
			}
		}
	}
	plans := make(map[string]plan, len(pool))
	for _, p := range pool {
		rec := Current(s.Records, p)
		x := plan{settings: s.Settings, mode: s.Mode}
		if s.Mode == "adaptive" {
			stage := s.due(p)
			x.mode = stage.Format
			x.settings.ShuffleChoices = x.settings.ShuffleChoices && stage.Choices
			x.settings.ShuffleLayout = x.settings.ShuffleLayout && stage.Design
			x.settings.ShuffleDecoration = x.settings.ShuffleDecoration && stage.Design
			x.settings.Retrieval = x.settings.Retrieval && stage.Retrieval
			if rec.Attempts > 0 && rec.Due <= s.Now {
				x.priority = 1
			}
			if rec.Attempts == 0 && targets[p.ConceptID] {
				x.mode = "related"
				x.priority = 2
			}
		} else if x.mode == "related" {
			if rec.Attempts == 0 && s.Settings.ConceptReview && HasPeer(bank, p, s.Records) {
				x.priority = 1
			} else {
				x.mode = "standard"
			}
		} else if p.HasFormat(x.mode) {
			x.priority = 1
		}
		plans[p.ID] = x
	}
	return plans
}
