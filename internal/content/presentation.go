package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"regexp"
	"strconv"
	"strings"
)

var fenceRE = regexp.MustCompile("^ {0,3}(`{3,}|~{3,})(.*)$")
var inlineRE = regexp.MustCompile("\\x60+")
var seqRE = regexp.MustCompile("^([^:]+?) -> ([^:]+?): (.+)$")
var diagramCount = regexp.MustCompile("(?:図の|図中の|図には|空欄は|空欄が)([0-9]+)(?:か所|箇所|個|つ|行|本)")
var rowNumber = regexp.MustCompile("([0-9]+)行目")

func validVisual(lang, body string) bool {
	lines := strings.Split(strings.TrimSpace(body), "\n")
	if lang == "cidr" {
		return quiz.ParseCIDRDiagram(body) != nil
	}
	if lang == "sequence" {
		a, b := "", ""
		for _, line := range lines {
			m := seqRE.FindStringSubmatch(strings.TrimSpace(line))
			if m == nil || m[1] == m[2] {
				return false
			}
			if a == "" {
				a, b = m[1], m[2]
			}
			if !(m[1] == a && m[2] == b || m[1] == b && m[2] == a) {
				return false
			}
		}
		return true
	}
	switch lang {
	case "parts", "flow":
		if len(lines) < 2 {
			return false
		}
		for _, line := range lines[1:] {
			items := strings.Split(line, " | ")
			if len(items) != 3 {
				return false
			}
			for _, s := range items {
				if strings.TrimSpace(s) == "" {
					return false
				}
			}
			if lang == "flow" {
				sides := strings.Split(items[1], " -> ")
				if len(sides) != 2 || strings.TrimSpace(sides[0]) == "" || strings.TrimSpace(sides[1]) == "" {
					return false
				}
			}
		}
	case "table", "array", "tree", "state", "graph":
		if len(lines) < 2 {
			return false
		}
		return validFields(quiz.Diagram{Kind: lang, Title: lines[0], Rows: lines[1:]})
	}
	return true
}

// PresentationWarnings runs on the same Markdown used by each effective task.
func PresentationWarnings(q quiz.Problem, warn func(rule, reason string)) {
	scan := func(field, s string) {
		if s == "" {
			return
		}
		var fence, lang string
		var body []string
		inline := 0
		for i, line := range strings.Split(strings.ReplaceAll(s, "\r\n", "\n"), "\n") {
			line = strings.TrimLeft(line, ">")
			m := fenceRE.FindStringSubmatch(line)
			if fence != "" {
				if m != nil && strings.HasPrefix(m[1], fence) && strings.TrimSpace(m[2]) == "" {
					text := strings.Join(body, "\n")
					if strings.TrimSpace(text) == "" {
						warn("markdown", field+" のコードブロックが空です")
					}
					if !validVisual(lang, text) {
						warn("diagram", field+" の "+lang+" 図を描画できません")
					}
					fence = ""
					lang = ""
					body = nil
				} else {
					body = append(body, line)
				}
				continue
			}
			if m != nil {
				fence = m[1]
				info := strings.Fields(m[2])
				if len(info) > 0 {
					lang = info[0]
				}
				continue
			}
			if strings.TrimSpace(line) == "" {
				continue
			}
			for _, ticks := range inlineRE.FindAllStringIndex(line, -1) {
				if ticks[0] > 0 && line[ticks[0]-1] == '\\' && inline == 0 {
					continue
				}
				size := ticks[1] - ticks[0]
				if inline == 0 {
					inline = size
				} else if inline == size {
					inline = 0
				}
			}
			if strings.Contains(line, "](") && !strings.Contains(line[strings.LastIndex(line, "]("):], ")") {
				warn("markdown", field+" "+strconv.Itoa(i+1)+"行目のリンクを確認してください")
			}
		}
		if fence != "" {
			warn("markdown", field+" のコードブロックの閉じ忘れ")
		}
		if inline != 0 {
			warn("markdown", field+" のインラインコードの区切りを確認してください")
		}
	}
	scan("設問", q.Question)
	scan("状況", q.Situation)
	scan("解説", q.Explanation)
	for _, c := range q.Choices {
		scan("選択肢 "+c.ID, c.Text)
		scan("解説 "+c.ID, c.Explanation)
	}
	text := q.Question
	if strings.Contains(text, "図") && q.Diagram == nil && !strings.Contains(text+q.Situation, "□") && !strings.Contains(text+q.Situation, "```") && len(q.Panels) == 0 &&
		(strings.Contains(text, "次の図") || strings.Contains(text, "図中の") || strings.Contains(text, "下図")) {
		warn("diagram", "設問が参照する図を確認してください")
	}
	if d := q.Diagram; d != nil {
		if !validDiagram(q) {
			warn("diagram", "図の行・送信元と空欄数が設問に一致しません")
		}
		rows := strings.Join(d.Rows, "\n")
		for _, m := range diagramCount.FindAllStringSubmatch(text, -1) {
			if strings.HasSuffix(m[0], "行") && strings.Contains(text, m[0]+"目") {
				continue
			}
			n, _ := strconv.Atoi(m[1])
			expected := strings.Count(rows, "□")
			if strings.HasSuffix(m[0], "行") || strings.HasSuffix(m[0], "本") {
				expected = len(d.Rows)
				if expected == 0 {
					expected = len(q.Answers)
				}
			}
			if n != expected {
				warn("diagram", "設問の「"+m[0]+"」と図の数を確認してください")
			}
		}
		if len(d.Rows) > 0 {
			for _, m := range rowNumber.FindAllStringSubmatch(text, -1) {
				n, _ := strconv.Atoi(m[1])
				if n > len(d.Rows) || n == 0 {
					warn("diagram", m[0]+" は図の範囲外です")
				}
			}
		}
	}
}
