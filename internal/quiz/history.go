package quiz

// Record retains the schema 1 counters, including answers for which no event exists.
type Record struct {
	Version  int   `json:"version"`
	Attempts int   `json:"attempts"`
	Correct  int   `json:"correct"`
	Streak   int   `json:"streak"`
	Last     int64 `json:"last"`
	Due      int64 `json:"due"`
}

type Attempt struct {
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
		if q.ID != p.ID && q.ConceptID == p.ConceptID && Current(records, q).Attempts > 0 {
			return true
		}
	}
	return false
}

type Result struct {
	Record Record  `json:"record"`
	Event  Attempt `json:"event"`
}

func Answer(bank []Problem, p Problem, records map[string]Record, selected []string, a Attempt) Result {
	r := Current(records, p)
	a.ID, a.Version, a.Concept = p.ID, p.Version, p.ConceptID
	a.First = r.Attempts == 0
	a.Related = a.First && HasPeer(bank, p, records)
	a.Correct = p.Correct(selected)
	a.Elapsed = nil
	if !a.First && a.At >= r.Last {
		gap := a.At - r.Last
		a.Elapsed = &gap
	}
	r.Attempts++
	if a.Correct {
		r.Correct++
		r.Streak++
	} else {
		r.Streak = 0
	}
	intervals := []int64{1, 3, 7, 14, 30}
	r.Last = a.At
	r.Due = r.Last + intervals[min(r.Streak, len(intervals)-1)]*Day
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
	Groups   Scores `json:"groups"`
	Concepts Scores `json:"concepts"`
}

func Summarize(events []Attempt) Stats {
	s := Stats{Groups: Scores{}, Concepts: Scores{}}
	for _, a := range events {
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
