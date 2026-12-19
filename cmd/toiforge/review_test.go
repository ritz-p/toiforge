package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestHints(t *testing.T) {
	q := quiz.Problem{Type: "single", Number: 1, Question: "タスク一覧を取得するコマンドは？", Choices: []quiz.Choice{{ID: "a", Text: "タスク一覧"}, {ID: "b", Text: "**タスク一覧**"}}, Answers: []string{"a"}}
	h := reviewHints(q)
	if len(h) != 1 || h[0].Rule != "ambiguous" {
		t.Fatal(h)
	}
	q.Choices[1].Text = "別の操作"
	q.Variants = []quiz.Variant{{ID: "copy", Kind: "paraphrase", Question: q.Question}, {ID: "near", Kind: "paraphrase", Question: q.Question + "！"}}
	rules := map[string]int{}
	for _, v := range reviewHints(q) {
		rules[v.Rule]++
	}
	if rules["duplicate"] != 1 || rules["similar"] != 2 || rules["answer_hint"] != 3 {
		t.Fatal(rules)
	}
	q.Variants = nil
	q.Question = "実行時の表示は？"
	if len(reviewHints(q)) != 0 {
		t.Fatal("unexpected hint")
	}
	q.Choices[0].Explanation = "結果は「0」です。"
	q.Choices[1].Explanation = "この結果は「0」です。"
	if h := reviewHints(q); len(h) != 1 || h[0].Rule != "ambiguous" {
		t.Fatal(h)
	}
}

func TestFingerprintTracksChoiceStructure(t *testing.T) {
	before := quiz.Problem{Type: "line_select", Choices: []quiz.Choice{{Text: "x", Line: 1}}}
	after := before
	after.Choices = []quiz.Choice{{Text: "x", Line: 2}}
	if fingerprint(before) == fingerprint(after) {
		t.Fatal("different lines")
	}
	before.Type = "staged"
	before.Choices = []quiz.Choice{{Text: "x", Stage: 1, Next: 2}}
	after = before
	after.Choices = []quiz.Choice{{Text: "x", Stage: 1, Next: 3}}
	if fingerprint(before) == fingerprint(after) {
		t.Fatal("different branches")
	}
}

func TestLineSelectionUsesVisibleRows(t *testing.T) {
	q := quiz.Problem{Type: "line_select", Source: "x=1\nx=2", Choices: []quiz.Choice{{ID: "a", Line: 1, Text: "value"}, {ID: "b", Line: 2, Text: "value"}}, Answers: []string{"a"}}
	if h := reviewHints(q); len(h) != 0 {
		t.Fatal(h)
	}
	q.Source = "x=1\nx=1"
	if h := reviewHints(q); len(h) != 1 || h[0].Rule != "ambiguous" {
		t.Fatal(h)
	}
}
