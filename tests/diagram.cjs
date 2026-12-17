// Run on the default demo. These blocks only turn into diagrams in feedback.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";
const block = (kind, text) =>
  '<pre><code class="language-' + kind + '">' + text + "</code></pre>";

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 840 } });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const flow = block(
        "flow",
        "移動\n出発 | A -&gt; B | &lt;img src=x&gt;\n到着 | B -> " +
          "X".repeat(80) + " | 完了",
      );
      await p.route("**/questions.json", async (route) => {
        const [q] = await (await route.fetch()).json();
        q.question += flow;
        q.explanation =
          "<p><strong>要点</strong>と<code>式</code></p><p>補足</p>" +
          flow +
          block("flow", "例\n1 | A -> B | 表示\n2 | A -> B -> C | 不正") +
          block("parts", "見出し") +
          block("parts", "例\n1 |  | 空欄");
        q.choices[0].explanation += block(
          "parts",
          "内訳\n箱 A | 3 冊 | 辞書\n箱 B | 2 冊 | 雑誌",
        );
        await route.fulfill({ json: [q] });
      });
      await p.goto(url);
      await p.click("#start");
      assert.equal(await p.locator("#quiz figure").count(), 0);
      await p.locator(".option").first().click();
      await p.click("#quiz .primary");
      assert.equal(await p.innerText(".takeaway strong"), "要点");
      assert.equal(await p.innerText(".takeaway code"), "式");
      assert.equal(await p.innerText(".answer-summary > p"), "補足");
      assert.equal(await p.locator(".prompt pre").count(), 1);
      assert.equal(await p.locator(".feedback pre").count(), 3);
      assert.equal(await p.locator(".feedback img").count(), 0);
      assert.equal(await p.locator(".flow .edge").count(), 2);
      assert.equal(await p.locator(".flow .figure-note").first().textContent(), "<img src=x>");
      assert.deepEqual(await p.locator(".parts strong").allTextContents(), ["3 冊", "2 冊"]);
      assert(await p.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll(".flow, .parts, .edge")].every(
          (node) => node.scrollWidth <= node.clientWidth,
        ),
      ));
      assert.deepEqual(errors, []);
      console.log("Diagrams", width, "OK");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
