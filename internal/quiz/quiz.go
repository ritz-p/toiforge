// Package quiz is shared by the generator and the browser. It has no I/O.
package quiz

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
)

type Diagram struct {
	Title  string   `json:"title,omitempty"`
	Rows   []string `json:"rows,omitempty"`
	Kind   string   `json:"kind"`
	Actors []string `json:"actors,omitempty"`
}
type Choice struct {
	ConfusedWith string `yaml:"confused_with" json:"confused_with,omitempty"`
	Line         int    `json:"line,omitempty"`
	ConceptID    string `yaml:"concept_id" json:"concept_id,omitempty"`
	Formal       string `json:"formal,omitempty"`
	Stage        int    `json:"stage,omitempty"`
	Next         int    `json:"next,omitempty"`
	From         string `json:"from,omitempty"`
	ID           string `json:"id"`
	Text         string `json:"text"`
	Explanation  string `json:"explanation"`
}
type Article struct {
	Slug string `json:"slug"`
}
type Reference struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}
type Panel struct {
	Focus    []int  `json:"focus,omitempty"`
	Title    string `json:"title"`
	Body     string `json:"body"`
	Language string `json:"language,omitempty"`
}

// Interaction selects the answer model without losing the case name in history.
func Interaction(kind string) string {
	switch kind {
	case "command_delta", "log_gap", "lifecycle", "reason_pair", "config_fill", "change_reason", "code_trace", "dependency", "placement", "shared_fill", "triage":
		return "state_trace"
	case "counterexample", "first_fault", "output_command", "tradeoff", "constraint", "correct_text", "chart", "files", "config_log", "diff_review", "test_case", "design_choice":
		return "single"
	case "precedence", "packet_path", "pipeline", "timeline":
		return "ordering"
	case "config_set", "delete_lines", "edit_scope", "solutions", "impact", "log_extract", "option_build", "multi_hotspot", "multi_error":
		return "multiple"
	case "command_build":
		return "ordering"
	case "state_compare":
		return "state_trace"
	case "incident", "terminal_session", "branch_case", "investigation", "terminal":
		return "staged"
	case "diagram_map":
		return "matching"
	case "minimal_config":
		return "multiple"
	case "step_run", "case_series":
		return "staged"
	}
	return kind
}

func CaseName(kind string) string {
	switch kind {
	case "config_set":
		return "設定の組み合わせ"
	case "delete_lines":
		return "不要行の削除"
	case "edit_scope":
		return "最小修正範囲"
	case "command_delta":
		return "操作前後の比較"
	case "log_gap":
		return "欠損ログ補完"
	case "impact":
		return "影響範囲"
	case "precedence":
		return "設定の優先順位"
	case "lifecycle":
		return "リソースのライフサイクル"
	case "counterexample":
		return "反例の選択"
	case "solutions":
		return "複数解法の比較"
	case "step_run":
		return "ステップ実行"
	case "first_fault":
		return "最初の異常"
	case "log_extract":
		return "ログ抽出"
	case "config_fill":
		return "設定ファイルの完成"
	case "option_build":
		return "オプション組み立て"
	case "output_command":
		return "出力から逆算"
	case "tradeoff":
		return "設計のトレードオフ"
	case "constraint":
		return "制約付き問題解決"
	case "reason_pair":
		return "根拠付き回答"
	case "correct_text":
		return "説明の部分訂正"
	case "chart":
		return "グラフ読解"
	case "files":
		return "複数ファイルの照合"
	case "config_log":
		return "設定とログ"
	case "incident":
		return "時系列調査"
	case "terminal_session":
		return "端末操作の履歴"
	case "branch_case":
		return "分岐演習"
	case "change_reason":
		return "修正と理由"
	case "code_trace":
		return "コード実行トレース"
	case "diff_review":
		return "差分レビュー"
	case "packet_path":
		return "パケット経路"
	case "pipeline":
		return "パイプライン組み立て"
	case "dependency":
		return "依存関係の構築"
	case "placement":
		return "リソース配置"
	case "timeline":
		return "ログの時系列復元"
	case "test_case":
		return "テストケース選択"
	case "shared_fill":
		return "共有候補の穴埋め"
	case "triage":
		return "症状・原因・対処"
	case "multi_error":
		return "複数の誤り"
	case "command_build":
		return "コマンド組み立て"
	case "state_compare":
		return "前後比較"
	case "terminal":
		return "仮想ターミナル"
	case "design_choice":
		return "設計比較"
	case "investigation":
		return "障害調査"
	case "diagram_map":
		return "図とコードの対応"
	case "minimal_config":
		return "最小構成"
	case "case_series":
		return "共通資料の連問"
	case "diff":
		return "差分判定"
	case "log_correlation":
		return "複数ログの照合"
	case "state_trace":
		return "状態追跡"
	case "what_if":
		return "条件変更"
	case "insufficient_info":
		return "不足情報の判定"
	case "minimal_fix":
		return "最小修正"
	}
	return ""
}

