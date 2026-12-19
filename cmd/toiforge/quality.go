package main

import (
	"encoding/json"
	"fmt"
	"go/parser"
	"go/token"
	"io"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
	"github.com/pelletier/go-toml/v2"
	"github.com/ritz-p/toiforge/internal/quiz"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/text"
	"go.yaml.in/yaml/v3"
	"mvdan.cc/sh/v3/syntax"
)

// Keep code case, punctuation, numbers and negation. A hit is only a review candidate.
var equivalent = strings.NewReplacer(
	"削除します", "削除", "消去する", "削除", "削除する", "削除", "消す", "削除",
	"取得します", "取得", "取得する", "取得", "取り出す", "取得",
	"表示します", "表示", "表示する", "表示", "出力する", "表示", "出力します", "表示",
	"変わらない", "変化なし", "変更されない", "変化なし", "変更なし", "変化なし",
	"利用できる", "使用可能", "使用できる", "使用可能", "有効にする", "有効化",
	"無効にする", "無効化", "ファイルサイズ", "サイズ", "ファイルの大きさ", "サイズ",
	"を選んでください", "", "どれですか", "", "は何ですか", "", "を選びます", "",
	"設定ファイル", "構成ファイル", "エラーになる", "失敗", "失敗する", "失敗",
	"を確認する", "確認", "を調べる", "確認", "を確認します", "確認", "を調べます", "確認",
)

func meaning(s string) string {
	s = equivalent.Replace(surface(s))
	return strings.TrimRight(strings.Join(strings.Fields(s), " "), "。？")
}

func caseKey(q quiz.Problem) string {
	var p []string
	p = append(p, q.Question, q.Situation, q.Source)
	p = append(p, q.Stages...)
	p = append(p, q.Items...)
	for _, v := range q.Panels {
		p = append(p, v.Body)
	}
	if q.Diagram != nil {
		p = append(p, q.Diagram.Rows...)
	}
	return meaning(strings.Join(p, " "))
}

func semanticHints(bank []quiz.Problem) []hint {
	// Compare prompts using an inverted trigram index. Omit ubiquitous fragments.
	type entry struct {
		n                       int
		v, key, answer, concept string
		size                    int
	}
	var entries []entry
	index := map[string][]int{}
	var out []hint
	add := func(q quiz.Problem, label string) {
		key := caseKey(q)
		if utf8.RuneCountInString(key) < 8 {
			return
		}
		var answers []string
		for _, id := range q.Answers {
			for _, c := range q.Choices {
				if id == c.ID {
					answers = append(answers, meaning(c.Text))
					break
				}
			}
		}
		switch quiz.Interaction(q.Type) {
		case "multiple":
			slices.Sort(answers)
		}
		answer := strings.Join(answers, "\n")
		g := grams(key)
		hits := map[int]int{}
		for word := range g {
			ids := index[word]
			if len(ids) > 96 {
				continue
			}
			for _, i := range ids {
				if entries[i].n != q.Number {
					hits[i]++
				}
			}
			index[word] = append(ids, len(entries))
		}
		top, best := -1, 0.0
		for i, count := range hits {
			e := entries[i]
			score := float64(2*count) / float64(e.size+len(g))
			if key == e.key {
				score = 1
			}
			if score < 1 && (score < .78 || answer != e.answer || len(g) < 15) {
				continue
			}
			if score > best || score == best && i < top {
				top, best = i, score
			}
		}
		if top >= 0 {
			e := entries[top]
			other := fmt.Sprintf("#%d", e.n)
			if e.v != "" {
				other += "/" + e.v
			}
			rule, why := "semantic_overlap", "同義表現をまとめると他の問題と設問や解答が近くなります。資料・前提の違いを確認してください"
			if answer == e.answer && e.concept != "" && q.ConceptID != "" && q.ConceptID != e.concept {
				rule, why = "concept_mismatch", "似た設問で同じ答えに別の概念が付いています"
			}
			out = append(out, hint{Number: q.Number, Variant: label, Rule: rule, Reason: why, Compared: other, Similarity: best})
		}
		entries = append(entries, entry{q.Number, label, key, answer, q.ConceptID, len(g)})
	}
	for _, p := range bank {
		add(p, "")
		for _, v := range p.Variants {
			if alt, err := p.WithVariant(v); err == nil {
				add(alt, v.ID)
			}
		}
	}
	return out
}

