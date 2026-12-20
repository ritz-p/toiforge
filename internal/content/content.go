package content

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/ritz-p/toiforge/internal/quiz"
	"github.com/yuin/goldmark"
	"go.yaml.in/yaml/v3"
)

var idPattern = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9_-]*$")

func WebURL(s string) bool {
	u, e := url.Parse(s)
	return e == nil && u.Hostname() != "" && u.User == nil && (u.Scheme == "https" || u.Scheme == "http")
}

func validList(ss []string) bool {
	seen := map[string]bool{}
	for _, s := range ss {
		if s == "" || strings.TrimSpace(s) != s || seen[strings.ToLower(s)] {
			return false
		}
		seen[strings.ToLower(s)] = true
	}
	return true
}

func validPanels(p quiz.Problem) bool {
	n := len(p.Panels)
	if quiz.CaseName(p.Type) == "" {
		return n == 0
	}
	if p.Type == "design_choice" && n < 2 {
		return false
	}
	if p.Type == "state_compare" && (n != 2 || strings.TrimSpace(p.Panels[0].Body) == strings.TrimSpace(p.Panels[1].Body)) {
		return false
	}
	if n < 1 || (p.Type == "log_correlation" && n < 2) || ((p.Type == "diff" || p.Type == "what_if") && (n != 2 || strings.TrimSpace(p.Panels[0].Body) == strings.TrimSpace(p.Panels[1].Body))) {
		return false
	}
	titles := []string{}
	for _, panel := range p.Panels {
		if strings.TrimSpace(panel.Body) == "" || panel.Language != "" && !idPattern.MatchString(panel.Language) {
			return false
		}
		lines := strings.Split(strings.TrimSuffix(panel.Body, "\n"), "\n")
		prev := 0
		for _, n := range panel.Focus {
			if n <= prev || n > len(lines) || strings.TrimSpace(lines[n-1]) == "" {
				return false
			}
			prev = n
		}
		titles = append(titles, panel.Title)
	}
	return validList(titles)
}

func validate(p quiz.Problem) error {
	var errs []error
	check := func(ok bool, field string) {
		if !ok {
			errs = append(errs, fmt.Errorf("%s が不正または未指定です", field))
		}
	}
	check(idPattern.MatchString(p.ID), "id")
	check(p.ConceptID == "" || idPattern.MatchString(p.ConceptID), "concept_id")
	check(p.Number > 0 && p.Number <= 999999999, "number")
	check(p.Version > 0, "version")
	check(strings.TrimSpace(p.Title) != "", "title")
	check(strings.TrimSpace(p.Question) != "", "question")
	check(strings.TrimSpace(p.Explanation) != "", "explanation")
	check(len(p.Categories) > 0 && validList(p.Categories), "categories")
	check(validList(p.Tags), "tags")
	check(slices.Contains([]string{"beginner", "intermediate", "advanced"}, p.Difficulty), "difficulty")
	check(len(p.Choices) >= 2, "choices")
	check(validDiagram(p), "diagram / choice.from")
	check(validPanels(p), "panels")
	check(validExercise(p), "exercise / alternatives")
	check(validLab(p), "items / panels / answers")
	check(validSource(p), "source / choice.line")
	check(!p.Bidirectional || p.Type == "matching", "bidirectional")
	check(validStages(p), "stages / choice.stage / choice.next")
	contextual := p.Type == "next_step" || p.Type == "repair"
	check(contextual && strings.TrimSpace(p.Situation) != "" || !contextual && p.Situation == "", "situation")
	mode := quiz.Interaction(p.Type)
	check(mode == "matching" || mode == "grouping" || mode == "state_trace" || len(p.Items) == 0, "items")
	ids := map[string]bool{}
	for _, c := range p.Choices {
		check(idPattern.MatchString(c.ID) && !ids[c.ID] && strings.TrimSpace(c.Text) != "" && strings.TrimSpace(c.Explanation) != "", "choice "+c.ID)
		check(c.Formal == "" || p.Type == "matching" && plainLine(c.Formal), "choice.formal")
		check(c.ConceptID == "" || p.Type == "matching" && idPattern.MatchString(c.ConceptID), "choice.concept_id")
		check(c.ConfusedWith == "" || (p.Type == "single" || p.Type == "next_step" || p.Type == "config_log" || p.Type == "files" || p.Type == "chart") && p.ConceptID != "" && p.ConceptID != c.ConfusedWith && !slices.Contains(p.Answers, c.ID) && idPattern.MatchString(c.ConfusedWith), "choice.confused_with")
		if c.ConceptID != "" || c.Formal != "" || c.ConfusedWith != "" {
			check(!slices.ContainsFunc(p.Variants, func(v quiz.Variant) bool { return len(v.Choices) > 0 }), "item metadata with replacement choices")
		}
		ids[c.ID] = true
	}
	// A shorter key must be intentional and match the stated number of steps.
	if p.Type == "command_build" || p.Type == "pipeline" || p.Type == "packet_path" || p.Type == "timeline" {
		check(len(p.Answers) >= 2, p.Type)
	}
	if p.Type == "log_extract" || p.Type == "option_build" || p.Type == "multi_error" || p.Type == "minimal_config" {
		check(len(p.Answers) < len(p.Choices), "distractor")
	}
	count := len(p.Choices)
	if p.Pick != 0 {
		check(mode == "ordering" && p.Pick >= 2 && p.Pick < len(p.Choices), "pick")
		count = p.Pick
	}
	check(((mode == "spot_error" || mode == "hotspot" || mode == "line_select") && len(p.Answers) == 1 && (p.ShuffleChoices == nil || !*p.ShuffleChoices) ||
		(mode == "single" || mode == "log_diagnosis" || contextual || (quiz.CaseName(mode) != "" && mode != "state_trace")) && len(p.Answers) == 1 || mode == "multiple" && len(p.Answers) >= 2 ||
		mode == "matching" && len(p.Items) == count && validList(p.Items) && len(p.Answers) == count ||
		mode == "staged" || mode == "ordering" && len(p.Answers) == count ||
		mode == "fill" && len(p.Answers) > 0) && validList(p.Answers) ||
		mode == "state_trace" && validList(p.Items) && len(p.Items) >= 2 && len(p.Answers) == len(p.Items) ||
		mode == "grouping" && validList(p.Items) && len(p.Items) == len(p.Answers) && len(p.Items) >= 2 &&
			!slices.ContainsFunc(p.Choices, func(c quiz.Choice) bool { return !slices.Contains(p.Answers, c.ID) }), "type / answers")
	for _, id := range p.Answers {
		check(ids[id], "answer "+id)
	}
	for _, a := range p.Articles {
		check(strings.TrimSpace(a.Slug) != "" && a.Slug != "." && a.Slug != ".." && !strings.ContainsAny(a.Slug, "/\\?#"), "article.slug")
	}
	for _, r := range p.References {
		check(WebURL(r.URL) && strings.TrimSpace(r.Title) != "", "reference")
	}
	for _, d := range []string{p.CreatedAt, p.UpdatedAt} {
		if d != "" {
			_, e := time.Parse(time.DateOnly, d)
			check(e == nil, "date")
		}
	}
	check(p.UpdatedAt == "" || p.CreatedAt <= p.UpdatedAt, "updated_at")
	seen := map[string]bool{}
	for _, v := range p.Variants {
		check(idPattern.MatchString(v.ID) && !seen[v.ID], "variant.id "+v.ID)
		seen[v.ID] = true
		check(!slices.ContainsFunc(v.Choices, func(c quiz.Choice) bool {
			return c.ConceptID != "" || c.Formal != ""
		}), "variant choice metadata")
		alt, e := p.WithVariant(v)
		if e == nil {
			e = validate(alt)
		}
		if e != nil {
			errs = append(errs, fmt.Errorf("variant %q: %w", v.ID, e))
		}
	}
	return errors.Join(errs...)
}

