package content

import (
	"math"
	"regexp"
	"strconv"
	"strings"
)

var lessonNumber = regexp.MustCompile(`^-?[0-9]+(\.[0-9]+)?$`)

func validLesson(kind string, lines []string) bool {
	if (kind == "codesteps" && len(lines) < 3) || len(lines) < 2 || len(lines) > 41 || strings.TrimSpace(lines[0]) == "" {
		return false
	}
	number := func(s string) (float64, bool) {
		v, err := strconv.ParseFloat(s, 64)
		return v, err == nil && lessonNumber.MatchString(s) && math.Abs(v) <= 1e12
	}
	actors := map[string]bool{}
	selected, depth := false, 0
	for i, line := range lines[1:] {
		row := strings.Split(line, " | ")
		if len(row) != 3 {
			return false
		}
		for j, s := range row {
			row[j] = strings.TrimSpace(s)
			if row[j] == "" {
				return false
			}
		}
		a, b, c := row[0], row[1], row[2]
		switch kind {
		case "timespan":
			x, ok := number(b)
			y, ok2 := number(c)
			if !ok || !ok2 || x >= y {
				return false
			}
		case "rangeplot":
			if _, ok := number(b); !ok || (c != "in" && c != "out") {
				return false
			}
			selected = selected || c == "in"
		case "messages":
			actors[a] = true
			actors[b] = true
			if a == b || len(actors) > 6 {
				return false
			}
		case "queryplan":
			prefix, label, ok := strings.Cut(a, " ")
			n := len(prefix)
			if !ok || n == 0 || n > 6 || n > depth+1 || (i > 0 && n == 1) || strings.Trim(prefix, "-") != "" || strings.TrimSpace(label) == "" || strings.TrimSpace(label) == "!" {
				return false
			}
			depth = n
		}
	}
	return kind != "rangeplot" || len(lines) >= 3 && selected
}
