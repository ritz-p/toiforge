package main

import (
	"fmt"
	"github.com/ritz-p/toiforge/internal/quiz"
	"regexp"
	"strings"
)

type missingPeer struct {
	From int `json:"from"`
	To   int `json:"to"`
}
type reachability struct {
	Directions int           `json:"directions"`
	Hidden     []missingPeer `json:"hidden"`
}

var numericLiteral = regexp.MustCompile("[0-9]+")

// Direct peers occupy the first three slots in bank order (appendRelated).
// Secondary item and tag matches can only fill unused slots.
func inspectPeers(bank []quiz.Problem) (reachability, []hint) {
	r := reachability{Hidden: []missingPeer{}}
	peers := map[string][]int{}
	for _, p := range bank {
		if p.ConceptID != "" {
			peers[p.ConceptID] = append(peers[p.ConceptID], p.Number)
		}
	}
	type sample struct {
		ref, key string
		grams    map[string]bool
	}
	seen := map[string][]sample{}
	var out []hint
	add := func(p quiz.Problem, label string) {
		id := p.ConceptID
		parts := []string{caseKey(p)}
		for _, a := range p.Answers {
			for _, c := range p.Choices {
				if a == c.ID {
					parts = append(parts, meaning(c.Text))
					break
				}
			}
		}
		key := numericLiteral.ReplaceAllString(strings.Join(parts, " "), "#")
		words := map[string]bool{}
		for w := range grams(key) {
			words[w] = true
		}
		best := 0.0
		var ref string
		for _, other := range seen[id] {
			score := 0.0
			if key == other.key {
				score = 1
			} else if len(words) >= 16 && len(other.grams) >= 16 {
				common := 0
				for w := range words {
					if other.grams[w] {
						common++
					}
				}
				score = 2 * float64(common) / float64(len(words)+len(other.grams))
			}
			if score > best {
				best = score
				ref = other.ref
			}
		}
		if best >= 0.86 {
			out = append(out, hint{Number: p.Number, Variant: label, Compared: ref, Rule: "concept_overlap", Similarity: best, Reason: "同じ概念で数値を除く設問・資料・正答が近いため、条件や解き方の違いを確認してください"})
		}
		here := fmt.Sprintf("#%d", p.Number)
		if label != "" {
			here += "/" + label
		}
		seen[id] = append(seen[id], sample{here, key, words})
	}
	for _, p := range bank {
		if p.ConceptID == "" {
			continue
		}
		shown := 0
		for _, n := range peers[p.ConceptID] {
			if n == p.Number {
				continue
			}
			shown++
			r.Directions++
			if shown > 3 {
				r.Hidden = append(r.Hidden, missingPeer{p.Number, n})
			}
		}
		add(p, "")
		for _, v := range p.Variants {
			if a, e := p.WithVariant(v); e == nil {
				add(a, v.ID)
			}
		}
	}
	return r, out
}
