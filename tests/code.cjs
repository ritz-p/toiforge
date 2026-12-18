// Default demo with extra fields delivered through JSON and Wasm.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: {width: 320, height: 800} });
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    }));
    const source = 'fn main() { println!("<script>"); }\n';
    await page.route("**/questions.json", async route => {
      const response = await route.fetch();
      const json = await response.json();
      Object.assign(json.find(q => q.number === 1), {
        question: '<pre><code class="language-rust">let x = 2;</code></pre>',
        environment: "<img> Rust",
        full_code: source,
      });
      await route.fulfill({ response, json });
    });
    await page.goto(process.env.URL || "http://127.0.0.1:8787/");
    await page.fill("#to", "1");
    await page.click("#start");
    await page.click("summary:has-text('実行環境')");
    assert.equal(await page.locator(".context p").innerText(), "<img> Rust");
    await page.click("summary:has-text('コード全体')");
    await page.click(".context .code-tools button");
    assert.equal(await page.evaluate(() => window.copied), source);
    assert.equal(await page.locator(".prompt img, .prompt script").count(), 0);
    assert.equal(await page.locator(".context .keyword").first().textContent(), "fn");
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.reload();
    await page.waitForSelector(".context");
    assert.equal(await page.locator(".context pre").textContent(), source);
  } finally {
    await browser.close();
  }
})();
