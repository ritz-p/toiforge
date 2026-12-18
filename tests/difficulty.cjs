// Default demo with three difficulty levels and two independent categories.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.goto(process.env.URL || "http://127.0.0.1:8787/");
    await p.waitForSelector("#today button");
    const result = await p.evaluate(() => {
      const source = bank[0];
      const subjects = ["Go", "Rust"];
      bank = subjects.flatMap(category => Array.from({length: 9}, (_, i) => ({
        ...source, id: category + i, concept_id: "",
        categories: [category === "Go" ? ["Go", "go", "GO"][i % 3] : category],
        difficulty: ["beginner", "intermediate", "advanced"][Math.floor(i / 3)],
      })));
      byId = new Map(bank.map(q => [q.id, q]));
      subjectLabels = categoryLabels(bank.flatMap(q => q.categories));
      const mark = (q, correct) => {
        historyData[q.id] = {version: q.version, last: events.length, streak: +correct, due: Date.now() + 100000};
        events.push({id: q.id, version: q.version, at: events.length, correct});
      };
      const levels = () => [...subjectLevels(recentAnswers()).values()];
      for (let i = 0; i < 10; i++) mark(bank[0], true);
      const cold = levels();
      mark(bank[1], true);
      mark(bank[2], true);
      const mid = todayPlan(0).items[0].difficulty;
      const ids = bank.slice(0, 9).map(q => q.id);
      const subset = bookPool(ids, 2).map(id => byId.get(id).difficulty);
      for (const q of bank.slice(3, 6)) mark(q, true);
      const hard = todayPlan(0).items[0].difficulty;
      for (const q of bank.slice(9, 12)) mark(q, false);
      const independent = levels();
      mark(bank[4], false);
      mark(bank[5], false);
      const easier = levels();
      historyData.Go2.due = 0;
      return [cold, mid, subset, hard, independent, easier, bookPool(ids, 1),
        bookPool(ids, 0).length, bookPool(ids.slice(6), 2).length];
    });
    assert.deepEqual(result, [[], "intermediate", ["intermediate", "intermediate"],
      "advanced", [0, 2], [0, 0], ["Go2"], 9, 2]);
  } finally {
    await b.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
