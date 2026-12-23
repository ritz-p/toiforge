package main

import (
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Restrict renaming to identifiers introduced by declarations. Replacing all
// words also hides meaningful changes in commands, SQL verbs and URLs.
var declaration = regexp.MustCompile(`(?:\b(?:let(?: mut)?|const|var)\s+|\b)([A-Za-z_][A-Za-z_0-9]*)\s*(?::=|=[^=>])`)
var identifier = regexp.MustCompile(`\b[A-Za-z_][A-Za-z_0-9]*\b`)
var practiceNumber = regexp.MustCompile(`\b[0-9]+(?:\.[0-9]+)?\b`)

func exerciseShape(q quiz.Problem) string {
	s := caseKey(q)
	vars := map[string]string{}
	for _, match := range declaration.FindAllStringSubmatch(s, -1) {
		if _, ok := vars[match[1]]; !ok {
			vars[match[1]] = fmt.Sprintf("§%c", 'a'+len(vars))
		}
	}
	s = identifier.ReplaceAllStringFunc(s, func(name string) string {
		if v, ok := vars[name]; ok {
			return v
		}
		return name
	})
	return practiceNumber.ReplaceAllString(s, "#")
}
func practiceHints(bank []quiz.Problem) []hint {
	type sample struct{ key, ref string }
	seen := map[string]sample{}
	out := []hint{}
	add := func(q quiz.Problem, label string) {
		ref := fmt.Sprintf("#%d", q.Number)
		if label != "" {
			ref += "/" + label
		}
		concept := q.ConceptID
		if concept == "" {
			concept = q.ID
		}
		key := caseKey(q)
		shape := concept + "\n" + q.Type + "\n" + exerciseShape(q)
		if other, ok := seen[shape]; ok && key != other.key {
			out = append(out, hint{Number: q.Number, Variant: label, Compared: other.ref, Rule: "literal_variant", Reason: "変数名または数値以外の設問と資料が同じです。用途・判断基準の違いを確認してください"})
		} else if !ok {
			seen[shape] = sample{key, ref}
		}
		if len(q.Answers) != 1 || len(q.Choices) < 3 || quiz.Interaction(q.Type) != "single" {
			return
		}
		length, maxOther := 0, 0
		for _, c := range q.Choices {
			n := utf8.RuneCountInString(surface(c.Text))
			if c.ID == q.Answers[0] {
				length = n
			} else {
				maxOther = max(maxOther, n)
			}
		}
		if length >= maxOther+8 && length*2 >= maxOther*3 && !(length >= maxOther*2 && length-maxOther >= 10) {
			out = append(out, hint{Number: q.Number, Variant: label, Rule: "answer_length", Choices: q.Answers, Reason: "正答だけが他の全選択肢より1.5倍以上長くなっています"})
		}
		prompt := meaning(q.Question + " " + q.Situation)
		matches := []string{}
		for _, c := range q.Choices {
			t := meaning(c.Text)
			if utf8.RuneCountInString(t) >= 4 && strings.Contains(prompt, t) {
				matches = append(matches, c.ID)
			}
		}
		if len(matches) == 1 && matches[0] == q.Answers[0] {
			for _, c := range q.Choices {
				if c.ID == matches[0] && !strings.Contains(surface(q.Question+" "+q.Situation), surface(c.Text)) {
					out = append(out, hint{Number: q.Number, Variant: label, Rule: "answer_paraphrase", Choices: matches, Reason: "正答だけが言い換えた形で設問に現れています"})
				}
			}
		}
	}
	for _, q := range bank {
		add(q, "")
		for _, v := range q.Variants {
			if t, err := q.WithVariant(v); err == nil {
				add(t, v.ID)
			}
		}
	}
	return out
}