type Problem struct {
	Alternatives   [][]string  `json:"alternatives,omitempty"`
	Panels         []Panel     `json:"panels,omitempty"`
	Evidence       []int       `json:"evidence,omitempty"`
	Source         string      `json:"source,omitempty"`
	Bidirectional  bool        `json:"bidirectional,omitempty"`
	Stages         []string    `json:"stages,omitempty"`
	Situation      string      `json:"situation,omitempty"`
	Items          []string    `json:"items,omitempty"`
	Pick           int         `json:"pick,omitempty"`
	Diagram        *Diagram    `json:"diagram,omitempty"`
	Environment    string      `json:"environment,omitempty"`
	FullCode       string      `yaml:"full_code" json:"full_code,omitempty"`
	ShuffleChoices *bool       `yaml:"shuffle_choices" json:"shuffle_choices,omitempty"`
	Variants       []Variant   `json:"variants,omitempty"`
	ConceptID      string      `yaml:"concept_id" json:"concept_id,omitempty"`
	ID             string      `json:"id"`
	Number         int         `json:"number"`
	Version        int         `json:"version"`
	Title          string      `json:"title"`
	Type           string      `json:"type"`
	Difficulty     string      `json:"difficulty"`
	Categories     []string    `json:"categories"`
	Tags           []string    `json:"tags"`
	Articles       []Article   `json:"articles"`
	Question       string      `json:"question"`
	Choices        []Choice    `json:"choices"`
	Answers        []string    `json:"answers"`
	Explanation    string      `json:"explanation"`
	References     []Reference `json:"references"`
	CreatedAt      string      `yaml:"created_at" json:"-"`
	UpdatedAt      string      `yaml:"updated_at" json:"-"`
}

type Filter struct {
	From, To                           int
	Category, Tag, Article, Difficulty string
	// nil means unrestricted. An empty, non-nil list matches nothing.
	IDs []string
}

func contains(ss []string, want string) bool {
	return want == "" || slices.ContainsFunc(ss, func(s string) bool { return strings.EqualFold(s, want) })
}

func Match(bank []Problem, f Filter) ([]Problem, error) {
	if f.From < 0 || f.To < 0 || f.To != 0 && f.From > f.To {
		return nil, fmt.Errorf("問題番号の範囲が正しくありません")
	}
	allowed := map[string]bool{}
	for _, id := range f.IDs {
		allowed[id] = true
	}
	result := []Problem{}
	for _, q := range bank {
		if q.Number < f.From || f.To > 0 && q.Number > f.To || f.IDs != nil && !allowed[q.ID] {
			continue
		}
		if !contains(q.Categories, f.Category) || !contains(q.Tags, f.Tag) || f.Difficulty != "" && !strings.EqualFold(f.Difficulty, q.Difficulty) {
			continue
		}
		if f.Article != "" && !slices.ContainsFunc(q.Articles, func(a Article) bool { return a.Slug == f.Article }) {
			continue
		}
		result = append(result, q)
	}
	slices.SortFunc(result, func(a, b Problem) int { return a.Number - b.Number })
	return result, nil
}

func (q Problem) canShuffle() bool {
	return q.Type != "line_select" && q.Type != "spot_error" && q.Type != "hotspot" && q.Type != "impact" && q.Type != "multi_hotspot" && (q.ShuffleChoices == nil || *q.ShuffleChoices)
}

// Pick takes a random sample without replacement. Zero means all, in number order.
func Pick(pool []Problem, n int, shuffle, shuffleChoices bool, r *rand.Rand) ([]Problem, error) {
	if len(pool) == 0 {
		return nil, fmt.Errorf("条件に合う問題がありません")
	}
	if n < 0 || n > len(pool) {
		return nil, fmt.Errorf("対象は %d 問です。出題数を変更してください", len(pool))
	}
	ps := slices.Clone(pool)
	if n > 0 || shuffle {
		r.Shuffle(len(ps), func(i, j int) { ps[i], ps[j] = ps[j], ps[i] })
	}
	if n > 0 {
		ps = ps[:n]
	}
	if shuffleChoices {
		for i := range ps {
			if !ps[i].canShuffle() {
				continue
			}
			choices := slices.Clone(ps[i].Choices)
			r.Shuffle(len(choices), func(i, j int) { choices[i], choices[j] = choices[j], choices[i] })
			ps[i].Choices = choices
		}
	}
	return ps, nil
}

func (q Problem) Correct(ids []string) bool {
	if len(ids) > 0 && (Interaction(q.Type) == "ordering" || Interaction(q.Type) == "staged") {
		for _, alt := range q.Alternatives {
			if slices.Equal(ids, alt) {
				return true
			}
		}
	}
	if len(ids) != len(q.Answers) || len(ids) == 0 {
		return false
	}
	switch Interaction(q.Type) {
	case "ordering", "fill", "matching", "grouping", "state_trace", "staged":
		return slices.Equal(ids, q.Answers)
	}
	for _, id := range q.Answers {
		if !slices.Contains(ids, id) {
			return false
		}
	}
	return true
}
