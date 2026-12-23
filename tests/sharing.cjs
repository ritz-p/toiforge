// Build with -config example/links.toml and serve dist at the origin root.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
const url = new URL(process.env.URL || "http://127.0.0.1:8787/").origin;
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 320, height: 810 } });
      const p = await context.newPage();
      p.setDefaultTimeout(6000);
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      p.on("dialog", d => d.accept());
      const wait = s => p.locator(s).first().waitFor();
      const click = s => p.locator(s).first().click();
      const path = async s => {
        await p.waitForURL(url + s);
        assert.equal(await p.getAttribute("link[rel=canonical]", "href"),
          "https://quiz.example.org" + s);
      };
      await p.goto(url);
      await click("#category-picks label:last-child");
      await path("/categories/math");
      await click("#child-picks label:last-child");
      await path("/categories/math/arithmetic");
      await p.goBack();
      await path("/categories/math");
      assert.equal(await p.locator(".set:visible").count(), 2);
      await p.goForward();
      await path("/categories/math/arithmetic");
      await p.goto(url + "/categories/math/arithmetic");
      await wait("#library");
      assert.equal(await p.locator(".set:visible").count(), 1);
      await click(".browse:visible");
      await path("/sets/sums");
      await p.goto(url + "/sets/sums");
      await click("#book .contents-list summary");
      await p.evaluate(() => Object.defineProperty(navigator, "clipboard", {
        configurable: true, value: { writeText: async url => { window.copied = url; } },
      }));
      await p.locator("#book .share-question button").press("Enter");
      await wait("#book .share-question span:not(:empty)");
      assert.equal(await p.evaluate(() => window.copied), "https://quiz.example.org/questions/1");
      await click("#book .contents-list .primary");
      await path("/questions/1");
      await click(".option");
      await p.reload();
      await wait(".option[aria-pressed=true]");
      await p.evaluate(() => Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async () => { throw Error("denied"); } },
      }));
      await click("#quiz .question-info summary");
      await click("#quiz .share-question button");
      await wait("#quiz .share-question input:focus");
      assert.equal(await p.inputValue("#quiz .share-question input"), "https://quiz.example.org/questions/1");
      assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
      await click("#quiz .primary");
      await wait(".feedback");
      const fresh = await p.context().newPage();
      await fresh.goto(p.url());
      await fresh.waitForSelector("#quiz .option", {timeout: 6000});
      assert.equal(await fresh.locator(".feedback, .option[aria-pressed=true]").count(), 0);
      assert.match(await fresh.title(), /#1 /);
      await fresh.close();
      await p.goBack();
      await wait("#book details[open]");
      await p.goForward();
      await wait(".feedback");
      await click("#records");
      await path("/history");
      await p.goto(url + "/history");
      await wait("#history");
      await click("#home");
      await click("#explore > summary");
      await click("#custom");
      await path("/setup");
      await p.uncheck("#shuffle");
      await p.selectOption("#category", "計算");
      await click("#filters .primary");
      await path("/questions/1");
      await click(".option");
      await click("#quiz .primary");
      await click("#quiz .primary");
      await path("/questions/2");
      await p.goBack();
      await wait(".feedback");
      await path("/questions/1");
      assert.deepEqual(errors, []);
      console.log(engine.name(), "sharing OK");
    } finally {
      await browser.close();
    }
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
