package quiz

import "slices"

// Record retains the schema 1 counters, including answers for which no event exists.
type Record struct {
	LastVariant string `json:"last_variant,omitempty"`
	Version     int    `json:"version"`
	Attempts    int    `json:"attempts"`
	Correct     int    `json:"correct"`
	Streak      int    `json:"streak"`
	Last        int64  `json:"last"`
	Due         int64  `json:"due"`
}

type Attempt struct {
	Flipped    bool     `json:"flipped,omitempty"`
	PairMarks  []bool   `json:"pair_marks,omitempty"`
	Exercise   string   `json:"exercise,omitempty"`
	VariantID  string   `json:"variant_id"`
	Shuffled   bool     `json:"shuffled"`
	ID         string   `json:"id"`
	Version    int      `json:"version"`
	Concept    string   `json:"concept_id"`
	At         int64    `json:"at"`
	Correct    bool     `json:"correct"`
	Duration   int64    `json:"duration_ms"`
	Elapsed    *int64   `json:"elapsed_ms"`
	First      bool     `json:"first"`
	Related    bool     `json:"related"`
	Format     string   `json:"format"`
	Layout     string   `json:"layout"`
	Decoration string   `json:"decoration"`
	Retrieval  bool     `json:"retrieval"`
	Order      []string `json:"order"`
}

const Day = int64(86400000)

func Current(records map[string]Record, p Problem) Record {
	r := records[p.ID]
	if r.Version != p.Version {
		return Record{Version: p.Version}
	}
	return r
}

func HasPeer(bank []Problem, p Problem, records map[string]Record) bool {
	if p.ConceptID == "" {
		return false
	}
	for _, q := range bank {
		if q.ID != p.ID && q.ConceptID == p.ConceptID && records[q.ID].Attempts > 0 {
			return true
		}
	}
	return false
}

type Result struct {
	Record Record  `json:"record"`
	Event  Attempt `json:"event"`
}

func (schedule Schedule) Answer(bank []Problem, p Problem, records map[string]Record, selected []string, a Attempt) Result {
	r := Current(records, p)
	a.ID, a.Version, a.Concept = p.ID, p.Version, p.ConceptID
	a.First = r.Attempts == 0
	a.Related = a.First && HasPeer(bank, p, records)
	a.Correct = p.Correct(selected)
	a.PairMarks = nil
	if p.Type == "matching" && len(selected) == len(p.Answers) {
		for i, id := range selected {
			a.PairMarks = append(a.PairMarks, id == p.Answers[i])
		}
	}
	if name := CaseName(p.Type); name != "" {
		a.Exercise = name
	} else if p.Type == "multi_hotspot" {
		a.Exercise = "図の複数選択"
	} else if p.Type == "ordering" {
		a.Exercise = "並べ替え"
		if p.Pick > 0 {
			a.Exercise = "並べ替え・候補選別"
		}
	} else if p.Type == "log_diagnosis" {
		a.Exercise = "ログ診断"
	} else if p.Type == "line_select" {
		a.Exercise = "行の直接選択"
	} else if p.Type == "spot_error" {
		a.Exercise = "誤り箇所の特定"
	} else if p.Type == "matching" {
		a.Exercise = "マッチング"
	} else if p.Type == "next_step" {
		a.Exercise = "次の一手"
	} else if p.Type == "repair" {
		a.Exercise = "間違い修正"
	} else if p.Type == "grouping" {
		a.Exercise = "グループ分類"
	} else if p.Type == "hotspot" {
		a.Exercise = "図中の直接選択"
	} else if p.Type == "staged" {
		a.Exercise = "段階式"
	} else if p.Type == "fill" {
		a.Exercise = "穴埋め"
	}
	a.Elapsed = nil
	if !a.First && a.At >= r.Last {
		gap := a.At - r.Last
		a.Elapsed = &gap
	}
	r.LastVariant = a.VariantID
	r.Attempts++
	if a.Correct {
		r.Correct++
		r.Streak++
	} else {
		r.Streak = 0
	}
	r.Last = a.At
	r.Due = r.Last + int64(schedule.next(r.Streak).Days)*Day
	return Result{r, a}
}

type Score struct {
	Total   int `json:"total"`
	Correct int `json:"correct"`
}
type Scores map[string]Score

func (s Scores) add(key string, correct bool) {
	v := s[key]
	v.Total++
	if correct {
		v.Correct++
	}
	s[key] = v
}

type Stats struct {
	Formats   Scores `json:"formats"`
	Intervals Scores `json:"intervals"`
	Design    Scores `json:"design"`
	Layouts   Scores `json:"layouts"`
	Retrieval Scores `json:"retrieval"`
	Order     Scores `json:"order"`
	Groups    Scores `json:"groups"`
	Concepts  Scores `json:"concepts"`
}

func Summarize(events []Attempt) Stats {
	s := Stats{Groups: Scores{}, Concepts: Scores{}, Formats: Scores{}, Intervals: Scores{}, Design: Scores{}, Layouts: Scores{}, Retrieval: Scores{}, Order: Scores{}}
	formats := map[string]string{"standard": "通常", "paraphrase": "言い換え", "distractors": "誤答の入れ替え", "related": "類題優先", "application": "応用", "reverse": "逆方向"}
	layouts := map[string]string{"vertical": "縦並び", "grid": "2 列", "horizontal": "横並び"}
	type key struct {
		id, variant string
		version     int
	}
	previous := map[key][]string{}
	for _, a := range events {
		format := formats[a.Format]
		if a.Exercise != "" {
			format = a.Exercise + "（" + format + "）"
		}
		s.Formats.add(format, a.Correct)
		s.Layouts.add(layouts[a.Layout], a.Correct)
		if a.Retrieval {
			s.Retrieval.add("想起あり", a.Correct)
		} else {
			s.Retrieval.add("すぐに表示", a.Correct)
		}
		if a.Layout == "vertical" && a.Decoration == "plain" {
			s.Design.add("標準表示", a.Correct)
		} else {
			s.Design.add("配置・装飾の変化あり", a.Correct)
		}
		k := key{a.ID, a.VariantID, a.Version}
		if last := previous[k]; len(last) > 0 {
			if slices.Equal(last, a.Order) {
				s.Order.add("前回と同じ順", a.Correct)
			} else {
				s.Order.add("前回と異なる順", a.Correct)
			}
		}
		previous[k] = a.Order
		if !a.First && a.Elapsed != nil {
			s.Intervals.add(bucket(*a.Elapsed/Day), a.Correct)
		}
		if a.First {
			s.Groups.add("初見", a.Correct)
		} else {
			s.Groups.add("復習", a.Correct)
		}
		if a.Related {
			s.Groups.add("初見の類題", a.Correct)
		}
		if a.Concept != "" {
			s.Concepts.add(a.Concept, a.Correct)
		}
	}
	return s
}

func bucket(days int64) string {
	switch {
	case days < 1:
		return "1 日未満"
	case days < 3:
		return "1–2 日"
	case days < 7:
		return "3–6 日"
	case days < 14:
		return "7–13 日"
	case days < 30:
		return "14–29 日"
	default:
		return "30 日以上"
	}
}
