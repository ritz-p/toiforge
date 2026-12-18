package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"strings"
)

func validSource(p quiz.Problem) bool {
	if p.Type != "line_select" {
		return p.Source == "" && !slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.Line != 0 })
	}
	if strings.ContainsRune(p.Source, '\r') {
		return false
	}
	lines := strings.Split(strings.TrimSuffix(p.Source, "\n"), "\n")
	previous := 0
	for _, c := range p.Choices {
		if c.Line <= previous || c.Line > len(lines) || strings.TrimSpace(lines[c.Line-1]) == "" {
			return false
		}
		previous = c.Line
	}
	return true
}
