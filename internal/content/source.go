package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"slices"
	"strings"
)

func validSource(p quiz.Problem) bool {
	if strings.ContainsRune(p.Source, '\r') {
		return false
	}
	hasLine := slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.Line != 0 })
	if p.Type != "log_diagnosis" && len(p.Evidence) > 0 {
		return false
	}
	if p.Type != "line_select" && p.Type != "log_diagnosis" {
		return p.Source == "" && !hasLine
	}
	lines := strings.Split(strings.TrimSuffix(p.Source, "\n"), "\n")
	indexes := p.Evidence
	if p.Type == "line_select" {
		indexes = make([]int, len(p.Choices))
		for i, c := range p.Choices {
			indexes[i] = c.Line
		}
	} else if hasLine || len(indexes) == 0 {
		return false
	}
	previous := 0
	for _, line := range indexes {
		if line <= previous || line > len(lines) || strings.TrimSpace(lines[line-1]) == "" {
			return false
		}
		previous = line
	}
	return true
}
