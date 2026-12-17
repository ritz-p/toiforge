// Use the default demo build.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const url = process.env.URL || "http://127.0.0.1:8787/";
const code = (text) =>
  '<pre><code class="language-sequence">' + text + "</code></pre>";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 860 } });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/questions.json", async (route) => {
        const [q] = await (await route.fetch()).json();
        q.question += code("A -> B: example");
        q.explanation +=
          code(
            "端末 -&gt; 受付: 空席の確認 | 空きがあるか尋ねる\n受付 -&gt; 端末: &lt;img src=x&gt;",
          ) +
          code("A -> B: one\nB -> C: two") +
          code("A -> A: one") +
          code("bad");
        q.choices[0].explanation += code("端末 -> 受付: " + "X".repeat(90));
        await route.fulfill({ json: [q] });
      });
      await page.goto(url);
      await page.click("#start");
      assert.equal(await page.locator(".sequence").count(), 0);
      await page.locator(".option").first().click();
      await page.click("#quiz .primary");
      assert.equal(await page.locator(".sequence").count(), 2);
      const figure = page.locator(".answer-summary figure");
      assert.deepEqual(
        await figure.locator("figcaption span").allTextContents(),
        ["端末", "受付"],
      );
      assert.equal(
        await figure.locator(".step-note").textContent(),
        "空きがあるか尋ねる",
      );
      assert.equal(await figure.locator(".outgoing .arrow").count(), 1);
      assert.equal(await figure.locator(".incoming .arrow").count(), 1);
      assert.match(
        await figure.locator(".incoming").textContent(),
        /受付から端末へ、<img src=x>/,
      );
      assert.equal(await page.locator(".feedback img").count(), 0);
      assert.equal(await page.locator(".feedback pre").count(), 3);
      assert.equal(await page.locator(".prompt pre").count(), 1);
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll(".sequence")].every(
              (e) => e.scrollWidth <= e.clientWidth,
            ),
        ),
      );
      assert.deepEqual(errors, []);
      console.log("Sequence", width, "OK");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
