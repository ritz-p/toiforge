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
  await p.locator(".feedback").waitFor();
  await p.getByText("結果を見る").click();
  await p.click("#records");
  await p.click(".history-trends > summary");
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
async function schedule(browser) {
  const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
  p.setDefaultTimeout(5000);
  await p.goto(url);
  await p.evaluate(
    (k) =>
      localStorage.setItem(
        k,
        JSON.stringify({
          schema: 1,
          records: {
            "demo-add": {
              version: 1,
              attempts: 4,
              correct: 4,
              streak: 4,
              last: Date.now() - 31 * 86400000,
              due: Date.now() - 86400000,
            },
          },
        }),
      ),
    key,
  );
  await p.reload();
  await p.fill("#to", "1");
  await p.click("#learning summary");
  await p.selectOption("#mode", "adaptive");
  await p.check("#retrieval");
  await p.click("#start");
  assert.match(await p.locator(".prompt").innerText(), /バス/);
  await p.getByText("選択肢を表示する").click();
  await p.locator(".option").filter({ hasText: "5 人" }).click();
  await p.click("#quiz .primary");
  await p.getByText("結果を見る").click();
  await p.click("#records");
  await p.click(".history-trends > summary");
  const content = await p.locator("#history").innerText();
  for (const token of [
    "30 日以上",
    "応用",
    "判定保留",
    "足し算",
    "表示の比較",
    "100%",
  ])
    assert(content.includes(token), token);
  await p.click("#preferences");
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByText("JSON を保存").click(),
  ]);
  const data = await require("node:fs/promises").readFile(await file.path());
  p.on("dialog", (d) => d.accept());
  await p.getByText("履歴を全削除").click();
  await p
    .locator("#settings input")
    .setInputFiles({
      name: "history.json",
      mimeType: "application/json",
      buffer: data,
    });
  await p.waitForFunction(() => events.length > 0);
  await p.click("#records");
  await p.click(".history-trends > summary");
  await p.getByText("30 日以上").waitFor();
  const restored = await p.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)),
    key,
  );
  assert.deepEqual(restored, JSON.parse(data));
  assert.equal(restored.events[0].format, "application");
  assert.equal(
    restored.records["demo-add"].due - restored.events[0].at,
    30 * 86400000,
  );
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  if (process.env.SHOTS)
    await p.screenshot({
      path: process.env.SHOTS + "/metrics.png",
      fullPage: true,
    });
  await p.close();
}
async function relatedSample(browser) {
  const p = await browser.newPage();
  p.setDefaultTimeout(4500);
  await p.goto(url);
  await p.locator("#setup").waitFor();
  assert.equal(await p.locator("#mode").inputValue(), "adaptive");
  const record = {
    version: 1,
    attempts: 3,
    correct: 3,
    streak: 3,
    last: Date.now() - 16 * 86400000,
    due: Date.now() - 86400000,
  };
  await p.evaluate(
    ([key, r]) =>
      localStorage.setItem(
        key,
        JSON.stringify({ schema: 1, records: { "prime-number-001": r } }),
      ),
    [key, record],
  );
  await p.reload();
  await p.check("input[value='custom']");
  await p.click("#start");
  assert.match(await p.locator(".prompt").innerText(), /タイル/);
  await p.locator(".option").filter({ hasText: "29" }).click();
  await p.click("#quiz .primary");
  const event = await p.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)).events.at(-1),
    key,
  );
  assert(
    event.first && event.related && event.correct && event.format === "related",
  );
  await p.close();
}
(async () => {
  const browser = await chromium.launch();
  try {
    if (process.env.LEARNING_SAMPLE) {
      await relatedSample(browser);
      console.log("Related sample OK");
      return;
    }
    await migration(browser);
    await retrieval(browser);
    await layouts(browser);
    await schedule(browser);
    console.log("Learning checks OK");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
