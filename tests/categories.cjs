// Build with -config example/categories.toml.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 860 } });
      p.setDefaultTimeout(5000);
      p.on("dialog", (d) => d.accept());
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const parent = p.locator("#category-picks");
      const child = p.locator("#child-picks fieldset:visible");
      const cards = p.locator(".set:visible");
      const pick = (field, name) =>
        field.getByRole("radio", { name, exact: true }).check();
      const numbers = () =>
        p.evaluate(() => round.map((q) => q.number).sort((a, b) => a - b));
      await p.goto(url);
      await p.waitForSelector("#library");
      if (await p.isVisible("#explore:not([open])")) await p.click("#explore > summary");
      assert.deepEqual(await parent.locator("span").allInnerTexts(), [
        "すべて", "Math", "練習",
      ]);
      assert.equal(await child.count(), 0);
      assert.equal(await cards.count(), 3);
      await pick(parent, "Math");
      assert.deepEqual(await child.locator("span").allInnerTexts(), [
        "すべて", "基礎", "四則演算",
      ]);
      assert.match(await p.innerText("#mix-note"), /3冊・全4問/);
      await p.check("#library .counts [value=all]");
      await p.click("#mix-start");
      assert.deepEqual(await numbers(), [1, 2, 3, 4]);
      await p.goBack();
      await child.locator("input:checked").focus();
      await p.keyboard.press("ArrowRight");
      assert.equal(await cards.count(), 2);
      assert.match(await p.innerText("#mix-note"), /2冊・全3問/);
      assert.equal(await p.innerText("#mix-title"), "Math › 基礎をミックス");
      await p.click("#mix-start");
      assert.deepEqual(await numbers(), [1, 2, 3]);
      await p.goBack();
      await p.reload();
      await p.waitForSelector("#library");
      if (await p.isVisible("#explore:not([open])")) await p.click("#explore > summary");
      assert.equal(await child.locator("input:checked").inputValue(), "基礎");
      await pick(parent, "練習");
      assert.equal(await child.locator("input:checked").inputValue(), "");
      await pick(child, "基礎");
      assert.equal(await cards.count(), 1);
      assert.equal(await cards.locator("strong").innerText(), "奇数の見分け方");
      assert.equal(await p.isVisible("#mix"), false);
      await cards.click();
      assert.deepEqual(await numbers(), [3]);
      await p.locator(".option").first().click();
      await p.click("#quiz .primary");
      await p.goBack();
      await pick(parent, "Math");
      await pick(child, "基礎");
      assert.match(await cards.last().innerText(), /回答済み 1 \/ 1/);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await pick(parent, "すべて");
      assert.equal(await child.count(), 0);
      assert.equal(await cards.count(), 3);
      await p.click("#custom");
      assert.deepEqual(await p.locator("#category option").allInnerTexts(), [
        "すべてのカテゴリ", "計算", "整数",
      ]);
      assert.deepEqual(errors, []);
      console.log("Categories", width, "OK");
      await p.close();
    }

    // Only one title survives in this partial build.
    const partial = await browser.newPage();
    partial.setDefaultTimeout(5000);
    await partial.route("**/questions.json", async (route) => {
      const [q] = await (await route.fetch()).json();
      await route.fulfill({ json: [q] });
    });
    await partial.goto(url);
    await partial.waitForSelector("#library");
    assert.equal(await partial.locator(".set").count(), 1);
    await partial.getByRole("radio", { name: "練習", exact: true }).check();
    assert.deepEqual(
      await partial.locator("#child-picks fieldset:visible span").allInnerTexts(),
      ["すべて", "計算"],
    );
    await partial.close();

    // Compare spelling within each parent, including when one path
    // contains only a parent. The first spelling under Math is "Intro".
    const scoped = await browser.newPage();
    scoped.setDefaultTimeout(5000);
    await scoped.route(url, async (route) => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace('data-child="基礎"', 'data-child="Intro"')
        .replace('data-child="基礎"', 'data-child="INTRO"')
        .replace('data-child="基礎"', 'data-child="intro"');
      await route.fulfill({ response, body });
    });
    await scoped.goto(url);
    await scoped.getByRole("radio", { name: "Math", exact: true }).check();
    await scoped.getByRole("radio", { name: "Intro", exact: true }).check();
    assert.equal(await scoped.locator(".set:visible").count(), 2);
    await scoped.getByRole("radio", { name: "練習", exact: true }).check();
    await scoped.getByRole("radio", { name: "intro", exact: true }).check();
    assert.equal(await scoped.locator(".set:visible").count(), 1);
    await scoped.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
