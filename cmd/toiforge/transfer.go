package main

import (
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/text"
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
		for _, prompt := range []string{p.Question, p.Situation} {
			if !strings.Contains(prompt, "~~~") && !strings.Contains(prompt, "```") {
				continue
			}
			data := []byte(prompt)
			root := goldmark.New().Parser().Parse(text.NewReader(data))
			_ = ast.Walk(root, func(node ast.Node, enter bool) (ast.WalkStatus, error) {
				if code, ok := node.(*ast.FencedCodeBlock); ok && enter {
					switch string(code.Language(data)) {
					case "table", "tree", "flow", "graph", "array", "state", "sequence", "messages", "memory", "topology", "timespan", "setmap", "queryplan", "rangeplot", "beforeafter", "codesteps":
						figures.WriteString(" ")
						figures.Write(code.Lines().Value(data))
					}
				}
				return ast.WalkContinue, nil
			})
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
