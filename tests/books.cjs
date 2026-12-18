// Build with -config example/sets.toml
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  for (const engine of [chromium, firefox]) {
    const b = await engine.launch();
    try {
      for (const width of [320, 1280]) {
        const p = await b.newPage({ viewport: {width, height: 810} });
        p.setDefaultTimeout(5000);
        await p.goto(process.env.URL || "http://127.0.0.1:8787/");
        await p.waitForSelector(".browse");
        const ids = await p.evaluate(() => sets[0].ids);
        await p.locator(".browse").first().click();
        assert.equal(await p.locator("#book details").count(), ids.length);
        await p.locator("#book summary").first().click();
        await p.waitForSelector("#book .prompt");
        assert.equal(await p.evaluate(() => localStorage.getItem(key)), null);
        assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
        await p.click("#book .primary");
        assert.deepEqual(await p.evaluate(() => round.map(q => q.id)), [ids[0]]);
        await p.goBack();
        await p.waitForSelector("#book details[open] .prompt");
        await p.reload();
        await p.waitForSelector("#book details[open] .prompt");
        await p.goBack();
        await p.waitForSelector(".browse");
        assert.equal(await p.evaluate(() => events.length), 0);
        await p.close();
      }
    } finally {
      await b.close();
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
