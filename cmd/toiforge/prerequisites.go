package main

import (
	"fmt"

	"github.com/ritz-p/toiforge/internal/quiz"
)

// Check the whole authored graph before the CLI narrows the exported bank.
func validatePrerequisites(graph map[string][]string, bank []quiz.Problem) error {
	if len(graph) == 0 {
		return nil
	}
	known := map[string]bool{}
	for _, q := range bank {
		if q.Type == "matching" {
			for _, choice := range q.Choices {
				if choice.ConceptID != "" {
					known[choice.ConceptID] = true
				}
			}
		}
		if q.ConceptID != "" {
			known[q.ConceptID] = true
		}
	}
	visiting, done := map[string]bool{}, map[string]bool{}
	var visit func(string) error
	visit = func(id string) error {
		if !known[id] {
			return fmt.Errorf("prerequisites: unknown concept %q", id)
		}
		if visiting[id] {
			return fmt.Errorf("prerequisites: cycle at %q", id)
		}
		if done[id] {
			return nil
		}
		visiting[id] = true
		seen := map[string]bool{}
		for _, base := range graph[id] {
			if seen[base] {
				return fmt.Errorf("prerequisites: duplicate %q for %q", base, id)
			}
			seen[base] = true
			if err := visit(base); err != nil {
				return err
			}
		}
		done[id] = true
		delete(visiting, id)
		return nil
	}
	for id := range graph {
		if err := visit(id); err != nil {
			return err
		}
	}
	return nil
}
