package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/ritz-p/toiforge/internal/content"
	"github.com/ritz-p/toiforge/internal/quiz"
)

type page struct {
	Path, Heading, Summary string
}

type site struct {
	config
	Page          page
	CategoryPaths string
}

var slugPattern = regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")

func slugFor(slug, name string) (string, error) {
	if slug == "" {
		return fmt.Sprintf("id-%x", sha256.Sum256([]byte(name)))[:19], nil
	}
	if !slugPattern.MatchString(slug) || len(slug) > 80 || !filepath.IsLocal(slug) || slug == "index" {
		return "", fmt.Errorf("invalid slug %q for %s", slug, name)
	}
	return slug, nil
}

// A published route contains no session IDs or answers. Only index.html at
// each path differs; scripts, Wasm and the bank are shared at the origin.
func routes(cfg *config, bank []quiz.Problem) ([]page, string, error) {
	desc := strings.TrimSpace(cfg.Description)
	if desc == "" {
		desc = fmt.Sprintf("%s の全%d問。問題を解いて、解説で理解を深めましょう。", cfg.Title, len(bank))
	}
	pages := []page{{"/", cfg.Title + " | 技術の問題集", desc}}
	if cfg.SiteURL == "" {
		return pages, "", nil
	}
	u, err := url.Parse(cfg.SiteURL)
	if err != nil || !content.WebURL(cfg.SiteURL) || strings.ContainsAny(cfg.SiteURL, "?#") || (u.Path != "" && u.Path != "/") || u.RawPath != "" {
		return nil, "", errors.New("site_url には公開先のオリジンを指定してください")
	}
	cfg.SiteURL = strings.TrimSuffix(cfg.SiteURL, "/")
	seen := map[string]bool{}
	add := func(path, title, summary string) error {
		if seen[path] {
			return fmt.Errorf("duplicate route %s", path)
		}
		seen[path] = true
		pages = append(pages, page{path, title + " | " + cfg.Title, summary})
		return nil
	}
	for _, item := range []page{{"/history", "学習履歴", "このブラウザに保存した学習履歴を振り返れます。"}, {"/setup", "出題条件", "カテゴリや難易度を選んで演習を始められます。"}} {
		if err := add(item.Path, item.Heading, item.Summary); err != nil {
			return nil, "", err
		}
	}
	levels := map[string]string{"beginner": "初級", "intermediate": "中級", "advanced": "上級"}
	for _, q := range bank {
		// Never include answer keys, rationale, source snippets or hints in previews.
		summary := fmt.Sprintf("%sの%s問題。まずは自分で解いて、解説で確かめましょう。", strings.Join(q.Categories, "・"), levels[q.Difficulty])
		if err := add("/questions/"+strconv.Itoa(q.Number), fmt.Sprintf("#%d %s", q.Number, q.Title), summary); err != nil {
			return nil, "", err
		}
	}
	// Match the UI's first spelling for case-insensitive category names.
	var labels []string
	label := func(name string) string {
		for _, s := range labels {
			if strings.EqualFold(s, name) {
				return s
			}
		}
		labels = append(labels, name)
		return name
	}
	for _, s := range cfg.Sets {
		for _, pair := range s.Categories {
			label(pair.Parent)
		}
	}
	for _, s := range cfg.Sets {
		if s.Category != "" {
			label(s.Category)
		}
	}
	for _, q := range bank {
		for _, name := range q.Categories {
			label(name)
		}
	}
	for name, slug := range cfg.CategorySlugs {
		if _, err := slugFor(slug, name); err != nil {
			return nil, "", err
		}
	}
	var categories [][3]string
	category := func(parent, child string) error {
		parent = label(parent)
		for _, v := range categories {
			if v[0] == parent && strings.EqualFold(v[1], child) {
				return nil
			}
		}
		slug, e := slugFor(cfg.CategorySlugs[parent], parent)
		if e != nil {
			return e
		}
		path, title := "/categories/"+slug, parent
		if child != "" {
			// The first spelling may belong to a set omitted by a filtered build.
		first:
			for _, s := range cfg.Sets {
				for _, pair := range s.Categories {
					if strings.EqualFold(parent, pair.Parent) && strings.EqualFold(child, pair.Child) {
						child = pair.Child
						break first
					}
				}
			}
			sub, e := slugFor(cfg.CategorySlugs[child], child)
			if e != nil {
				return e
			}
			path += "/" + sub
			title += " › " + child
		}
		categories = append(categories, [3]string{parent, child, path})
		return add(path, title, title+"の問題集を一覧から選んで演習できます。")
	}
	for i, s := range cfg.Sets {
		slug, e := slugFor(s.Slug, s.Title)
		if e != nil {
			return nil, "", e
		}
		cfg.Sets[i].Slug = slug
		matched, e := quiz.Match(bank, s.filter())
		if e != nil {
			return nil, "", e
		}
		if len(matched) == 0 {
			continue
		}
		if e = add("/sets/"+slug, s.Title, fmt.Sprintf("「%s」の全%d問。気になる問題を選んで解いてみましょう。", s.Title, len(matched))); e != nil {
			return nil, "", e
		}
		for _, pair := range s.Categories {
			if e = category(pair.Parent, ""); e != nil {
				return nil, "", e
			}
			if pair.Child != "" {
				if e = category(pair.Parent, pair.Child); e != nil {
					return nil, "", e
				}
			}
		}
		if len(s.Categories) == 0 {
			for _, q := range matched {
				names := q.Categories
				if s.Category != "" {
					names = []string{s.Category}
				}
				for _, name := range names {
					if e = category(name, ""); e != nil {
						return nil, "", e
					}
				}
			}
		}
	}
	data, err := json.Marshal(categories)
	return pages, string(data), err
}

