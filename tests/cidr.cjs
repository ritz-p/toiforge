// Run against the default demo build.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const url = process.env.URL || "http://127.0.0.1:8787/";
const code = (src) =>
  '<pre><code class="language-cidr">' + src + "</code></pre>";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(6000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/questions.json", async (route) => {
        const [q] = await (await route.fetch()).json();
        q.question += code("203.0.113.1/32");
        q.explanation +=
          code("203.0.113.99/26") +
          code("198.51.100.0/24\nsplit /27") +
          code(
            "match 203.0.113.65\n0.0.0.0/0\n203.0.113.64/26\n203.0.113.128/28",
          ) +
          code("255.255.255.255/0") +
          code("bad") +
          code("::1/128");
        q.choices[0].explanation += code("203.0.113.5/31");
        await route.fulfill({ json: [q] });
      });
      await p.goto(url);
      await p.click("#start");
      assert.equal(await p.locator(".cidr").count(), 0);
      await p.locator(".option").first().click();
      await p.click("#quiz .primary");
      const figures = p.locator(".feedback .cidr");
      assert.equal(await figures.count(), 5);
      assert.equal(await p.locator(".prompt pre").count(), 1);
      assert.equal(await p.locator(".feedback pre").count(), 2);
      const f = figures.first();
      assert.deepEqual(await f.locator(".cidr-ends b").allTextContents(), [
        "203.0.113.64",
        "203.0.113.127",
      ]);
      assert.equal(await f.locator(".octet .fixed").count(), 26);
      assert.equal(await f.locator(".octet .variable").count(), 6);
      for (const [i, expected] of [
        "01100011",
        "11000000",
        "01000000",
        "01111111",
      ].entries()) {
        const b = f.locator("button").nth(i);
        await b.press(i % 2 ? "Enter" : "Space");
        assert.equal(await b.getAttribute("aria-pressed"), "true");
        assert.equal(
          await f.locator(".octet:last-child div").textContent(),
          expected,
        );
      }
      assert.equal(
        await figures.nth(1).locator(".cidr-parts > div").count(),
        8,
      );
      assert.equal(
        await figures.nth(2).locator(".chosen b").innerText(),
        "203.0.113.64/26",
      );
      assert.match(
        await figures.nth(3).locator("figcaption").innerText(),
        /4,294,967,296/,
      );
      assert.equal(await figures.nth(4).locator(".octet .variable").count(), 1);
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll(".cidr,.octet,.cidr-route")].every(
              (el) => el.scrollWidth <= el.clientWidth + 1,
            ),
        ),
      );
      await p.click("#quiz .primary");
      await p.goBack();
      await f.waitFor();
      await p.reload();
      await f.waitFor();
      assert.equal(
        await p.evaluate(
          () =>
            JSON.parse(localStorage.getItem("toideck:history:v1")).events
              .length,
        ),
        1,
      );
      assert.deepEqual(errors, []);
      console.log("CIDR", width, "OK");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
