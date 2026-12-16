package content

import (
	"github.com/ritz-p/toiforge/internal/quiz"
	"testing"
)

func TestVariantValidation(t *testing.T) {
	ps, e := Load("../../example/content")
	if e != nil {
		t.Fatal(e)
	}
	p := ps[0]
	for _, v := range []quiz.Variant{
		{ID: "wrong", Kind: "distractors", Choices: []quiz.Choice{p.Choices[0]}},
		{ID: "wrong", Kind: "paraphrase", Question: "?", Answers: []string{"b"}},
		{ID: "wrong", Kind: "application", Question: "?", Explanation: "!", Choices: p.Choices, Answers: []string{"a", "b"}},
		{ID: "wrong", Kind: "reverse", Question: "?", Explanation: "!", Choices: p.Choices, Answers: []string{"absent"}},
	} {
		p.Variants = []quiz.Variant{v}
		if validate(p) == nil {
			t.Fatal(v)
		}
	}
}
