package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"strings"
)

// Stage numbers start at one. Zero means the path is complete.
// Forward edges allow branching and joining without cycles.
func validStages(p quiz.Problem) bool {
	n := len(p.Stages)
	if quiz.Interaction(p.Type) != "staged" {
		for _, c := range p.Choices {
			if c.Stage != 0 || c.Next != 0 {
				return false
			}
		}
		return n == 0
	}
	if n < 2 || len(p.Answers) < 2 {
		return false
	}
	incoming := make([]bool, n+1)
	incoming[1] = true
	counts := make([]int, n+1)
	byID := make(map[string]quiz.Choice)
	for _, c := range p.Choices {
		if c.Stage < 1 || c.Stage > n || (c.Next != 0 && (c.Next <= c.Stage || c.Next > n)) {
			return false
		}
		if p.Type == "case_series" {
			expected := c.Stage + 1
			if c.Stage == n {
				expected = 0
			}
			if c.Next != expected {
				return false
			}
		}
		counts[c.Stage]++
		incoming[c.Next] = true
		byID[c.ID] = c
	}
	for i, s := range p.Stages {
		if strings.TrimSpace(s) == "" || !incoming[i+1] || counts[i+1] < 2 {
			return false
		}
	}
	stage := 1
	for _, id := range p.Answers {
		c, ok := byID[id]
		if !ok || c.Stage != stage {
			return false
		}
		stage = c.Next
	}
	return stage == 0
}
