package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/text"
	"regexp"
	"strconv"
	"strings"
)

var closingFence = regexp.MustCompile("^[ >\\t]*(?:`{3,}|~{3,})[ \\t]*$")
var seqRE = regexp.MustCompile("^([^:]+?) -> ([^:]+?): (.+)$")
var diagramCount = regexp.MustCompile("(?:空欄は|空欄が|図の空欄は|図中の空欄は)([0-9]+)(?:か所|箇所|個|つ)")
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
	case "timespan", "messages", "topology", "memory", "setmap", "queryplan", "rangeplot", "beforeafter", "codesteps":
		return validLesson(lang, lines)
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
		rows := make([]string, 0, len(lines)-1)
		for _, line := range lines[1:] {
			fields := strings.Split(line, " | ")
			for i, s := range fields {
				fields[i] = strings.TrimSpace(s)
			}
			rows = append(rows, strings.Join(fields, " | "))
		}
		// Static diagrams have no interactive placeholders.
		for i, row := range rows {
			rows[i] = strings.ReplaceAll(row, "□", "_")
		}
		return validFields(quiz.Diagram{Kind: lang, Title: "static", Rows: rows})
	}
	return true
}

// PresentationWarnings runs on the same Markdown used by each effective task.
func PresentationWarnings(q quiz.Problem, warn func(rule, reason string)) {
	hasVisual := false
	scan := func(field, s string) {
		if s == "" {
			return
		}
		data := []byte(strings.ReplaceAll(s, "\r\n", "\n"))
		root := goldmark.New().Parser().Parse(text.NewReader(data))
		prompt := field == "設問" || field == "状況"
		literal := false
		_ = ast.Walk(root, func(node ast.Node, entering bool) (ast.WalkStatus, error) {
			if !entering {
				return ast.WalkContinue, nil
			}
			switch v := node.(type) {
			case *ast.Image:
				if prompt {
					hasVisual = true
				}
			case *ast.CodeBlock:
				if prompt {
					hasVisual = true
				}
				return ast.WalkSkipChildren, nil
			case *ast.CodeSpan:
				return ast.WalkSkipChildren, nil
			case *ast.FencedCodeBlock:
				if prompt {
					hasVisual = true
				}
				lines := v.Lines()
				body := string(lines.Value(data))
				if strings.TrimSpace(body) == "" {
					warn("markdown", field+" のコードブロックが空です")
				}
				if lines.Len() > 0 {
					end := lines.At(lines.Len() - 1).Stop
					tail, _, _ := strings.Cut(string(data[end:]), "\n")
					if !closingFence.MatchString(tail) {
						warn("markdown", field+" のコードブロックの閉じ忘れ")
					}
				}
				lang := string(v.Language(data))
				if !validVisual(lang, body) {
					warn("diagram", field+" の "+lang+" 図の構造を確認してください")
				}
			case *ast.Text:
				line := string(v.Segment.Value(data))
				if strings.Contains(strings.ReplaceAll(line, "\\`", ""), "`") {
					literal = true
				}
				if strings.Contains(line, "](") && !strings.Contains(line[strings.LastIndex(line, "]("):], ")") {
					warn("markdown", field+" のリンクを確認してください")
				}
			}
			return ast.WalkContinue, nil
		})
		if literal {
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
	if strings.Contains(text, "図") && q.Diagram == nil && !strings.Contains(text+q.Situation, "□") && !hasVisual && len(q.Panels) == 0 &&
		(strings.Contains(text, "次の図") || strings.Contains(text, "図中の") || strings.Contains(text, "下図")) {
		warn("diagram", "設問が参照する図を確認してください")
	}
	if d := q.Diagram; d != nil {
		if !validDiagram(q) {
			warn("diagram", "図の行・送信元と空欄数が設問に一致しません")
		}
		rows := strings.Join(d.Rows, "\n")
		for _, m := range diagramCount.FindAllStringSubmatch(text, -1) {
			n, _ := strconv.Atoi(m[1])
			expected := strings.Count(rows, "□")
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
