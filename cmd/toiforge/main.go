package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"image/png"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/pelletier/go-toml/v2"
	"github.com/ritz-p/toiforge/internal/content"
	"github.com/ritz-p/toiforge/internal/quiz"
	"github.com/ritz-p/toiforge/web"
)

// A library path classifies an entire set, independently of its question filter.
type setCategory struct {
	Parent string `toml:"parent"`
	Child  string `toml:"child"`
}

type problemSet struct {
	Target     string        `toml:"target"`
	Slug       string        `toml:"slug"`
	Title      string        `toml:"title"`
	Category   string        `toml:"category"`
	Article    string        `toml:"article"`
	Tag        string        `toml:"tag"`
	Categories []setCategory `toml:"categories"`
}

func (set problemSet) filter() quiz.Filter {
	return quiz.Filter{Category: set.Category, Article: set.Article, Tag: set.Tag}
}

func (set problemSet) validateCategories() error {
	for i, path := range set.Categories {
		for _, name := range []string{path.Parent, path.Child} {
			if strings.TrimSpace(name) != name || strings.ContainsAny(name, "\r\n\t") || name == "すべて" {
				return fmt.Errorf("categories[%d]: 前後の空白、改行、タブ、予約名「すべて」は使えません", i)
			}
		}
		if path.Parent == "" || strings.EqualFold(path.Parent, path.Child) {
			return fmt.Errorf("categories[%d]: parent は必須で、child と異なる名前にしてください", i)
		}
		for _, other := range set.Categories[:i] {
			if strings.EqualFold(path.Parent, other.Parent) && strings.EqualFold(path.Child, other.Child) {
				return fmt.Errorf("categories[%d]: 同じ所属先が重複しています", i)
			}
		}
	}
	return nil
}

func validateSets(sets []problemSet, bank []quiz.Problem) error {
	titles := make(map[string]bool)
	for i, set := range sets {
		title := strings.TrimSpace(set.Title)
		if title == "" || titles[title] {
			return fmt.Errorf("sets[%d]: 問題集のタイトルは空欄・重複にできません", i)
		}
		titles[title] = true
		if err := set.validateCategories(); err != nil {
			return fmt.Errorf("問題集 %q: %w", title, err)
		}
		if set.Category == "" && set.Article == "" && set.Tag == "" {
			return fmt.Errorf("問題集 %q: category, article, tag のいずれかを指定してください", title)
		}
		matches, err := quiz.Match(bank, set.filter())
		if err != nil {
			return err
		}
		if len(matches) == 0 {
			return fmt.Errorf("問題集 %q に該当する問題がありません", title)
		}
	}
	return nil
}

type config struct {
	Courses       []course `toml:"courses"`
	offlineBooks  map[string][]string
	Catalog       string              `toml:"-"`
	Prerequisites map[string][]string `toml:"prerequisites"`
	AccountNotice bool                `toml:"account_notice"`
	AccountSync   bool                `toml:"account_sync"`
	Description   string              `toml:"description"`
	ShareImage    string              `toml:"share_image"`
	ShareImageAlt string              `toml:"share_image_alt"`
	ImagePath     string              `toml:"-"`
	ImageWidth    int                 `toml:"-"`
	ImageHeight   int                 `toml:"-"`
	preview       []byte
	SiteURL       string            `toml:"site_url"`
	CategorySlugs map[string]string `toml:"category_slugs"`
	Favicon       string            `toml:"favicon"`
	icon          []byte
	Sets          []problemSet      `toml:"sets"`
	Glossary      map[string]string `toml:"glossary"`
	Learning      quiz.Settings     `toml:"learning"`
	Title         string            `toml:"title"`
	Blog          string            `toml:"blog_url"`
	Content       string            `toml:"content"`
}

func (c *config) loadPreview(dir string) error {
	if c.SiteURL == "" {
		if c.AccountSync {
			return errors.New("account_sync には site_url が必要です")
		}
		if c.ShareImage != "" || c.ShareImageAlt != "" || c.Description != "" {
			return errors.New("共有設定には site_url が必要です")
		}
		return nil
	}
	data := c.icon
	if c.ShareImage != "" {
		var err error
		c.preview, err = readIcon(dir, c.ShareImage)
		if err != nil {
			return fmt.Errorf("share_image: %w", err)
		}
		c.ImagePath = "share.png"
		data = c.preview
	} else if data != nil {
		c.ImagePath = "favicon.png"
	} else {
		return nil
	}
	size, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return err
	}
	c.ImageWidth, c.ImageHeight = size.Width, size.Height
	if strings.TrimSpace(c.ShareImageAlt) == "" {
		c.ShareImageAlt = c.Title
	}
	return nil
}