// Load accepts a single mapping or several YAML documents separated by ---.
func Load(dir string) ([]quiz.Problem, error) {
	var bank []quiz.Problem
	var errs []error
	ids := map[string]string{}
	numbers := map[int]string{}
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		ext := strings.ToLower(filepath.Ext(path))
		if !entry.Type().IsRegular() || (ext != ".yaml" && ext != ".yml") {
			return nil
		}
		data, e := os.ReadFile(path)
		if e != nil {
			return e
		}
		dec := yaml.NewDecoder(bytes.NewReader(data))
		dec.KnownFields(true)
		for doc := 1; ; doc++ {
			var p quiz.Problem
			e := dec.Decode(&p)
			where := fmt.Sprintf("%s#%d", path, doc)
			if e == io.EOF {
				if doc == 1 {
					errs = append(errs, fmt.Errorf("%s: empty file", path))
				}
				break
			}
			if e != nil {
				errs = append(errs, fmt.Errorf("%s: %w", where, e))
				break
			}
			if e := validate(p); e != nil {
				errs = append(errs, fmt.Errorf("%s: %w", where, e))
			}
			if prev := ids[p.ID]; prev != "" {
				errs = append(errs, fmt.Errorf("%s: duplicate id %q (%s)", where, p.ID, prev))
			}
			if prev := numbers[p.Number]; prev != "" {
				errs = append(errs, fmt.Errorf("%s: duplicate number %d (%s)", where, p.Number, prev))
			}
			ids[p.ID] = where
			numbers[p.Number] = where
			bank = append(bank, p)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if len(bank) == 0 {
		errs = append(errs, fmt.Errorf("%s: 問題がありません", dir))
	}
	if e := errors.Join(errs...); e != nil {
		return nil, e
	}
	return bank, nil
}

// Only rendered Markdown is inserted as HTML. Raw HTML is disabled by default.
func Render(bank []quiz.Problem) error {
	md := goldmark.New()
	for i := range bank {
		p := &bank[i]
		fields := []*string{&p.Question, &p.Explanation, &p.Situation}
		for j := range p.Choices {
			fields = append(fields, &p.Choices[j].Text, &p.Choices[j].Explanation)
		}
		for j := range p.Variants {
			v := &p.Variants[j]
			if t := v.Task; t != nil {
				fields = append(fields, &t.Question, &t.Explanation, &t.Situation)
				for k := range t.Choices {
					fields = append(fields, &t.Choices[k].Text, &t.Choices[k].Explanation)
				}
			}
			fields = append(fields, &v.Question, &v.Explanation)
			for k := range v.Choices {
				fields = append(fields, &v.Choices[k].Text, &v.Choices[k].Explanation)
			}
		}
		for _, field := range fields {
			var out bytes.Buffer
			if err := md.Convert([]byte(*field), &out); err != nil {
				return fmt.Errorf("%s: %w", p.ID, err)
			}
			*field = out.String()
		}
	}
	return nil
}
