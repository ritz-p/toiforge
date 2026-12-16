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
var index = map[string]quiz.Problem{}

type request struct {
	Action  string
	Bank    []quiz.Problem
	Filter  quiz.Filter
	N       int
	Shuffle bool
	ID      string
	Answers []string
	Records map[string]quiz.Record
	Attempt quiz.Attempt
	Events  []quiz.Attempt
}

func handle(req request) (any, error) {
	switch req.Action {
	case "load":
		bank = req.Bank
		for _, p := range bank {
			index[p.ID] = p
		}
		return len(bank), nil
	case "match", "start":
		pool, err := quiz.Match(bank, req.Filter)
		if err != nil {
			return nil, err
		}
		if req.Action == "start" {
			pool, err = quiz.Pick(pool, req.N, req.Shuffle, true, rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64())))
			return pool, err
		}
		ids := make([]string, len(pool))
		for i, p := range pool {
			ids[i] = p.ID
		}
		return ids, nil
	case "stats":
		return quiz.Summarize(req.Events), nil
	case "grade":
		p, ok := index[req.ID]
		if !ok {
			return nil, fmt.Errorf("未知の問題です")
		}
		return quiz.Answer(bank, p, req.Records, req.Answers, req.Attempt), nil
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