func (c config) GlossaryJSON() (string, error) {
	b, e := json.Marshal(c.Glossary)
	return string(b), e
}
func (c config) PrerequisitesJSON() (string, error) {
	b, err := json.Marshal(c.Prerequisites)
	return string(b), err
}

func (c config) LearningJSON() (string, error) {
	b, e := json.Marshal(c.Learning)
	return string(b), e
}

func main() {
	if err := run(os.Args[1:]); err != nil && !errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		return errors.New("expected validate, audit, pick or build")
	}
	cmd := args[0]
	if cmd != "validate" && cmd != "audit" && cmd != "pick" && cmd != "build" {
		return fmt.Errorf("unknown command %s", cmd)
	}
	flags := flag.NewFlagSet(cmd, flag.ContinueOnError)
	cfgPath := flags.String("config", "toiforge.toml", "設定ファイル")
	input := flags.String("content", "", "問題ディレクトリを上書き")
	var links bool
	var baseline string
	if cmd == "audit" {
		flags.StringVar(&baseline, "link-baseline", "", "前回の audit -check-links JSON")
		flags.BoolVar(&links, "check-links", false, "公開 HTTPS 参照先のページ到達性を確認する")
	}
	var f quiz.Filter
	var span, count, seed string
	if cmd != "validate" && cmd != "audit" {
		flags.StringVar(&span, "range", "", "問題番号の範囲（例 3:12、両端を含む）")
		flags.StringVar(&f.Category, "category", "", "カテゴリ")
		flags.StringVar(&f.Tag, "tag", "", "タグ")
		flags.StringVar(&f.Article, "article", "", "記事 slug")
		flags.StringVar(&f.Difficulty, "difficulty", "", "難易度")
		flags.StringVar(&count, "n", "all", "抽選数、全問は all")
		flags.StringVar(&seed, "seed", "", "抽選を再現する数値")
	}
	if err := flags.Parse(args[1:]); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected argument %s", flags.Arg(0))
	}
	cfg := config{Learning: quiz.Defaults()}
	data, err := os.ReadFile(*cfgPath)
	if err != nil {
		return err
	}
	if err := toml.NewDecoder(bytes.NewReader(data)).DisallowUnknownFields().Decode(&cfg); err != nil {
		return err
	}
	for k, v := range cfg.Glossary {
		if strings.TrimSpace(k) == "" || strings.TrimSpace(v) == "" {
			return fmt.Errorf("glossary: empty term or definition")
		}
	}
	if err := cfg.Learning.Validate(); err != nil {
		return err
	}
	if *input != "" {
		cfg.Content = *input
	} else if cfg.Content != "" && !filepath.IsAbs(cfg.Content) {
		cfg.Content = filepath.Join(filepath.Dir(*cfgPath), cfg.Content)
	}
	if strings.TrimSpace(cfg.Title) == "" || cfg.Content == "" || !content.WebURL(cfg.Blog) {
		return errors.New("title, blog_url, content を確認してください")
	}
	if cfg.Favicon != "" {
		cfg.icon, err = readIcon(filepath.Dir(*cfgPath), cfg.Favicon)
		if err != nil {
			return fmt.Errorf("favicon: %w", err)
		}
	}
	if err := cfg.loadPreview(filepath.Dir(*cfgPath)); err != nil {
		return err
	}
	bank, err := content.Load(cfg.Content)
	if err != nil {
		return err
	}
	if err := validatePrerequisites(cfg.Prerequisites, bank); err != nil {
		return err
	}
	if err := validateSets(cfg.Sets, bank); err != nil {
		return err
	}
	if err := cfg.validateCourses(); err != nil {
		return err
	}
	if _, _, err := routes(&cfg, bank); err != nil {
		return err
	}
	if cmd == "audit" {
		out := json.NewEncoder(os.Stdout)
		out.SetIndent("", "  ")
		report := audit(bank, cfg.Sets...)
		if baseline != "" && !links {
			return fmt.Errorf("-link-baseline requires -check-links")
		}
		if links {
			var prev struct {
				Links []linkResult `json:"links"`
			}
			if baseline != "" {
				data, err := os.ReadFile(baseline)
				if err != nil {
					return err
				}
				if err := json.Unmarshal(data, &prev); err != nil {
					return err
				}
				if prev.Links == nil {
					return fmt.Errorf("missing links in baseline")
				}
			}
			report.Links = references(bank)
			compareReferences(report.Links, prev.Links)
		}
		return out.Encode(report)
	}
	if cmd == "validate" {
		fmt.Printf("OK: %d 問\n", len(bank))
		return nil
	}
	if span != "" {
		a, b, ok := strings.Cut(span, ":")
		from, e := strconv.Atoi(a)
		to, e2 := strconv.Atoi(b)
		if !ok || e != nil || e2 != nil || from < 1 || to < from {
			return errors.New("-range は 1:10 の形式で指定してください")
		}
		f.From = from
		f.To = to
	}
	n := 0
	if count != "all" {
		n, err = strconv.Atoi(count)
		if err != nil || n <= 0 {
			return errors.New("-n は正の整数または all です")
		}
	}
	s := rand.Uint64()
	if seed != "" {
		s, err = strconv.ParseUint(seed, 10, 64)
		if err != nil {
			return err
		}
	}
	pool, err := quiz.Match(bank, f)
	if err != nil {
		return err
	}
	selected, err := quiz.Pick(pool, n, false, false, rand.New(rand.NewPCG(s, 0)))
	if err != nil {
		return err
	}
	if cmd == "pick" {
		return json.NewEncoder(os.Stdout).Encode(selected)
	}
	if err := generate(cfg, selected); err != nil {
		return err
	}
	fmt.Printf("dist/ に %d 問を出力しました（条件一致 %d 問 / 全 %d 問）\n", len(selected), len(pool), len(bank))
	return nil
}

