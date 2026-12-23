// Optional smoke test. Run after ./toiforge build && ./toiforge serve.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      page.setDefaultTimeout(4500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const url = process.env.URL || "http://127.0.0.1:8787/";
      page.on("request", (r) => {
        if (!r.url().startsWith(url)) errors.push(r.url());
      });
      page.on("dialog", (d) => d.accept());
      const $ = (s) => page.locator(s);
      const shot = async (name) => {
        if (process.env.SHOTS)
          await page.screenshot({
            path: process.env.SHOTS + "/" + width + name + ".png",
            fullPage: true,
          });
      };
      const checkFeedbackOrder = async () => {
        const labels = await $(".option > span").allTextContents();
        if (await $(".key-answers").count()) {
          const notes = await $(".choice-notes > div > b").allTextContents();
          const answers = await $(".key-answers > div > b").allTextContents();
          const keys = [...notes.map(s=>s[0]), ...answers.map(s=>s.at(-1))];
          assert.deepEqual([...new Set(keys)].sort(),labels);
          return;
        }
        const details = await $(
          ".feedback > :is(.correct-detail, .other-detail) > b",
        ).allTextContents();
        assert.deepEqual(
          details.map((text) => text[0]),
          labels,
        );
      };
      const fits = async () =>
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );
      await page.goto(url);
      await $("#setup").waitFor();
      await fits();
      await shot("home");
      assert.equal(await $(".item").count(), 4);
      await $("#category").selectOption("整数");
      assert.deepEqual(await $(".num").allTextContents(), ["#03", "#04"]);
      await $("#shuffle").uncheck();
      await $("#start").click();
      assert.match(await $("#quiz").innerText(), /問題 1 \/ 2/);
      await $("#home").click();
      await $("#from").fill("8");
      await $("#to").fill("3");
      assert(await $("#start").isDisabled());
      await $("#from").fill("1");
      await $("#to").fill("2");
      assert(await $("#start").isDisabled());
      await $(".link[type=reset]").click();
      await page.waitForFunction(
        () => document.querySelectorAll("#list .item").length === 4,
      );
      await $("#from").fill("1");
      await $("#to").fill("4");
      assert.deepEqual(await $(".counts span").allTextContents(), [
        "10問",
        "20問",
        "50問",
        "全問",
        "指定",
      ]);
      assert(await $("input[value='10']").isChecked());
      await $("input[value='50']").check();
      assert.match(await $("#start").innerText(), /^4 問/);
      await $("input[value='custom']").check();
      await $("#n").fill("5");
      assert(await $("#start").isDisabled());
      await $("#n").fill("3");
      await $("#start").click();
      const ids = new Set();
      for (let i = 0; i < 3; i++) {
        const number = Number(
          (await $(".question-meta .muted").textContent()).split("#")[1],
        );
        ids.add(number);
        assert(number >= 1 && number <= 4);
        await $(".option").first().click();
        await $("#quiz .primary").click();
        await $(".feedback").waitFor();
        await checkFeedbackOrder();
        await fits();
        if (!i) await shot("answered");
        await $("#quiz .primary").click();
      }
      assert.equal(ids.size, 3);
      assert.match(await $("#quiz").innerText(), /3 問中/);
      await page.reload();
      await page.getByText(/3 問中/).waitFor();
      await page.getByText("出題条件に戻る").click();
      await $("#setup").waitFor();
      assert.equal(await $("#progress").textContent(), "3 問回答済み");
      await $("#records").click();
      await fits();
      await $("#preferences").click();
      await page.getByText("履歴を全削除").click();
      await $("#home").click();
      await $("input[value='10']").check();
      await $("#from").fill("4");
      await $("#to").fill("4");
      await $("#start").click();
      await $(".option").filter({ hasText: "4" }).click();
      await $("#quiz .primary").click();
      assert.equal(await $(".feedback h2").textContent(), "不正解");
      const details = $(".correct-detail");
      assert.equal(await details.count(), 2);
      assert.deepEqual((await $(".answer-text").allInnerTexts()).sort(), [
        "2",
        "3",
      ]);
      assert.equal(await $(".other-detail").count(), 1);
      assert.match(
        await $(".other-detail b").innerText(),
        /不正解 ・ 選択済み/,
      );
      await checkFeedbackOrder();
      for (const selector of [".takeaway h3", ".correct-detail .answer-text"]) {
        const weight = await $(selector)
          .first()
          .evaluate((node) => Number(getComputedStyle(node).fontWeight));
        assert(weight >= 700);
      }
      assert.equal(await $(".takeaway h3").innerText(), "覚えるポイント");
      assert.equal(await $(".mistaken .choice-text").innerText(), "4");
      assert.match(await $(".mine").innerText(), /誤り\s+4/);
      assert.deepEqual((await $(".expected p").allTextContents()).sort(), ["2", "3"]);
      assert.equal(await $(".expected b").filter({ hasText: "未選択" }).count(), 2);
      await fits();
      await $("#quiz .primary").click();
      await page.getByText("間違えた 1 問を解き直す").click();
      for (const term of ["2", "3"])
        await $(".option").filter({ hasText: term }).click();
      await $("#quiz .primary").click();
      assert.equal(await $(".feedback h2").textContent(), "正解！");
      assert.equal(await $(".comparison").count(), 0);
      await checkFeedbackOrder();
      assert.equal(
        await $(".correct-detail b").filter({ hasText: "選択済み" }).count(),
        2,
      );
      await $("#quiz .primary").click();
      await $("#records").click();
      assert.match(await $("#history").innerText(), /正答率 50%/);
      await $("#preferences").click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByText("JSON を保存").click(),
      ]);
      await page.getByText("履歴を全削除").click();
      const file = await require("node:fs/promises").readFile(
        await download.path(),
      );
      await $("#settings input").setInputFiles({
        name: "backup.json",
        mimeType: "application/json",
        buffer: file,
      });
      await $("#records").click();
      await page.getByText(/正答率 50%/).waitFor();
      await $("#home").click();
      await $(".link[type=reset]").click();
      await page.waitForFunction(
        () => document.querySelectorAll("#list .item").length === 4,
      );
      await $("#advanced summary").click();
      await $("#review").selectOption("new");
      assert.equal(await $("#list .item").count(), 3);
      await $("#article").selectOption("numbers");
      await $("#tag").selectOption("奇数");
      assert.deepEqual(await $(".num").allTextContents(), ["#03"]);
      assert.deepEqual(errors, []);
      console.log("Chromium", width, "OK");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
