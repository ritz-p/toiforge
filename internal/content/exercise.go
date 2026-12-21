package content

import (
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/ritz-p/toiforge/internal/quiz"
)

// Only complete ordered paths can be additional keys. Never accept a
// permutation just because it uses the same choices.
func validExercise(p quiz.Problem) bool {
	mode := quiz.Interaction(p.Type)
	seen := [][]string{p.Answers}
	for _, path := range p.Alternatives {
		if !validList(path) || len(path) < 2 {
			return false
		}
		for _, other := range seen {
			if slices.Equal(path, other) {
				return false
			}
		}
		seen = append(seen, path)
		switch mode {
		case "ordering":
			if len(path) != len(p.Answers) {
				return false
			}
			for _, id := range path {
				if !slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return c.ID == id }) {
					return false
				}
			}
		case "staged":
			alt := p
			alt.Answers = path
			if !validStages(alt) {
				return false
			}
		default:
			return false
		}
	}
	switch p.Type {
	case "config_set":
		return len(p.Panels) >= 2 && len(p.Answers) < len(p.Choices)
	case "delete_lines", "edit_scope", "solutions":
		return len(p.Answers) < len(p.Choices)
	case "impact", "multi_hotspot":
		return len(p.Answers) < len(p.Choices) && (p.ShuffleChoices == nil || !*p.ShuffleChoices)
	case "files":
		return len(p.Panels) >= 2
	case "config_log":
		return len(p.Panels) == 2
	case "reason_pair", "change_reason":
		if len(p.Items) != 2 || len(p.Answers) != 2 || !strings.HasPrefix(p.Answers[0], "edit_") || !strings.HasPrefix(p.Answers[1], "why_") {
			return false
		}
		edits, reasons := 0, 0
		for _, c := range p.Choices {
			if strings.HasPrefix(c.ID, "edit_") {
				edits++
			} else if strings.HasPrefix(c.ID, "why_") {
				reasons++
			} else {
				return false
			}
		}
		return edits >= 2 && reasons >= 2
	case "branch_case":
		targets := map[int]bool{}
		for _, c := range p.Choices {
			if c.Stage == 1 && c.Next > 0 {
				targets[c.Next] = true
			}
		}
		return len(targets) > 1
	case "terminal_session", "incident":
		if len(p.Stages) < 3 || len(p.Answers) < 3 {
			return false
		}
		for _, stage := range p.Stages[1:] {
			data, prompt, ok := strings.Cut(stage, "\n")
			if !ok || strings.TrimSpace(data) == "" || strings.TrimSpace(prompt) == "" {
				return false
			}
		}
	case "chart":
		if len(p.Panels) != 1 {
			return false
		}
		labels := map[string]bool{}
		lines := strings.Split(strings.TrimSpace(p.Panels[0].Body), "\n")
		if len(lines) < 2 || len(lines) > 60 {
			return false
		}
		for _, line := range lines {
			label, value, ok := strings.Cut(line, " | ")
			x, err := strconv.ParseFloat(value, 64)
			if !ok || !plainLine(label) || labels[label] || err != nil || math.IsNaN(x) || math.IsInf(x, 0) || math.Abs(x) > 1e12 || strings.ContainsAny(value, "xX_") {
				return false
			}
			labels[label] = true
		}
	}
	return true
}
