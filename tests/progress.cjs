// Build the default demo. Use the app's real history, including migrated records.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    await p.goto(process.env.URL || "http://127.0.0.1:8787/");
    await p.waitForSelector("#today button");
    const states = await p.evaluate(() => {
      const [q, other] = bank;
      other.concept_id = q.concept_id;
      const state = () => conceptProgress(recentAnswers()).get(q.concept_id);
      const rec = { version: q.version, attempts: 9, correct: 2, streak: 0, last: 1, due: 10 };
      historyData[q.id] = rec;
      const legacy = state();
      historyData[other.id] = { ...rec, version: other.version, last: 2 };
      const pair = state();
      const attempt = (at, correct) => ({ at, correct, id: q.id, version: q.version });
      events = [attempt(7, false), attempt(3, false), attempt(4, true), attempt(6, true),
        attempt(5, true), attempt(8, false), { ...attempt(9, true), version: 99 }];
      const repeated = state();
      events.push(attempt(9, true), attempt(10, true));
      const recovered = state();
      return [legacy.total, legacy.weak, pair.weak, repeated.total,
        repeated.misses, repeated.weak, recovered.weak];
    });
    assert.deepEqual(states, [1, false, true, 5, 2, true, false]);
    await p.reload();
    for (let i = 0; i < 2; i++) {
      await p.fill("#to", "1");
      await p.click("#start");
      await p.evaluate(() => {
        const q = round[pos];
        document.querySelectorAll(".option")[q.choices.findIndex(c => !q.answers.includes(c.id))].click();
      });
      await p.click("#quiz .primary");
      await p.click("#quiz .primary");
      await p.click("#home");
    }
    await p.click("#records");
    await p.click(".history-trends > summary");
    await p.click("#history .weak-topics summary");
    assert.match(await p.innerText(".weak-topics"), /直近2回中2回誤答/);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