const generated = "<!-- toiforge:route -->\n"

func writePages(t *template.Template, cfg config, pages []page, categories string) error {
	// Render the large, identical body only once.
	var buf bytes.Buffer
	data := site{cfg, pages[0], categories}
	if err := t.Execute(&buf, data); err != nil {
		return err
	}
	root, err := os.OpenRoot("dist")
	if err != nil {
		return err
	}
	defer root.Close()
	if cfg.SiteURL == "" {
		if err := removeStale(root, nil); err != nil {
			return err
		}
		return write("index.html", buf.Bytes())
	}
	_, body, ok := bytes.Cut(buf.Bytes(), []byte("</head>"))
	if !ok {
		return errors.New("web/index.html: missing </head>")
	}
	keep := map[string]bool{}
	for _, p := range pages[1:] {
		data.Page = p
		var dst bytes.Buffer
		dst.WriteString(generated)
		if err := t.ExecuteTemplate(&dst, "head", data); err != nil {
			return err
		}
		dst.WriteString("</head>")
		dst.Write(body)
		name := filepath.Join(filepath.FromSlash(strings.TrimPrefix(p.Path, "/")), "index.html")
		keep[name] = true
		if err := root.MkdirAll(filepath.Dir(name), 0755); err != nil {
			return err
		}
		ours, e := marked(root, name)
		if e == nil && !ours {
			return fmt.Errorf("refusing to replace %s", name)
		}
		if e != nil && !errors.Is(e, fs.ErrNotExist) {
			return e
		}
		if err := write(name, dst.Bytes()); err != nil {
			return err
		}
	}
	if err := removeStale(root, keep); err != nil {
		return err
	}
	return write("index.html", buf.Bytes())
}

// A filtered rebuild must not leave old question titles in public HTML.
func removeStale(root *os.Root, keep map[string]bool) error {
	return fs.WalkDir(root.FS(), ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel := filepath.FromSlash(path)
		if d.Name() != "index.html" || !d.Type().IsRegular() || rel == "index.html" || keep[rel] {
			return nil
		}
		own, e := marked(root, rel)
		if e != nil {
			return e
		}
		if own {
			return root.Remove(rel)
		}
		return nil
	})
}

func marked(root *os.Root, name string) (bool, error) {
	f, err := root.Open(name)
	if err != nil {
		return false, err
	}
	defer f.Close()
	var prefix [len(generated)]byte
	_, err = io.ReadFull(f, prefix[:])
	if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
		return false, err
	}
	return string(prefix[:]) == generated, nil
}
