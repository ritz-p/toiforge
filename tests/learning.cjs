const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const key = "toideck:history:v1";
const url = process.env.URL || "http://127.0.0.1:8787/";
async function migration(browser) {
  const p = await browser.newPage();
  p.setDefaultTimeout(4000);
  await p.goto(url);
  const old = {
    version: 1,
    attempts: 5,
    correct: 3,
    streak: 1,
    last: 1000,
    due: 2000,
  };
  await p.evaluate(
    ([key, old]) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          schema: 1,
          records: { "demo-add": old, untouched: old },
        }),
      ),
    [key, old],
  );
  await p.reload();
  await p.fill("#to", "1");
  await p.click("#start");
  await p.locator(".option").first().click();
  await p.click("#quiz .primary");
  const saved = await p.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  assert.equal(saved.schema, 2);
  assert.equal(saved.records["demo-add"].attempts, 6);
  assert.deepEqual(saved.records.untouched, old);
  assert.equal(saved.events.length, 1);
  assert.equal(saved.events[0].first, false);
  assert.equal(saved.events[0].elapsed_ms, saved.events[0].at - 1000);
  assert.equal(saved.events[0].order.length, 2);
  await p.reload();
  await p.click("#records");
  assert.match(await p.locator("#history").innerText(), /復習/);
  await p.close();
}
async function retrieval(browser) {
  const p = await browser.newPage();
  p.setDefaultTimeout(4000);
  await p.goto(url);
  await p.fill("#to", "1");
  await p.click("#learning summary");
  await p.selectOption("#mode", "reverse");
  await p.check("#retrieval");
  await p.click("#start");
  assert.equal(await p.locator(".option").count(), 0);
  assert.match(await p.locator(".prompt").innerText(), /いくつ足せば/);
  await p.keyboard.press("Tab");
  assert.equal(
    await p.evaluate(() => document.activeElement.innerText),
    "選択肢を表示する",
  );
  await p.keyboard.press("Enter");
  await p.locator(".option").first().waitFor();
  assert(
    await p
      .locator(".option")
      .first()
      .evaluate((b) => b === document.activeElement),
  );
  await p.locator(".option").filter({ hasText: "3" }).press("Space");
  await p.locator("#quiz .primary").press("Enter");
  assert.equal(await p.locator(".feedback h2").textContent(), "正解！");
  const event = await p.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)).events[0],
    key,
  );
  assert(
    event.retrieval &&
      event.format === "reverse" &&
      event.variant_id === "missing",
  );
  await p.close();
}
async function layouts(browser) {
  for (const width of [390, 1280]) {
    for (const layout of ["horizontal", "grid"]) {
      const p = await browser.newPage({ viewport: { width, height: 780 } });
      p.setDefaultTimeout(3500);
      await p.route(url, async (route) => {
        const response = await route.fetch();
        const html = (await response.text()).replace(
          /data-learning="[^"]*"/,
          (m) =>
            m.replace(
              /enabled&#34;:\[.*?\]/,
              "enabled&#34;:[&quot;" + layout + "&quot;]",
            ),
        );
        await route.fulfill({ response, body: html });
      });
      await p.goto(url);
      await p.fill("#to", "1");
      await p.click("#learning summary");
      await p.check("#varyLayout");
      await p.check("#varyDecoration");
      await p.click("#start");
      const expected = width === 390 ? "vertical" : layout;
      const before = await p.locator(".choices").getAttribute("class");
      assert.equal(before, "choices " + expected);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.locator(".option").first().click();
      assert.equal(await p.locator(".choices").getAttribute("class"), before);
      const rotate = width === 1280 && layout === "grid";
      if (rotate) await p.setViewportSize({ width: 390, height: 780 });
      await p.click("#quiz .primary");
      const ev = await p.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)).events[0],
        key,
      );
      assert.equal(ev.layout, rotate ? "vertical" : expected);
      assert.notEqual(ev.decoration, "plain");
      await p.close();
    }
  }
}
(async () => {
  const browser = await chromium.launch();
  try {
    await migration(browser);
    await retrieval(browser);
    await layouts(browser);
    console.log("Learning checks OK");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
