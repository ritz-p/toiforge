package content

import (
	"slices"
	"strings"

	"github.com/ritz-p/toiforge/internal/quiz"
)

func validDiagram(p quiz.Problem) bool {
	d := p.Diagram
	if d == nil {
		return !slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.From != "" })
	}
	if d.Kind != "sequence" || p.Type != "ordering" || len(d.Actors) != 2 || !validList(d.Actors) {
		return false
	}
	for _, c := range p.Choices {
		if !slices.Contains(d.Actors, c.From) || strings.Contains(c.Text, " | ") {
			return false
		}
	}
	return true
}
