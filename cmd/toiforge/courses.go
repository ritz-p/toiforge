package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

type course struct {
	Title string   `toml:"title" json:"title"`
	Sets  []string `toml:"sets" json:"sets"`
}

func (c config) CoursesJSON() (string, error) {
	b, err := json.Marshal(c.Courses)
	return string(b), err
}

// Validate against all authored sets. Filtered builds skip unavailable steps in the UI.
func (c config) validateCourses() error {
	names := map[string]bool{}
	slugs := map[string]int{}
	for _, s := range c.Sets {
		if s.Slug != "" {
			slugs[s.Slug]++
		}
	}
	for _, course := range c.Courses {
		title := strings.TrimSpace(course.Title)
		if title == "" || title != course.Title || names[title] || len(course.Sets) == 0 {
			return fmt.Errorf("コース名と問題集を確認してください: %q", course.Title)
		}
		names[title] = true
		seen := map[string]bool{}
		for _, slug := range course.Sets {
			if slugs[slug] != 1 || seen[slug] {
				return fmt.Errorf("コース %q: 問題集の slug が未定義または重複しています: %q", title, slug)
			}
			seen[slug] = true
		}
	}
	return nil
}
