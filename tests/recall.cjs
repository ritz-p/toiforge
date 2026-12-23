// Default demo: a partial multiple-choice answer, then an application variant.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 850 } });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const $ = (s) => p.locator(s);
      const press = (name) => p.getByRole("button", { name }).press("Enter");
      const history = () => p.evaluate(() => localStorage.getItem("toideck:history:v1"));
      await p.goto(url);
      await p.fill("#from", "4");
      await p.click("#start");
      for (const n of ["2", "4"])
        await $(".option").filter({ hasText: n }).click();
      await press("答え合わせ");
      assert.match(await $(".mine").innerText(), /誤り/);
      assert.equal(await $(".expected b").filter({ hasText: "未選択" }).count(), 1);
      const saved = await history();
      assert.equal(JSON.parse(saved).events.length, 1);
      await press("解説を隠して思い出す");
      await p.reload();
      await $(".recall").waitFor();
      assert.equal(await $(".prompt:focus").count(), 1);
      assert.equal(await $(".option:visible, .feedback:visible").count(), 0);
      assert.equal(await p.getByRole("button", { name: "結果を見る" }).count(), 0);
      await p.keyboard.press("Tab");
      await p.keyboard.press("Enter");
      await $(".recalled-answer").first().waitFor();
      await p.reload();
      await $(".recalled-answer").first().waitFor();
      assert.deepEqual((await $(".recalled-answer").allInnerTexts()).sort(), ["2", "3"]);
      assert.equal(await $(".recall .takeaway").isVisible(), true);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await press("もう一度読む");
      assert.equal(await $(".feedback h2:focus").count(), 1);
      assert.equal(await $(".option:enabled").count(), 0);
      await press("解説を隠して思い出す");
      await press("答えを確認する");
      await press(/思い出せた.*結果を見る/);
      assert.match(await $("#quiz h2").innerText(), /1 問中 0 問正解/);
      await p.goBack();
      await $(".feedback").waitFor();
      assert.equal(await history(), saved);

      await p.goBack();
      await p.fill("#from", "1");
      await p.fill("#to", "2");
      await p.uncheck("#shuffle");
      await p.click("#learning summary");
      await p.selectOption("#mode", "application");
      await p.check("#retrieval");
      await p.click("#start");
      await press("選択肢を表示する");
      await $(".option").filter({ hasText: "5 人" }).click();
      await press("答え合わせ");
      const second = await history();
      await press("解説を隠して思い出す");
      assert.match(await $("#quiz > .prompt").innerText(), /バス/);
      await press("答えを確認する");
      assert.equal(await $(".recalled-answer").innerText(), "5 人");
      await press(/思い出せた.*次の問題へ/);
      assert.match(await $("#quiz > .prompt").innerText(), /ボール/);
      assert.equal(await history(), second);
      assert.deepEqual(errors, []);
      console.log("Recall", width, "OK");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
