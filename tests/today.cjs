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
      assert.equal(await p.innerText("#today h2"), "新しい問題");
      assert.equal(await p.locator("#today p").count(),0);
      assert.equal(await p.innerText("#today button"), "4問を始める →");
      // Four missed concepts, four unseen peers and more new questions.
      await p.evaluate(() => {
        const source = bank[0];
        bank = Array.from({ length: 16 }, (_, i) => ({
          ...source, id: "sample-" + i, concept_id: "topic-" + (i < 8 ? i % 4 : i),
        }));
        byId = new Map(bank.map(q => [q.id, q]));
        for (const [i, q] of bank.slice(0, 4).entries()) {
          historyData[q.id] = { version: q.version, last: i, streak: 0,
            due: i < 3 ? 0 : Date.now() + 60000 };
        }
        showToday();
      });
      const counts = p.locator("#today p span");
      assert.deepEqual(await counts.allTextContents(), ["期限到来 3問", "期限前の誤答 1問", "類題 4問", "新問 2問"]);
      assert.equal(await p.innerText("#today button"), "10問を始める →");
      for (const width of [320, 390, 740, 741, 1280]) {
        await p.setViewportSize({width, height: 820});
        const mobile = width <= 740;
        const box = await p.locator("#today").evaluate(card => {
          const style = getComputedStyle(card);
          const btn = card.querySelector("button");
          const rows = new Set([...card.querySelectorAll("span")].map(s => s.offsetTop));
          return [style.padding, rows.size, card.scrollWidth <= card.clientWidth,
            btn.offsetWidth === card.clientWidth - 2 * parseFloat(style.paddingLeft)];
        });
        assert.deepEqual(box, [mobile ? "16px" : "20px 24px", mobile ? 2 : 1, true, mobile]);
      }
      await p.evaluate(() => {
        for (const q of bank.slice(8)) historyData[q.id] = { version: q.version, last: 5, streak: 1, due: 0 };
        showToday();
      });
      assert.deepEqual(await counts.allTextContents(), ["期限到来 8問", "期限前の誤答 1問", "類題 1問"]);
      await p.setViewportSize({width: 320, height: 820});
      await p.reload();
      await p.waitForSelector("#today button");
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
