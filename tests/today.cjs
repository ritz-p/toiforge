// Default demo. Exercise the actual Wasm grading and session restore paths.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({ viewport: { width: 320, height: 820 } });
      p.setDefaultTimeout(5000);
      await p.route("**/questions.json", async route => {
        const response = await route.fetch();
        const json = await response.json();
        for (const q of json) if ([1, 3].includes(q.number)) q.concept_id = "demo";
        await route.fulfill({ response, json });
      });
      const url = process.env.URL || "http://127.0.0.1:8787/";
      await p.goto(url);
      await p.waitForSelector("#today button");
      assert.match(await p.innerText("#today"), /新しい問題 4/);
      assert.deepEqual(await p.evaluate(() => {
        const now = Date.now();
        for (const q of bank) historyData[q.id] = { version: q.version, streak: 1, due: now + 10000 };
        showToday();
        const done = !$("today").querySelector("button");
        historyData["demo-add"].streak = 0;
        historyData["demo-multiply"].due = now;
        historyData["demo-odd"].version = 0;
        const {items, peers} = todayPlan(now);
        historyData = Object.create(null);
        showToday();
        return [done, items.map(q => q.number), peers.length];
      }), [true, [2, 1, 3], 1]);
      await p.fill("#to", "2");
      await p.uncheck("#shuffle");
      await p.click("#start");
      await p.click(".option");
      await p.click("#quiz .primary");
      await p.click(".related-next");
      await p.reload();
      await p.waitForSelector(".option");
      assert.deepEqual(await p.evaluate(() => round.map(q => q.number)), [1,3,2]);
      await p.click(".option");
      await p.click("#quiz .primary");
      assert.equal(await p.locator(".related-next").count(), 0);
      await p.click("#quiz .primary");
      assert.equal(await p.evaluate(() => round[pos].number), 2);
      await p.goBack();
      await p.goBack();
      assert.equal(await p.locator(".related-next").count(), 0);
      assert.equal(await p.evaluate(() => events.length), 2);
      await p.evaluate(() => { historyData = Object.create(null); playing = false; home(); });
      await p.click("#today button");
      await p.click(".option");
      await p.click("#quiz .primary");
      await p.click(".related-next");
      assert.deepEqual(await p.evaluate(() => round.map(q => q.number)), [1,3,2,4]);
    } finally {
      await browser.close();
    }
  }
})();
