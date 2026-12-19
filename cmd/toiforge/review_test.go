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

func TestChoiceAndDistribution(t *testing.T) {
	q := quiz.Problem{Type: "single", ConceptID: "term", Difficulty: "advanced", Number: 2, Answers: []string{"x"}, Choices: []quiz.Choice{
		{ID: "x", Text: "起動直後にログを表示してから接続を終了する"}, {ID: "a", Text: "必ず開始"}, {ID: "b", Text: "常に停止"}}}
	q.Variants = []quiz.Variant{{Kind: "application", ID: "compare", Task: &quiz.Task{Type: "diff"}}}
	h := choiceBias(q, "")
	if len(h) != 2 || h[0].Rule != "choice_length" || h[1].Rule != "choice_wording" {
		t.Fatal(h)
	}
	d := audit([]quiz.Problem{q}).Overall
	if d.Presentations != 2 || d.PatternTypes["diff"] != 1 || d.Difficulty["advanced"] != 1 || d.PatternDifficulty["advanced"] != 2 || d.ConceptFrequency["term"] != 1 || d.TypeLevels["single"]["advanced"] != 1 {
		t.Fatal(d)
	}
	q.Type = "line_select"
	if choiceBias(q, "") != nil {
		t.Fatal("hidden choices")
	}
}

func TestDifferentStatementsCanReportTheSameResult(t *testing.T) {
	q := quiz.Problem{Type: "spot_error", Answers: []string{"b"}, Choices: []quiz.Choice{{ID: "a", Text: "1+1=2", Explanation: "結果は「2」"}, {ID: "b", Text: "2+0=1", Explanation: "結果は「2」"}}}
	if h := reviewHints(q); len(h) != 0 {
		t.Fatal(h)
	}
}
