package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"strings"
)

// Report on authored problems, never counting variants as independent peers.
type qualityReport struct {
	Related              reachability     `json:"related"`
	Links                []linkResult     `json:"links,omitzero"`
	Overall              setReport        `json:"overall"`
	ReviewHints          []hint           `json:"review_hints"`
	WithoutPeers         map[string]int   `json:"without_peers"`
	ItemsWithoutPractice map[string][]int `json:"items_without_practice"`
	Sets                 []setReport      `json:"sets"`
	Questions            int              `json:"questions"`
	Missing              []int            `json:"missing_concept"`
	ConceptCount         int              `json:"concept_count"`
	WithPeers            int              `json:"concepts_with_peers"`
	Coverage             float64          `json:"coverage_percent"`
	Concepts             map[string][]int `json:"concepts"`
	Duplicates           [][]int          `json:"duplicates"`
}

type setReport struct {
	SingleSizes          map[int]int               `json:"single_sizes"`
	Bias                 []string                  `json:"bias"`
	Presentations        int                       `json:"presentations"`
	PatternTypes         map[string]int            `json:"pattern_types"`
	ConceptFrequency     map[string]int            `json:"concept_frequency"`
	PatternDifficulty    map[string]int            `json:"pattern_difficulty"`
	TypeLevels           map[string]map[string]int `json:"type_levels"`
	Title                string                    `json:"title"`
	Questions            int                       `json:"questions"`
	Types                map[string]int            `json:"types"`
	Difficulty           map[string]int            `json:"difficulty"`
	TopTypePercent       float64                   `json:"top_type_percent"`
	TopDifficultyPercent float64                   `json:"top_difficulty_percent"`
}

func distribution(title string, problems []quiz.Problem) setReport {
	s := setReport{Title: title, Questions: len(problems), Types: map[string]int{}, Difficulty: map[string]int{"beginner": 0, "intermediate": 0, "advanced": 0}}
	s.PatternTypes = map[string]int{}
	s.SingleSizes = map[int]int{}
	measure := func(p quiz.Problem) {
		if quiz.Interaction(p.Type) == "single" {
			s.SingleSizes[len(p.Choices)]++
		}
	}
	s.ConceptFrequency = map[string]int{}
	s.PatternDifficulty = map[string]int{}
	s.TypeLevels = map[string]map[string]int{}
	for _, q := range problems {
		if q.ConceptID != "" {
			s.ConceptFrequency[q.ConceptID]++
		}
		count := func(kind, level string) {
			if level == "" {
				level = q.Difficulty
			}
			s.Presentations++
			s.PatternTypes[kind]++
			s.PatternDifficulty[level]++
			if s.TypeLevels[kind] == nil {
				s.TypeLevels[kind] = map[string]int{}
			}
			s.TypeLevels[kind][level]++
		}
		count(q.Type, q.Difficulty)
		measure(q)
		for _, v := range q.Variants {
			if t, err := q.WithVariant(v); err == nil {
				measure(t)
			}
			if v.Task != nil {
				count(v.Task.Type, v.Task.Difficulty)
			} else {
				count(q.Type, q.Difficulty)
			}
		}
		s.Types[q.Type]++
		s.Difficulty[q.Difficulty]++
		s.TopTypePercent = max(s.TopTypePercent, 100*float64(s.Types[q.Type])/float64(s.Questions))
		s.TopDifficultyPercent = max(s.TopDifficultyPercent, 100*float64(s.Difficulty[q.Difficulty])/float64(s.Questions))
	}
	s.Bias = []string{}
	if s.Presentations > 0 {
		for _, count := range s.PatternTypes {
			if count*5 >= s.Presentations*3 {
				s.Bias = append(s.Bias, "dominant_type")
			}
		}
		if len(s.PatternDifficulty) == 1 {
			s.Bias = append(s.Bias, "single_level")
		}
	}
	return s
}

func audit(bank []quiz.Problem, sets ...problemSet) qualityReport {
	r := qualityReport{Questions: len(bank), Missing: []int{}, Concepts: map[string][]int{}, Duplicates: [][]int{}}
	r.Overall = distribution("全体", bank)
	var similar []hint
	r.Related, similar = inspectPeers(bank)
	r.ReviewHints = append(semanticHints(bank), itemTopics(bank)...)
	r.ReviewHints = append(r.ReviewHints, similar...)
	r.ReviewHints = append(r.ReviewHints, practiceHints(bank)...)
	r.ReviewHints = append(r.ReviewHints, transferHints(bank)...)
	if r.ReviewHints == nil {
		r.ReviewHints = []hint{}
	}
	r.Sets = []setReport{}
	for _, set := range sets {
		// validateSets already checks the same filters against this bank.
		problems, _ := quiz.Match(bank, set.filter())
		r.Sets = append(r.Sets, distribution(set.Title, problems))
	}
	r.WithoutPeers = map[string]int{}
	r.ItemsWithoutPractice = map[string][]int{}
	practice := map[string]bool{}
	for _, q := range bank {
		if q.Type != "matching" && q.ConceptID != "" {
			practice[q.ConceptID] = true
		}
	}
	prompts := map[string][]int{}
	for _, p := range bank {
		r.ReviewHints = append(r.ReviewHints, reviewHints(p)...)
		if p.ConceptID == "" {
			r.Missing = append(r.Missing, p.Number)
		} else {
			r.Concepts[p.ConceptID] = append(r.Concepts[p.ConceptID], p.Number)
		}
		seen := map[string]bool{}
		for _, c := range p.Choices {
			id := c.ConceptID
			if id != "" && !practice[id] && !seen[id] {
				r.ItemsWithoutPractice[id] = append(r.ItemsWithoutPractice[id], p.Number)
				seen[id] = true
			}
		}
		// Preserve whitespace inside code, including significant indentation.
		key := strings.TrimSpace(p.Question)
		prompts[key] = append(prompts[key], p.Number)
	}
	slices.Sort(r.Missing)
	r.ConceptCount = len(r.Concepts)
	for _, numbers := range r.ItemsWithoutPractice {
		slices.Sort(numbers)
	}
	for id, numbers := range r.Concepts {
		if len(numbers) == 1 {
			r.WithoutPeers[id] = numbers[0]
		}
		slices.Sort(numbers)
		if len(numbers) > 1 {
			r.WithPeers++
		}
	}
	if r.ConceptCount > 0 {
		r.Coverage = 100 * float64(r.WithPeers) / float64(r.ConceptCount)
	}
	for _, numbers := range prompts {
		if len(numbers) > 1 {
			slices.Sort(numbers)
			r.Duplicates = append(r.Duplicates, numbers)
		}
	}
	slices.SortFunc(r.Duplicates, func(a, b []int) int { return a[0] - b[0] })
	return r
}