func invalidSyntax(lang, src string) bool {
	if strings.Contains(src, "□") || strings.TrimSpace(src) == "" {
		return false
	}
	b := []byte(src)
	switch strings.ToLower(lang) {
	case "json":
		return !json.Valid(b)
	case "yaml", "yml":
		decoder := yaml.NewDecoder(strings.NewReader(src))
		for {
			var n yaml.Node
			err := decoder.Decode(&n)
			if err == io.EOF {
				return false
			}
			if err != nil {
				return true
			}
		}
	case "toml":
		var n map[string]any
		return toml.Unmarshal(b, &n) != nil
	case "sh", "bash":
		mode := syntax.LangBash
		if lang == "sh" {
			mode = syntax.LangPOSIX
		}
		_, err := syntax.NewParser(syntax.Variant(mode)).Parse(strings.NewReader(src), "")
		return err != nil
	case "hcl", "terraform":
		_, diag := hclsyntax.ParseConfig(b, "example.tf", hcl.InitialPos)
		if !diag.HasErrors() {
			return false
		}
		_, diag = hclsyntax.ParseExpression(b, "example.tf", hcl.InitialPos)
		return diag.HasErrors()
	case "go":
		for _, s := range []string{src, "package p\n" + src, "package p\nfunc f(){\n" + src + "\n}", "package p\nvar _=map[string]any{\n" + src + "\n}"} {
			if _, err := parser.ParseFile(token.NewFileSet(), "example.go", s, parser.SkipObjectResolution); err == nil {
				return false
			}
		}
		return true
	}
	return false
}

var explicitAnswer = regexp.MustCompile("^(?:正解|正答)(?:は|：) *[`「]([^`」]+)[`」](?:です|。|$)")
var statedResult = regexp.MustCompile("^(?:出力|結果)(?:は|：) *[`「]([^`」]+)[`」](?:です|。|$)")

func inspectDetails(q quiz.Problem, label string) []hint {
	var out []hint
	put := func(rule, why string, ids ...string) {
		out = append(out, hint{Number: q.Number, Variant: label, Rule: rule, Reason: why, Choices: ids})
	}
	if quiz.Interaction(q.Type) != "staged" {
		for i, a := range q.Choices {
			for _, b := range q.Choices[:i] {
				if slices.Contains(q.Answers, a.ID) == slices.Contains(q.Answers, b.ID) {
					continue
				}
				x, y := meaning(a.Text), meaning(b.Text)
				if x != "" && x == y && surface(a.Text) != surface(b.Text) {
					put("answer_overlap", "正答と誤答の意味が近い表現です", a.ID, b.ID)
				}
			}
		}
	}
	if len(q.Answers) == 1 {
		for _, c := range q.Choices {
			if c.ID != q.Answers[0] {
				continue
			}
			for _, s := range []string{q.Explanation, c.Explanation} {
				if m := explicitAnswer.FindStringSubmatch(strings.TrimSpace(s)); m != nil && meaning(m[1]) != meaning(c.Text) {
					put("explanation", "明記した正解と採点対象が異なります", c.ID)
					break
				}
			}
			a, b := statedResult.FindStringSubmatch(q.Explanation), statedResult.FindStringSubmatch(c.Explanation)
			if a != nil && b != nil && a[1] != b[1] {
				put("explanation", "全体と正答候補で結果の記載が異なります", c.ID)
			}
		}
	}
	for _, p := range q.Panels {
		if invalidSyntax(p.Language, p.Body) {
			put("syntax", p.Title+" の "+p.Language+" 構文を確認してください")
		}
	}
	scan := func(field, s string) {
		if !strings.Contains(s, "```") && !strings.Contains(s, "~~~") {
			return
		}
		data := []byte(s)
		root := goldmark.New().Parser().Parse(text.NewReader(data))
		_ = ast.Walk(root, func(n ast.Node, enter bool) (ast.WalkStatus, error) {
			if block, ok := n.(*ast.FencedCodeBlock); ok && enter {
				l := string(block.Language(data))
				if invalidSyntax(l, string(block.Lines().Value(data))) {
					put("syntax", field+" の "+l+" 構文を確認してください")
				}
			}
			return ast.WalkContinue, nil
		})
	}
	scan("設問", q.Question)
	scan("状況", q.Situation)
	scan("解説", q.Explanation)
	for _, c := range q.Choices {
		scan("候補 "+c.ID, c.Text)
		scan("解説 "+c.ID, c.Explanation)
	}
	return out
}

// Identical item text linked to different concepts is worth inspecting.
func itemTopics(bank []quiz.Problem) []hint {
	type prior struct {
		topic   string
		n       int
		variant string
	}
	index := map[string]prior{}
	var out []hint
	inspect := func(q quiz.Problem, label string) {
		if q.Type != "matching" {
			return
		}
		for i, id := range q.Answers {
			if i >= len(q.Items) {
				continue
			}
			for _, c := range q.Choices {
				if c.ID != id || c.ConceptID == "" {
					continue
				}
				key := meaning(q.Items[i])
				if utf8.RuneCountInString(key) < 4 || !strings.ContainsFunc(key, unicode.IsLetter) {
					continue
				}
				if last, ok := index[key]; ok && last.topic != c.ConceptID {
					out = append(out, hint{Number: q.Number, Variant: label, Rule: "concept_mismatch", Reason: "同じ項目に異なる概念が割り当てられています", Choices: []string{id}, Compared: fmt.Sprintf("#%d", last.n) + last.variant})
				} else {
					suffix := ""
					if label != "" {
						suffix = "/" + label
					}
					index[key] = prior{c.ConceptID, q.Number, suffix}
				}
			}
		}
	}
	for _, p := range bank {
		inspect(p, "")
		for _, v := range p.Variants {
			if q, err := p.WithVariant(v); err == nil {
				inspect(q, v.ID)
			}
		}
	}
	return out
}
