// Run against a built site with URL=http://localhost:8787 node tests/related.cjs
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      await page.goto(process.env.URL || "http://127.0.0.1:8787/");
      await page.waitForSelector("#find");
      const actual = await page.evaluate(() => {
        const question = (number, concept_id, item, tags = []) => ({
          id: String(number), number, title: "Example", concept_id, tags,
          choices: item ? [{ concept_id: item }] : [],
        });
        const tag = question(1, undefined, undefined, ["git"]);
        const first = question(2, "commands", "stash", ["git"]);
        const second = question(3, undefined, "stash");
        const third = question(4, "review", "stash");
        const left = question(5, "stash", undefined, ["git"]);
        const right = question(6, "stash", "stash", ["git"]);
        const saved = [bank, byId];
        try {
          bank = [tag, first, second, third, left, right];
          byId = new Map(bank.map(q => [q.id, q]));
          const links = q => {
            const box = document.createElement("div");
            appendRelated(box, q);
            return Array.from(box.querySelectorAll(".related-links a, .related-links button"),
              link => Number(link.textContent.match(/^#(\d+)/)[1]));
          };
          // The rendered variant can omit the original concept and choices.
          const both = [links({ id: left.id }), links(right)];
          bank = [tag, first, left, right];
          const fallback = links(left);
          bank = [question(7), tag, first, left, right];
          return [...both, fallback, links(tag), links(first)];
        } finally {
          [bank, byId] = saved;
        }
      });
      assert.deepEqual(actual, [
        [6, 2, 3], [5, 2, 3], // direct peers outrank three earlier item matches
        [6, 2, 1],             // then item, then tag, without duplicates
        [2, 5, 6],             // missing concept IDs never match by themselves
        [5, 6, 1],             // matches originating from a choice still work
      ]);
    } finally {
      await browser.close();
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
