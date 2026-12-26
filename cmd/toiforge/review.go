package main

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/ritz-p/toiforge/internal/content"
	"github.com/ritz-p/toiforge/internal/quiz"
)

// Review hints are not verdicts. Never execute the example to infer its meaning.
type hint struct {
	Number     int      `json:"number"`
	Variant    string   `json:"variant"`
	Rule       string   `json:"rule"`
	Reason     string   `json:"reason"`
	Choices    []string `json:"choices,omitempty"`
	Compared   string   `json:"compared,omitempty"`
	Similarity float64  `json:"similarity,omitempty"`
}

func surface(s string) string {
	s = strings.TrimSpace(s)
	for _, mark := range []string{"**", "\u0060"} {
		if len(s) >= 2*len(mark) && strings.HasPrefix(s, mark) && strings.HasSuffix(s, mark) {
			s = s[len(mark) : len(s)-len(mark)]
		}
	}
	return strings.Join(strings.Fields(s), " ")
}

func fingerprint(q quiz.Problem) string {
	parts := []string{}
	for _, c := range q.Choices {
		data, _ := json.Marshal([]any{c.Text, c.From, c.Formal, c.Line, c.Stage, c.Next})
		parts = append(parts, string(data))
	}
	if q.Type != "ordering" && q.Type != "spot_error" && q.Type != "line_select" && q.Type != "hotspot" && q.Type != "staged" {
		slices.Sort(parts)
	}
	b, _ := json.Marshal([]any{q.Type, q.Question, q.Situation, q.Source, q.Panels, q.Items, q.Stages, q.Diagram, q.Environment, q.FullCode, q.Pick, q.Bidirectional, parts})
	return string(b)
}
func grams(s string) map[string]bool {
	r := []rune(s)
	g := map[string]bool{}
	for i := 2; i < len(r); i++ {
		g[string(r[i-2:i+1])] = true
	}
	return g
}
func overlap(a, b map[string]bool) float64 {
	n := 0
	for k := range a {
		if b[k] {
			n++
		}
	}
	return float64(2*n) / float64(max(1, len(a)+len(b)))
}

var outcome = regexp.MustCompile("結果は *[`「]([^`」]+)[`」]")

var absolutes = regexp.MustCompile("絶対|必ず|常に|一切|例外なく|決して|無条件|すべての|だけで十分")

func choiceBias(q quiz.Problem, label string) []hint {
	if len(q.Answers) != 1 || len(q.Choices) < 3 {
		return nil
	}
	switch q.Type {
	case "single", "design_choice", "repair", "next_step", "log_diagnosis", "diff", "what_if", "insufficient_info", "minimal_fix", "log_correlation":
	default:
		return nil
	}
	var right, short, long, absolute int
	var emphatic bool
	short = int(^uint(0) >> 1)
	for _, c := range q.Choices {
		s := surface(c.Text)
		n := utf8.RuneCountInString(s)
		if c.ID == q.Answers[0] {
			right = n
			emphatic = absolutes.MatchString(s)
			continue
		}
		short = min(short, n)
		long = max(long, n)
		if absolutes.MatchString(s) {
			absolute++
		}
	}
	if right == 0 || long == 0 {
		return nil
	}
	var out []hint
	put := func(rule, why string) {
		out = append(out, hint{Number: q.Number, Variant: label, Rule: rule, Reason: why, Choices: q.Answers})
	}
	if right >= long*2 && right-long >= 10 || short >= right*2 && short-right >= 10 {
		put("choice_length", "正答だけが他候補の倍以上または半分以下の長さです")
	}
	if emphatic && absolute == 0 || !emphatic && absolute == len(q.Choices)-1 {
		put("choice_wording", "正答と全誤答で断定表現の使い方が偏っています")
	}
	return out
}

func reviewHints(base quiz.Problem) []hint {
	var hints []hint
	var keys, labels []string
	var sets []map[string]bool
	inspect := func(q quiz.Problem, label string) {
		content.PresentationWarnings(q, func(rule, reason string) {
			hints = append(hints, hint{Number: q.Number, Variant: label, Rule: rule, Reason: reason})
		})
		hints = append(hints, choiceBias(q, label)...)
		hints = append(hints, inspectDetails(q, label)...)
		key := fingerprint(q)
		g := grams(key)
		for i, previous := range keys {
			d := overlap(g, sets[i])
			if key == previous {
				hints = append(hints, hint{Number: q.Number, Variant: label, Compared: labels[i], Similarity: 1, Rule: "duplicate", Reason: "設問・資料と選択肢が同一です"})
			} else if d >= 0.90 {
				hints = append(hints, hint{Number: q.Number, Variant: label, Compared: labels[i], Similarity: d, Rule: "similar", Reason: "設問・資料・選択肢の表現が近いため、学ぶ内容の違いを確認してください"})
			}
		}
		keys = append(keys, key)
		sets = append(sets, g)
		labels = append(labels, label)
		if len(q.Answers) != 1 {
			return
		}
		prompt := surface(q.Question + " " + q.Situation)
		var echoed []string
		display := func(c quiz.Choice) string { return surface(c.Text) }
		if q.Type == "line_select" {
			lines := strings.Split(q.Source, "\n")
			display = func(c quiz.Choice) string {
				if c.Line < 1 || c.Line > len(lines) {
					return c.ID
				}
				return surface(lines[c.Line-1])
			}
		}
		for _, c := range q.Choices {
			t := display(c)
			if utf8.RuneCountInString(t) >= 4 && strings.Contains(prompt, t) {
				echoed = append(echoed, c.ID)
			}
			if c.ID != q.Answers[0] {
				continue
			}
			if utf8.RuneCountInString(t) >= 4 && strings.Contains(surface(base.Title), t) {
				hints = append(hints, hint{Number: base.Number, Variant: label, Rule: "title_key", Choices: []string{c.ID}, Reason: "問題タイトルに正答の表記が含まれます。出題前の手がかりにならないか確認してください"})
			}
			for _, other := range q.Choices {
				if other.ID == c.ID {
					continue
				}
				same := display(other) == t
				outcomeA, outcomeB := outcome.FindStringSubmatch(c.Explanation), outcome.FindStringSubmatch(other.Explanation)
				sameResult := q.Type != "spot_error" && q.Type != "hotspot" && len(outcomeA) > 1 && len(outcomeB) > 1 && outcomeA[1] == outcomeB[1]
				if same || sameResult {
					why := "正答と別候補で解説の結果が一致しています"
					if same {
						why = "正答と別候補の表記が空白・装飾を除いて一致しています"
					}
					hints = append(hints, hint{Number: q.Number, Variant: label, Rule: "ambiguous", Reason: why, Choices: []string{c.ID, other.ID}})
				}
			}
		}
		if len(echoed) == 1 && echoed[0] == q.Answers[0] {
			hints = append(hints, hint{Number: q.Number, Variant: label, Rule: "answer_hint", Reason: "正答だけが設問・状況にそのまま含まれています", Choices: echoed})
		}
	}
	inspect(base, "")
	for _, v := range base.Variants {
		if q, err := base.WithVariant(v); err == nil {
			inspect(q, v.ID)
		}
	}
	return hints
}
