// Build the default demo and serve dist at URL.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
const examples = {
  tree: ["階層\n- root\n-- ! 対象 | 注釈\n--- 孫\n-- 兄弟", "例\n- 根\n--- 飛び", "li", 4],
  graph: ["参照\na + b -> ! F | 対象\nc -> d + e | 分岐", "例\na -> b -> c | 不正", ".visual-link", 2],
  table: ["表\n対象 | 結果\n1 | ! 残る", "例\nA | B\n1 | 2 | 3", "th[scope=col]", 2],
  state: ["変化\n手順 | A | B\n対象 | ! 1 | 2\n編集 | 2 | 3", "例\n手順 | 値\n操作", "dd", 4],
  array: ["添字\n0 | ! B | 対象\n1 | C | 次", "列\n0 | 欠落", "li", 2],
};

(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage();
      p.setDefaultTimeout(8000);
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      await p.route("**/questions.json", async route => {
        const [q] = await (await route.fetch()).json();
        const block = (kind, body) => '<pre><code class="language-' + kind + '">' + body + '</code></pre>';
        q.explanation = "<p>ポイント</p>";
        for (const [kind, [valid, invalid]] of Object.entries(examples)) {
          const diagram = block(kind, valid.replace("対象", "&lt;img src=x&gt;" + "X".repeat(70)));
          q.question += diagram;
          q.explanation += diagram + block(kind, invalid);
          q.choices[0].explanation += diagram;
        }
        await route.fulfill({ json: [q] });
      });
      await p.goto(process.env.URL || "http://127.0.0.1:8787/");
      await p.click("#start");
      assert.equal(await p.locator("#quiz figure.visual").count(), 0);
      await p.locator(".option").first().click();
      await p.click("#quiz .primary");
      assert.equal(await p.locator(".answer-summary pre").count(), Object.keys(examples).length);
      assert.equal(await p.locator(".feedback img").count(), 0);
      for (const [kind, [, , selector, count]] of Object.entries(examples)) {
        const fig = ".visual-" + kind;
        assert.equal(await p.locator(".feedback " + fig).count(), 2);
        assert.equal(await p.locator(".answer-summary " + fig + " " + selector).count(), count);
        assert.equal(await p.locator(".answer-summary " + fig + " .visual-focus").count(), 1);
      }
      for (const width of [320, 390, 1280]) {
        await p.setViewportSize({width, height: 820});
        assert(await p.evaluate(() => [...document.querySelectorAll(".visual, .visual *")]
          .every(e => !e.clientWidth || e.classList.contains("direction") || e.scrollWidth <= e.clientWidth + 1)));
      }
      assert.deepEqual(errors, []);
      console.log(engine.name(), Object.keys(examples), "OK");
    } finally {
      await browser.close();
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
