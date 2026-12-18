package main

import (
	"bytes"
	"github.com/ritz-p/toiforge/internal/quiz"
	"html/template"
	"image"
	"image/png"
	"os"
	"strings"
	"testing"
)

func TestRoutes(t *testing.T) {
	tmpl := template.Must(template.ParseFiles("../../web/index.html"))
	t.Chdir(t.TempDir())
	if err := os.Mkdir("dist", 0755); err != nil {
		t.Fatal(err)
	}
	cfg := config{Title: "Demo", SiteURL: "https://example.org/", CategorySlugs: map[string]string{"A": "a", "B": "b"}, Sets: []problemSet{{Title: "Test", Category: "A", Slug: "test", Categories: []setCategory{{"A", "B"}}}}}
	bank := []quiz.Problem{{Number: 7, Title: "<test>", Categories: []string{"A"}}}
	render := func() {
		pages, data, e := routes(&cfg, bank)
		if e != nil {
			t.Fatal(e)
		}
		if e = writePages(tmpl, cfg, pages, data); e != nil {
			t.Fatal(e)
		}
	}
	render()
	for _, path := range []string{"/", "/sets/test", "/categories/a", "/categories/a/b", "/questions/7", "/history", "/setup"} {
		b, err := os.ReadFile("dist" + path + "/index.html")
		if err != nil || !strings.Contains(string(b), "https://example.org"+path+`"`) || strings.Contains(string(b), "<test>") || !strings.Contains(string(b), `src="/app.js"`) {
			t.Fatalf("invalid %s: %v", path, err)
		}
	}
	render()
	if err := os.WriteFile("dist/sets/index.html", []byte("custom"), 0644); err != nil {
		t.Fatal(err)
	}
	bank = nil
	render()
	if _, err := os.Stat("dist/questions/7/index.html"); !os.IsNotExist(err) {
		t.Fatal("stale question")
	}
	if _, err := os.Stat("dist/sets/index.html"); err != nil {
		t.Fatal(err)
	}
}

func TestShareMetadata(t *testing.T) {
	tmpl := template.Must(template.ParseFiles("../../web/index.html"))
	t.Chdir(t.TempDir())
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 120, 63))); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile("preview.png", buf.Bytes(), 0644); err != nil {
		t.Fatal(err)
	}
	cfg := config{Title: "Demo", SiteURL: "https://example.org", ShareImage: "preview.png", ShareImageAlt: "A & B"}
	if err := cfg.loadPreview("."); err != nil {
		t.Fatal(err)
	}
	pages, paths, e := routes(&cfg, []quiz.Problem{{Title: "<Title>", Number: 8, Categories: []string{"TLS"}, Difficulty: "advanced", Answers: []string{"private"}}})
	if e != nil {
		t.Fatal(e)
	}
	buf.Reset()
	if e := tmpl.Execute(&buf, site{cfg, pages[len(pages)-1], paths}); e != nil {
		t.Fatal(e)
	}
	head := strings.Split(buf.String(), "</head>")[0]
	for _, want := range []string{`property="og:title" content="#8 &lt;Title&gt; | Demo"`, `property="og:url" content="https://example.org/questions/8"`, `property="og:image" content="https://example.org/share.png"`, `property="og:image:width" content="120"`, `property="og:image:height" content="63"`, `name="twitter:card" content="summary_large_image"`, `name="twitter:image:alt" content="A &amp; B"`, "TLSの上級問題"} {
		if !strings.Contains(head, want) {
			t.Errorf("missing %s in %s", want, head)
		}
	}
	if strings.Contains(head, "private") {
		t.Fatal("answer in preview")
	}
	cfg.ShareImage = "../preview.png"
	if cfg.loadPreview(".") == nil {
		t.Fatal("non-local preview path")
	}
}

func TestInvalidRoutes(t *testing.T) {
	for _, s := range []string{"https://x/a", "https://u:p@x", "https://x?foo", "https://x#", "file:///tmp"} {
		if _, _, e := routes(&config{SiteURL: s}, nil); e == nil {
			t.Error(s)
		}
	}
	for _, s := range []string{"../a", "a/b", "index", "a?", "a--b"} {
		if _, e := slugFor(s, "test"); e == nil {
			t.Error(s)
		}
	}
	cfg := config{SiteURL: "https://example.org", Sets: []problemSet{{Title: "A", Slug: "foo", Category: "A"}, {Title: "B", Slug: "foo", Category: "A"}}}
	if _, _, e := routes(&cfg, []quiz.Problem{{Number: 1, Categories: []string{"A"}}}); e == nil {
		t.Fatal("duplicate route")
	}
}
