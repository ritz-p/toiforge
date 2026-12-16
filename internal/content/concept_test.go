package content

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOptionalConcept(t *testing.T) {
	data, e := os.ReadFile("../../example/content/demo.yaml")
	if e != nil {
		t.Fatal(e)
	}
	dir := t.TempDir()
	for _, id := range []string{"", "prime-number", "bad name"} {
		raw := strings.Replace(string(data), "concept_id: addition\n", "", 1)
		if id != "" {
			raw = "concept_id: " + id + "\n" + raw
		}
		if e := os.WriteFile(filepath.Join(dir, "sample.yaml"), []byte(raw), 0600); e != nil {
			t.Fatal(e)
		}
		ps, err := Load(dir)
		if strings.Contains(id, " ") {
			if err == nil {
				t.Fatal(id)
			}
		} else if err != nil || ps[0].ConceptID != id {
			t.Fatal(id, err)
		}
	}
}