func generate(cfg config, bank []quiz.Problem) error {
	if err := content.Render(bank); err != nil {
		return err
	}
	payload, err := json.Marshal(bank)
	if err != nil {
		return err
	}
	t, err := template.ParseFiles("web/index.html")
	if err != nil {
		return err
	}
	pages, paths, err := routes(&cfg, bank)
	if err != nil {
		return err
	}
	files := map[string][]byte{"questions.json": payload}
	if cfg.preview != nil {
		files[cfg.ImagePath] = cfg.preview
	}
	if cfg.icon != nil {
		files["favicon.png"] = cfg.icon
	}
	assets := []string{"web/style.css", "web/app.js", "web/learning.js", ".cache/web/wasm_exec.js", ".cache/web/quiz.wasm", ".cache/web/GO-LICENSE.txt", "LICENSE"}
	if cfg.AccountSync {
		assets = append(assets, "web/history-merge.js", "web/sync.js")
	}
	for _, name := range assets {
		data, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		files[filepath.Base(name)] = data
	}
	files["app.js"] = web.Bundle(files["app.js"])
	if cfg.SiteURL != "" && len(bank) > 256 {
		if err := splitBank(&cfg, bank, files); err != nil {
			return err
		}
		var home bytes.Buffer
		if err := t.Execute(&home, site{cfg, pages[0], paths}); err != nil {
			return err
		}
		offlineAssets(files, home.Bytes(), cfg.offlineBooks)
	}
	if err := os.MkdirAll("dist", 0755); err != nil {
		return err
	}
	if err := writeHeaders(cfg.AccountSync); err != nil {
		return err
	}
	for name, data := range files {
		if err := write(name, data); err != nil {
			return err
		}
	}
	return writePages(t, cfg, pages, paths)
}

func write(name string, data []byte) error {
	file, err := os.CreateTemp("dist", ".build-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, e := file.Write(data)
	if err := errors.Join(e, file.Chmod(0644), file.Close()); err != nil {
		return err
	}
	root, err := os.OpenRoot("dist")
	if err != nil {
		return err
	}
	defer root.Close()
	return root.Rename(filepath.Base(file.Name()), name)
}
