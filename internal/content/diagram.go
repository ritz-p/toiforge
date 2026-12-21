package content

import (
	"slices"
	"strings"

	"github.com/ritz-p/toiforge/internal/quiz"
)

func validDiagram(p quiz.Problem) bool {
	d := p.Diagram
	if d == nil {
		return p.Type != "impact" && p.Type != "fill" && p.Type != "hotspot" && p.Type != "multi_hotspot" && !slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.From != "" })
	}
	if p.Type == "impact" || p.Type == "fill" || p.Type == "spot_error" || p.Type == "hotspot" || p.Type == "multi_hotspot" {
		if slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.From != "" }) || len(d.Rows) == 0 {
			return false
		}
		blanks := 0
		for _, row := range d.Rows {
			if !plainLine(row) {
				return false
			}
			blanks += strings.Count(row, "□")
		}
		if p.Type == "impact" || p.Type == "spot_error" || p.Type == "hotspot" || p.Type == "multi_hotspot" {
			return blanks == len(p.Choices) && validTemplate(*d)
		}
		return blanks == len(p.Answers) && validTemplate(*d)
	}
	if d.Title != "" || len(d.Rows) > 0 || d.Kind != "sequence" || p.Type != "ordering" || !actorsOK(d.Actors) {
		return false
	}
	for _, c := range p.Choices {
		if !slices.Contains(d.Actors, c.From) || strings.Contains(c.Text, " | ") {
			return false
		}
	}
	return true
}

func plainLine(s string) bool {
	return strings.TrimSpace(s) == s && s != "" && !strings.ContainsAny(s, "\r\n\u2028\u2029")
}

func actorsOK(a []string) bool {
	return len(a) == 2 && validList(a) && !slices.ContainsFunc(a, func(s string) bool {
		return !plainLine(s) || strings.ContainsAny(s, ":□") || strings.Contains(s, " -> ")
	})
}

func validTemplate(d quiz.Diagram) bool {
	if d.Kind != "sequence" {
		return validFields(d)
	}
	if d.Title != "" || !actorsOK(d.Actors) {
		return false
	}
	for _, s := range d.Rows {
		edge, label, ok := strings.Cut(s, ": ")
		a, b := d.Actors[0], d.Actors[1]
		if !ok || !(edge == a+" -> "+b || edge == b+" -> "+a) || !plainLine(label) || strings.Contains(label, " | ") || (strings.Contains(label, "□") && label != "□") {
			return false
		}
	}
	return true
}
