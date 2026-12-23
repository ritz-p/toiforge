package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"regexp"
	"strconv"
	"strings"
)

var slotPattern = regexp.MustCompile(`\{\{([0-9]+)\}\}`)

func validLab(p quiz.Problem) bool {
	switch p.Type {
	case "log_gap", "config_fill", "placement", "shared_fill":
		if len(p.Panels) == 0 {
			return false
		}
		slots := slotPattern.FindAllStringSubmatch(p.Panels[0].Body, -1)
		seen := map[int]bool{}
		for _, s := range slots {
			n, err := strconv.Atoi(s[1])
			if err != nil || n < 1 || n > len(p.Items) || strconv.Itoa(n) != s[1] {
				return false
			}
			seen[n] = true
		}
		rest := slotPattern.ReplaceAllString(p.Panels[0].Body, "")
		return len(seen) == len(p.Items) && !strings.Contains(rest, "{{") && !strings.Contains(rest, "}}")
	case "triage":
		if len(p.Items) < 4 || len(p.Items)%2 != 0 || len(p.Items) != len(p.Answers) {
			return false
		}
		counts := map[string]int{}
		for _, c := range p.Choices {
			kind, _, ok := strings.Cut(c.ID, "_")
			if !ok || (kind != "cause" && kind != "fix") {
				return false
			}
			counts[kind]++
		}
		if counts["cause"] < 2 || counts["fix"] < 2 {
			return false
		}
		for i := 0; i < len(p.Items); i += 2 {
			symptom, field, ok := strings.Cut(p.Items[i], " / ")
			if !ok || strings.TrimSpace(symptom) == "" || field != "原因" || p.Items[i+1] != symptom+" / 対処" || !strings.HasPrefix(p.Answers[i], "cause_") || !strings.HasPrefix(p.Answers[i+1], "fix_") {
				return false
			}
		}
	}
	return true
}
