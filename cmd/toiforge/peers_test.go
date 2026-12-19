package main

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestPeerAudit(t *testing.T) {
	var bank []quiz.Problem
	for i := 1; i <= 5; i++ {
		bank = append(bank, quiz.Problem{Number: i, ConceptID: "c", Type: "single", Question: "Which response code is this?", Difficulty: "intermediate"})
	}
	r, h := inspectPeers(bank)
	if r.Directions != 20 || len(r.Hidden) != 5 || r.Hidden[0] != (missingPeer{1, 5}) || len(h) != 4 {
		t.Fatal(r, h)
	}
	if len(distribution("demo", bank).Bias) != 2 {
		t.Fatal("expected type and difficulty bias")
	}
	if len(distribution("empty", nil).Bias) > 0 {
		t.Fatal("empty set")
	}
}
