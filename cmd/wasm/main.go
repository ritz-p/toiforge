//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"math/rand/v2"
	"syscall/js"
)

var bank []quiz.Problem
var active = map[string]quiz.Item{}

type request struct {
	Action         string
	Bank           []quiz.Problem
	Filter         quiz.Filter
	N              int
	Shuffle        bool
	Mode           string
	ShuffleChoices bool
	ID             string
	Answers        []string
	Records        map[string]quiz.Record
	Attempt        quiz.Attempt
	Events         []quiz.Attempt
}

func handle(req request) (any, error) {
	switch req.Action {
	case "load":
		bank = req.Bank
		return len(bank), nil
	case "match", "start":
		pool, err := quiz.Match(bank, req.Filter)
		if err != nil {
			return nil, err
		}
		if req.Action == "start" {
			session := quiz.Session{Mode: req.Mode, Shuffle: req.Shuffle, ShuffleChoices: req.ShuffleChoices, Records: req.Records}
			items, e := session.Deal(bank, pool, req.N, rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64())))
			if e != nil {
				return nil, e
			}
			clear(active)
			for _, item := range items {
				active[item.ID] = item
			}
			return items, nil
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
		return quiz.Answer(bank, p.Problem, req.Records, req.Answers, req.Attempt), nil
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
