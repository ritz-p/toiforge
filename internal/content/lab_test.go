package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestLabs(t *testing.T) {
	for _, kind := range []string{"command_delta", "log_gap", "lifecycle", "counterexample", "precedence", "config_fill", "reason_pair", "first_fault", "output_command", "tradeoff", "constraint", "correct_text", "code_trace", "diff_review", "packet_path", "pipeline", "dependency", "placement", "timeline", "test_case", "shared_fill", "triage"} {
		t.Run(kind, func(t *testing.T) {
			p := orderingProblem()
			p.Type = kind
			p.Panels = []quiz.Panel{{Title: "入力", Body: "{{1}} {{2}}"}}
			switch quiz.Interaction(kind) {
			case "single":
				p.Answers = []string{"a"}
			case "state_trace":
				p.Items = []string{"x", "y"}
				p.Answers = []string{"b", "b"}
			}
			if kind == "reason_pair" {
				p.Answers = []string{"edit_a", "why_b"}
				p.Choices = nil
				for _, id := range []string{"edit_a", "edit_b", "why_a", "why_b"} {
					p.Choices = append(p.Choices, quiz.Choice{ID: id, Text: id, Explanation: id})
				}
			}
			if kind == "triage" {
				p.Items = []string{"X / 原因", "X / 対処", "Y / 原因", "Y / 対処"}
				p.Answers = []string{"cause_x", "fix_y", "cause_y", "fix_x"}
				p.Choices = nil
				for _, id := range p.Answers {
					p.Choices = append(p.Choices, quiz.Choice{ID: id, Text: id, Explanation: id})
				}
			}
			if err := validate(p); err != nil {
				t.Fatal(err)
			}
			if !p.Correct(p.Answers) || p.Correct([]string{"wrong"}) || quiz.CaseName(kind) == "" {
				t.Fatal("grade / label")
			}
			if kind == "triage" || kind == "reason_pair" {
				p.Answers[0], p.Answers[1] = p.Answers[1], p.Answers[0]
				if validate(p) == nil {
					t.Fatal("wrong columns")
				}
			}
			if kind == "log_gap" || kind == "config_fill" || kind == "shared_fill" || kind == "placement" {
				p.Panels[0].Body = "{{1}} {{3}}"
				if validate(p) == nil {
					t.Fatal("missing slot")
				}
			}
			p.Panels = nil
			if validate(p) == nil {
				t.Fatal("missing material")
			}
		})
	}
}
