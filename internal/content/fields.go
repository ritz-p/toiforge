package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"strings"
)

// A blank replaces one complete field, never syntax, icons or repeated headings.
func validFields(d quiz.Diagram) bool {
	if len(d.Actors) > 0 || !plainLine(d.Title) || strings.Contains(d.Title, "□") {
		return false
	}
	width, depth := 0, 0
	for i, row := range d.Rows {
		fields := strings.Split(row, " | ")
		for j, v := range fields {
			if !plainLine(v) || v == "!" {
				return false
			}
			if d.Kind == "tree" && j == 0 || d.Kind == "graph" && j == 0 {
				continue
			}
			if strings.Contains(v, "□") && v != "□" {
				return false
			}
		}
		switch d.Kind {
		case "state", "table":
			if i == 0 {
				width = len(fields)
				if len(d.Rows) < 2 || width < 2 || d.Kind == "table" && width > 4 || strings.Contains(row, "□") {
					return false
				}
			}
			if len(fields) != width {
				return false
			}
		case "array":
			if len(fields) != 3 {
				return false
			}
		case "tree":
			prefix, label, ok := strings.Cut(fields[0], " ")
			n := len(prefix)
			if len(fields) > 2 || !ok || n < 1 || n > 6 || n > depth+1 || i > 0 && n == 1 || strings.Trim(prefix, "-") != "" || !validNode(label) {
				return false
			}
			depth = n
		case "graph":
			if len(fields) != 2 {
				return false
			}
			sides := strings.Split(fields[0], " -> ")
			if len(sides) != 2 {
				return false
			}
			many := 0
			for _, side := range sides {
				nodes := strings.Split(side, " + ")
				if len(nodes) > 1 {
					many++
				}
				for _, node := range nodes {
					if !validNode(node) {
						return false
					}
				}
			}
			if many > 1 {
				return false
			}
		default:
			return false
		}
	}
	return true
}

func validNode(v string) bool {
	return plainLine(v) && v != "!" && (!strings.Contains(v, "□") || v == "□")
}
