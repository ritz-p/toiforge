package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestPracticeInteractions(t *testing.T) {
	for _, kind := range []string{"config_set", "delete_lines", "edit_scope", "solutions", "step_run", "log_extract", "option_build", "multi_error", "command_build", "state_compare", "investigation", "diagram_map", "minimal_config", "case_series"} {
		t.Run(kind, func(t *testing.T) {
			p := orderingProblem()
			p.Type = kind
			p.Panels = []quiz.Panel{{Title: "A", Body: "x"}, {Title: "B", Body: "y"}}
			switch quiz.Interaction(kind) {
			case "multiple":
				c := p.Choices[0]
				c.ID = "c"
				c.Text = "third"
				p.Choices = append(p.Choices, c)
			case "matching":
				p.Items = []string{"a", "b"}
			case "state_trace":
				p.Items = []string{"a", "b", "c"}
				p.Answers = []string{"a", "b", "a"}
			case "staged":
				p.Answers = []string{"b", "a"}
				p.Stages = []string{"first", "second"}
				p.Choices[0].Stage = 1
				p.Choices[0].Next = 2
				p.Choices[1].Stage = 2
				a, b := p.Choices[0], p.Choices[1]
				a.ID = "c"
				b.ID = "d"
				a.Text = "third"
				b.Text = "fourth"
				p.Choices = append(p.Choices, a, b)
			}
			if err := validate(p); err != nil {
				t.Fatal(err)
			}
			wrong := append([]string(nil), p.Answers...)
			wrong[0], wrong[1] = wrong[1], wrong[0]
			if !p.Correct(p.Answers) || p.Correct(wrong) != (quiz.Interaction(kind) == "multiple") {
				t.Fatal("grade")
			}
			if kind == "step_run" || kind == "case_series" {
				p.Choices[2].Next = 0
				if validate(p) == nil {
					t.Fatal("skipped prompt")
				}
			}
			if kind == "state_compare" {
				p.Panels = p.Panels[:1]
				if validate(p) == nil {
					t.Fatal("missing after")
				}
			}
			p.Panels = nil
			if validate(p) == nil {
				t.Fatal("missing material")
			}
		})
	}
}

func TestFocusRows(t *testing.T) {
	p := quiz.Problem{Type: "multi_error", Panels: []quiz.Panel{{Title: "log", Body: "a\n\nb\n", Focus: []int{1, 3}}}}
	if !validPanels(p) {
		t.Fatal("active rows")
	}
	for _, invalid := range [][]int{{0}, {2}, {4}, {1, 1}, {3, 1}} {
		p.Panels[0].Focus = invalid
		if validPanels(p) {
			t.Fatal(invalid)
		}
	}
}

func TestScenarioBranches(t *testing.T) {
	p := orderingProblem()
	p.Type = "terminal"
	p.Panels = []quiz.Panel{{Title: "Linux", Body: "example"}}
	p.Stages = []string{"Which command?", "one\nWhat next?", "two\nWhat next?"}
	p.Choices = nil
	for i, stage := range []int{1, 1, 2, 2, 3, 3} {
		id := string(rune('a' + i))
		choice := quiz.Choice{ID: id, Stage: stage, Text: id, Explanation: "why"}
		if stage == 1 {
			choice.Next = i + 2
		}
		p.Choices = append(p.Choices, choice)
	}
	p.Answers = []string{"a", "c"}
	if err := validate(p); err != nil || !p.Correct(p.Answers) || p.Correct([]string{"b", "c"}) {
		t.Fatal(err)
	}
	p.Choices[1].Next = 2
	if validate(p) == nil {
		t.Fatal("missing branch")
	}
	p = orderingProblem()
	p.Type, p.Answers = "design_choice", []string{"a"}
	p.Panels = []quiz.Panel{{Title: "A", Body: "one"}, {Title: "B", Body: "two"}}
	if err := validate(p); err != nil || !p.Correct(p.Answers) {
		t.Fatal(err)
	}
	p.Panels = p.Panels[:1]
	if validate(p) == nil {
		t.Fatal("missing alternative")
	}
}
