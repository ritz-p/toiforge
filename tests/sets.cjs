// Run against a site built with -config example/sets.toml.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(6000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", (d) => d.accept());
      await p.goto(url);
      const cards = p.locator("#sets .set");
      await p.locator("#library").waitFor();
      assert.deepEqual(await cards.locator("strong").allTextContents(), [
        "計算の練習",
        "奇数の見分け方",
        "整数の性質",
      ]);
      assert.deepEqual(await cards.locator(".set-count").allTextContents(), [
        "2 問",
        "1 問",
        "2 問",
      ]);
      assert.equal(await p.locator("#list .item:visible").count(), 0);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.click("#custom");
      await p.selectOption("#category", "整数");
      await p.check("input[value=custom]");
      await p.fill("#n", "1");
      await p.click("#start");
      assert.match(await p.innerText("#quiz"), /問題 1 \/ 1/);
      await p.click("#home");
      await cards.first().press("Enter");
      for (const [index, answer] of ["6", "12 個"].entries()) {
        assert.equal(await p.innerText("#quiz .set-title"), "計算の練習");
        assert.match(
          await p.innerText("#quiz .muted"),
          new RegExp("#" + (index + 1) + "$"),
        );
        assert.equal(
          await p.innerText("#quiz .row b"),
          "問題 " + (index + 1) + " / 2",
        );
        await p.locator(".option").filter({ hasText: answer }).first().click();
        await p.click("#quiz .primary");
        await p.click("#quiz .primary");
      }
      assert.equal(await p.innerText("#quiz h2"), "2 問中 1 問正解");
      await p.getByText("間違えた 1 問を解き直す").click();
      assert.equal(await p.innerText("#quiz .set-title"), "計算の練習");
      assert.equal(await p.innerText("#quiz .row b"), "問題 1 / 1");
      await p.locator(".option").first().click();
      await p.click("#quiz .primary");
      await p.click("#quiz .primary");
      await p.getByText("問題集に戻る").click();
      assert.equal(
        await cards.first().locator(".set-progress").innerText(),
        "回答済み 2 / 2 問",
      );
      await p.reload();
      await cards.nth(1).click();
      assert.match(await p.innerText("#quiz .muted"), /#3$/);
      assert.equal(await p.innerText("#quiz .row b"), "問題 1 / 1");
      await p.click("#home");
      await cards.first().click();
      assert.equal(await p.innerText("#quiz .row b"), "問題 1 / 2");
      assert.deepEqual(errors, []);
      await p.close();
      console.log("Sets", width, "OK");
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
