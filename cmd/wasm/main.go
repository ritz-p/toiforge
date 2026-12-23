//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"math/rand/v2"
	"strings"
	"syscall/js"
)

var bank []quiz.Problem
var schedule = quiz.DefaultSchedule()
var active = map[string]quiz.Item{}

type request struct {
	Preferred map[string]string
	Labels    []string
	Selected  []string
	Groups    [][]string
	Action    string
	Source    string
	Bank      []quiz.Problem
	Saved     []quiz.SavedItem
	Filter    quiz.Filter
	N         int
	Shuffle   bool
	Mode      string
	Settings  quiz.Settings
	Now       int64
	ID        string
	Answers   []string
	Records   map[string]quiz.Record
	Attempt   quiz.Attempt
	Events    []quiz.Attempt
}

func activate(items []quiz.Item, settings quiz.Settings) []quiz.Item {
	schedule = settings.Review
	clear(active)
	for _, item := range items {
		active[item.ID] = item
	}
	return items
}

func handle(req request) (any, error) {
	switch req.Action {
	case "categoryLabels":
		// Prefer the first configured spelling. Use the same Unicode
		// comparison as quiz.Match for tag and article collections.
		labels := make(map[string]string)
		var unique []string
		for _, name := range req.Labels {
			label := name
			for _, prev := range unique {
				if strings.EqualFold(prev, name) {
					label = prev
					break
				}
			}
			if label == name {
				unique = append(unique, name)
			}
			labels[name] = label
		}
		return labels, nil
	case "cidr":
		return quiz.ParseCIDRDiagram(req.Source), nil
	case "hydrate":
		index := map[string]int{}
		for i, p := range bank {
			index[p.ID] = i
		}
		for _, p := range req.Bank {
			if i, ok := index[p.ID]; ok && bank[i].Version == p.Version {
				bank[i] = p
			}
		}
		return len(req.Bank), nil
	case "load":
		bank = req.Bank
		return len(bank), nil
	case "resume":
		if err := req.Settings.Validate(); err != nil {
			return nil, err
		}
		items, err := quiz.Resume(bank, req.Saved)
		if err != nil {
			return nil, err
		}
		return activate(items, req.Settings), nil
	case "match", "prepare", "start":
		pool, err := quiz.Match(bank, req.Filter)
		if err != nil {
			return nil, err
		}
		if req.Action != "match" {
			if err := req.Settings.Validate(); err != nil {
				return nil, err
			}

			session := quiz.Session{Preferred: req.Preferred, Groups: req.Groups, Now: req.Now, Mode: req.Mode, Shuffle: req.Shuffle, Settings: req.Settings, Records: req.Records}
			rng := rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64()))
			if req.Action == "prepare" {
				return session.SelectIDs(bank, pool, req.N, rng)
			}
			var items []quiz.Item
			var e error
			if req.Selected != nil {
				items, e = session.DealSelected(bank, pool, req.Selected, rng)
			} else {
				items, e = session.Deal(bank, pool, req.N, rng)
			}
			if e != nil {
				return nil, e
			}
			return activate(items, req.Settings), nil
		}
		ids := make([]string, len(pool))
		for i, p := range pool {
			ids[i] = p.ID
		}
		return ids, nil
	case "stats":
		return quiz.Summarize(req.Events), nil
	case "grade":
		p, ok := active[req.ID]
		if !ok {
			return nil, fmt.Errorf("未知の問題です")
		}
		req.Attempt.Format, req.Attempt.VariantID, req.Attempt.Shuffled = p.Format, p.VariantID, p.Shuffled
		return schedule.Answer(bank, p.Problem, req.Records, req.Answers, req.Attempt), nil
	}
	return nil, fmt.Errorf("unknown action")
}

func invoke(_ js.Value, args []js.Value) any {
	var req request
	var value any
	err := json.Unmarshal([]byte(args[0].String()), &req)
	if err == nil {
		value, err = handle(req)
	}
	response := map[string]any{"value": value}
	if err != nil {
		response["error"] = err.Error()
	}
	b, _ := json.Marshal(response)
	return string(b)
}
func main() {
	js.Global().Set("toiforge", js.FuncOf(invoke))
	select {}
}
