// Run against the default demo.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage();
      await p.goto(process.env.URL || "http://127.0.0.1:8787/");
      await p.waitForSelector("#today button");
      const actual = await p.evaluate(() => {
        const [a, b, c, d] = bank;
        b.concept_id = c.concept_id = a.concept_id;
        const rec = (q, last, streak) => {
          historyData[q.id] = { version: q.version, last, streak, due: 100 };
        };
        const plan = () => {
          const { items, peers } = todayPlan(50);
          if (new Set(items).size !== items.length) throw Error("duplicate");
          return peers.map(q => q.number);
        };
        rec(a, 20, 1);
        rec(b, 5, 1);
        events = [10, 15, 20].map(at => ({
          id: a.id, version: a.version, at, correct: at === 20,
        }));
        const unseen = plan();
        rec(c, 6, 1);
        const old = plan();
        historyData[b.id].due = 40;
        const due = todayPlan(50);
        events.push({ id: a.id, version: a.version, at: 21, correct: true });
        const recovered = plan();
        rec(d, 30, 0);
        defaults.concept_review = false;
        historyData[a.id].streak = 0;
        return [unseen, old, due.items.map(q => q.number), recovered, plan()];
      });
      assert.deepEqual(actual, [[3], [2], [2,3,4], [], []]);
    } finally {
      await browser.close();
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
