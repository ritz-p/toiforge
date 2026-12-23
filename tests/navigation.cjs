// Build with -config example/sets.toml.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", (d) => d.accept());
      p.setDefaultTimeout(5000);
      const wait = (s) => p.locator(s).first().waitFor();
      const click = (s) => p.locator(s).first().click();
      const attempts = () =>
        p.evaluate(
          () =>
            JSON.parse(localStorage.getItem("toideck:history:v1")).events
              .length,
        );
      const grade = () => click("#quiz .primary");
      await p.goto(url);
      await wait("#library");
      const initial = await p.evaluate(() => history.length);
      await click("#explore > summary");
      await click("#custom");
      await p.selectOption("#category", "計算");
      await p.uncheck("#shuffle");
      await click("#learning summary");
      await p.selectOption("#mode", "application");
      await p.check("#retrieval");
      await click("#records");
      await p.goBack();
      await wait("#setup");
      assert.equal(await p.inputValue("#category"), "計算");
      await p.goBack();
      await wait("#library");
      assert.equal(await p.evaluate(() => history.length), initial + 2);
      await p.goForward();
      await click("#start");
      await wait("#quiz");
      await p.goBack();
      await wait("#setup");
      await p.goForward();
      await wait("#quiz");
      assert.match(await p.innerText(".prompt"), /バス/);
      assert.equal(await p.locator(".option").count(), 0);
      await p.getByText("選択肢を表示する").click();
      await p.locator(".option").filter({ hasText: "1 人" }).click();
      const order = await p.locator(".option").allTextContents();
      await p.reload();
      await wait(".option");
      assert.deepEqual(await p.locator(".option").allTextContents(), order);
      assert.match(await p.innerText(".option[aria-pressed=true]"), /1 人/);
      await grade();
      assert.equal(await p.innerText(".feedback h2"), "不正解");
      await grade();
      await p.getByText("選択肢を表示する").click();
      await p.locator(".option").filter({ hasText: "12 個" }).click();
      await p.goBack();
      await wait(".feedback");
      assert.equal(await p.locator(".option:enabled").count(), 0);
      await p.goForward();
      await wait(".option[aria-pressed=true]");
      await grade();
      // This question disables shuffling. Its correct choice B must stay second.
      const checkSecondAnswer = async () => {
        assert.deepEqual(
          await p.locator(".choice-notes > div > b").allTextContents(),
          ["A　不正解", "B　正解 ・ 選択済み"],
        );
      };
      await checkSecondAnswer();
      await grade();
      assert.equal(await p.innerText("#quiz h2"), "2 問中 1 問正解");
      await p.goBack();
      await wait(".feedback");
      assert.equal(await p.innerText(".feedback h2"), "正解！");
      await checkSecondAnswer();
      await p.goBack();
      await p.reload();
      await wait(".feedback");
      assert.equal(await p.innerText(".feedback h2"), "不正解");
      await grade(); // Taking a new forward path must not re-open question 2.
      assert.equal(await p.innerText(".feedback h2"), "正解！");
      await checkSecondAnswer();
      await grade();
      assert.equal(await attempts(), 2);
      await p.getByText(/解き直す/).click();
      await p.goBack();
      assert.equal(await p.innerText("#quiz h2"), "2 問中 1 問正解");
      await p.goForward();
      await wait(".prompt");
      await click("#preferences");
      await p.getByText("履歴を全削除").click();
      await p.goBack();
      await wait("#library");
      assert.equal(
        await p.evaluate(() => localStorage.getItem("toideck:history:v1")),
        null,
      );
      await click(".set");
      await p.goBack();
      await wait("#library");
      await p.goForward();
      await wait(".prompt");
      await p.addInitScript(() =>
        sessionStorage.setItem("toideck:rounds:v1", "broken"),
      );
      await p.reload();
      await wait("#library");
      assert.deepEqual(errors, []);
      console.log("Navigation", width, "OK");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
