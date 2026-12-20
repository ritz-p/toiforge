package main

import (
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"strings"
	"unicode/utf8"
)

// Only compare like-for-like observations. Reviewers decide whether differences
// are intentional, e.g. examples contrasting versions.
func transferHints(bank []quiz.Problem) []hint {
	type sample struct{ ref, answer string }
	seen := make(map[string]sample)
	var out []hint
	check := func(p quiz.Problem, label string) {
		if len(p.Answers) != 1 || quiz.Interaction(p.Type) != "single" {
			return
		}
		ref := fmt.Sprintf("#%d/%s", p.Number, label)
		var figures strings.Builder
		if p.Diagram != nil {
			figures.WriteString(strings.Join(p.Diagram.Rows, " "))
		}
		parts := strings.Split(p.Question, "~~~")
		for i := 1; i < len(parts); i += 2 {
			lang, body, ok := strings.Cut(parts[i], "\n")
			if ok && strings.TrimSpace(lang) != "" && strings.TrimSpace(lang) != "terminal" {
				figures.WriteString(" " + body)
			}
		}
		visual := surface(figures.String())
		correct := ""
		hits := []string{}
		for _, c := range p.Choices {
			val := surface(c.Text)
			if c.ID == p.Answers[0] {
				correct = val
			}
			if utf8.RuneCountInString(val) >= 4 && strings.Contains(visual, val) {
				hits = append(hits, c.ID)
			}
		}
		if len(hits) == 1 && hits[0] == p.Answers[0] {
			out = append(out, hint{Number: p.Number, Variant: label, Rule: "visual_key", Choices: hits, Reason: "図の中に正答だけが書かれています。答えが先に見えないか確認してください"})
		}
		if p.ConceptID == "" || correct == "" {
			return
		}
		key := p.ConceptID + "\n" + caseKey(p)
		if prior, ok := seen[key]; ok && prior.answer != correct {
			out = append(out, hint{Number: p.Number, Variant: label, Compared: prior.ref, Rule: "concept_result", Reason: "同じ条件で結論が異なります。選択肢と解説を照合してください"})
		} else {
			seen[key] = sample{ref, correct}
		}
	}
	for _, p := range bank {
		check(p, "")
		for _, v := range p.Variants {
			if t, e := p.WithVariant(v); e == nil {
				check(t, v.ID)
			}
		}
	}
	return out
}
