package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
)

// balanced draws one item per nonempty title per pass. The input pool is
// already shuffled and ranked, so learning priorities apply within each title.
func balanced(pool []Problem, groups [][]string, n int, r *rand.Rand) ([]Problem, error) {
	if n == 0 {
		n = len(pool)
	}
	rank := make(map[string]int, len(pool))
	for i, p := range pool {
		rank[p.ID] = i
	}
	queues := make([][]int, 0, len(groups))
	for _, ids := range groups {
		var queue []int
		for _, id := range ids {
			if i, ok := rank[id]; ok {
				queue = append(queue, i)
			}
		}
		slices.Sort(queue)
		if len(queue) > 0 {
			queues = append(queues, queue)
		}
	}
	used := make([]bool, len(pool))
	out := make([]Problem, 0, n)
	for len(out) < n && len(queues) > 0 {
		r.Shuffle(len(queues), func(i, j int) { queues[i], queues[j] = queues[j], queues[i] })
		next := queues[:0]
		for _, q := range queues {
			for len(q) > 0 && used[q[0]] {
				q = q[1:]
			}
			if len(q) == 0 {
				continue
			}
			i := q[0]
			used[i] = true
			out = append(out, pool[i])
			if len(out) == n {
				return out, nil
			}
			if len(q) > 1 {
				next = append(next, q[1:])
			}
		}
		queues = next
	}
	return nil, fmt.Errorf("問題集の対象数が不足しています")
}
