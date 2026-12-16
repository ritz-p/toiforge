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
(async () => {
  const browser = await chromium.launch();
  try {
    await migration(browser);
    console.log("Learning checks OK");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
