package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"strings"
)

// Report on authored problems, never counting variants as independent peers.
type qualityReport struct {
	Questions    int              `json:"questions"`
	Missing      []int            `json:"missing_concept"`
	ConceptCount int              `json:"concept_count"`
	WithPeers    int              `json:"concepts_with_peers"`
	Coverage     float64          `json:"coverage_percent"`
	Concepts     map[string][]int `json:"concepts"`
	Duplicates   [][]int          `json:"duplicates"`
}

func audit(bank []quiz.Problem) qualityReport {
	r := qualityReport{Questions: len(bank), Missing: []int{}, Concepts: map[string][]int{}, Duplicates: [][]int{}}
	prompts := map[string][]int{}
	for _, p := range bank {
		if p.ConceptID == "" {
			r.Missing = append(r.Missing, p.Number)
		} else {
			r.Concepts[p.ConceptID] = append(r.Concepts[p.ConceptID], p.Number)
		}
		// Preserve whitespace inside code, including significant indentation.
		key := strings.TrimSpace(p.Question)
		prompts[key] = append(prompts[key], p.Number)
	}
	slices.Sort(r.Missing)
	r.ConceptCount = len(r.Concepts)
	for _, numbers := range r.Concepts {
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
