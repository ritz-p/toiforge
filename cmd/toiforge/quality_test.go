package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestSyntaxHints(t *testing.T) {
	for _, x := range [][3]string{
		{"bash", "if true; then echo hi; fi", "if true; then"},
		{"go", "fmt.Println(1)", "func foo("},
		{"yaml", "port: 80", "port: [abc"},
		{"json", "{}", "{]"},
		{"hcl", "value = var.x", "resource \"unfinished\" {"},
		{"toml", "x=2", "[x"},
	} {
		if invalidSyntax(x[0], x[1]) || !invalidSyntax(x[0], x[2]) {
			t.Fatal(x)
		}
	}
}
func TestContentHints(t *testing.T) {
	p := quiz.Problem{Number: 1, Type: "single", Question: "不要なログを削除する操作を選んでください。", Answers: []string{"a"}, Choices: []quiz.Choice{{ID: "a", Text: "ログを消す"}, {ID: "b", Text: "ログを削除する"}}, Explanation: "正解は「保存する」です。"}
	h := inspectDetails(p, "v")
	if len(h) != 2 || h[0].Rule != "answer_overlap" || h[1].Rule != "explanation" {
		t.Fatal(h)
	}
	q := p
	q.Number = 2
	q.Question = "不要なログを消す操作を選んでください。"
	if h := semanticHints([]quiz.Problem{p, q}); len(h) != 1 || h[0].Compared != "#1" {
		t.Fatal(h)
	}
	p.Type = "matching"
	p.Items = []string{"command"}
	p.Choices = []quiz.Choice{{ID: "a", ConceptID: "one"}}
	q.Type = "matching"
	q.Items = p.Items
	q.Choices = []quiz.Choice{{ID: "a", ConceptID: "two"}}
	if h := itemTopics([]quiz.Problem{p, q}); len(h) != 1 {
		t.Fatal(h)
	}
}
func TestReferenceChange(t *testing.T) {
	before := []linkResult{{URL: "a", Result: "ok", ETag: "v1"}, {URL: "b", Result: "ok"}}
	now := []linkResult{{URL: "a", Result: "ok", ETag: "v2"}, {URL: "b", Result: "ok", ETag: "v1"}, {URL: "c", Result: "ok"}}
	compareReferences(now, before)
	if !now[0].Changed || now[1].Changed || now[2].Changed {
		t.Fatal(now)
	}
}

func TestEveryDocumentAndTask(t *testing.T) {
	if !invalidSyntax("yaml", "kind: Pod\n---\nitems: [") || invalidSyntax("yaml", "kind: Pod\n---\nitems: []") {
		t.Fatal("second document")
	}
	p := quiz.Problem{Number: 7}
	for _, label := range []string{"one", "two"} {
		tsk := &quiz.Task{Type: "matching", Items: []string{"command"}, Answers: []string{"a"}, Choices: []quiz.Choice{{ID: "a", ConceptID: label}}}
		p.Variants = append(p.Variants, quiz.Variant{Kind: "application", ID: label, Task: tsk})
	}
	if h := itemTopics([]quiz.Problem{p}); len(h) != 1 || h[0].Variant != "two" || h[0].Compared != "#7/one" {
		t.Fatal(h)
	}
}
