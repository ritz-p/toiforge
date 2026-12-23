// Run against a site built with -config example/sets.toml.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL || "http://127.0.0.1:8787/";
(async () => {
  const browser = await chromium.launch();
  try {
    // Keep the sample small, but also exercise the actual preset boundaries.
    const large = await browser.newPage();
    large.setDefaultTimeout(6000);
    large.on("dialog", (dialog) => dialog.accept());
    await large.route("**/questions.json", async (route) => {
      const response = await route.fetch();
      const [sample] = await response.json();
      const json = Array.from({ length: 62 }, (_, i) => ({
        ...sample,
        number: i + 1,
        id: "sample-" + (i + 1),
      }));
      await route.fulfill({ json });
    });
    await large.goto(url);
    await large.locator("#library").waitFor();
    await large.click("#explore > summary");
    for (const view of ["library", "filters"]) {
      for (const [size, expected] of [
        ["10", 10],
        ["20", 20],
        ["50", 50],
        ["all", 62],
        ["custom", 17],
      ]) {
        if (view === "filters") await large.click("#custom");
        const root = large.locator("#" + view);
        if (size === "10")
          assert(await root.locator("input[value='10']").isChecked());
        await root.locator("input[value='" + size + "']").check();
        if (size === "custom") await root.locator(".custom-size").fill("17");
        await root.locator(view === "library" ? ".set" : "#start").click();
        const ids = await large.evaluate(() => round.map((q) => q.id));
        assert.equal(ids.length, expected);
        assert.equal(new Set(ids).size, expected);
        await large.click("#home");
      }
    }
    await large.click("#custom");
    await large.click("#filters [type=reset]");
    await large.waitForFunction(
      () =>
        document.getElementById("start").textContent === "10 問の演習を始める",
    );
    await large.click("#home");
    await large.locator(".quick-study button").nth(1).click();
    assert.equal(await large.evaluate(()=>round.length),3);
    await large.click("#home");
    await large.evaluate(()=>{
      bank[0].concept_id="advanced";
      bank[1].type="matching";
      bank[1].choices[0].concept_id="pair-a";
      bank[1].choices[1].concept_id="pair-b";
      document.body.dataset.prerequisites=JSON.stringify({advanced:["pair-a","pair-b"]});
      libraryGuide(document.querySelector("#library"),"",{items:new Map()});
    });
    const path = large.locator(".guide-content details").first();
    await path.locator("summary").first().click();
    const foundation = path.locator("li details").first();
    assert.equal(await foundation.locator("summary").innerText(),"先に確認する基礎 1問");
    assert.match(await foundation.locator("button").textContent(),/^#2 /);
    // A preview can load the seventh chunk before the round reaches it.
    const requests = await large.evaluate(async()=>{
      const rows = bank.slice(2,9);
      const chunks = new Map();
      for (const q of rows) {
        const name = q.id + ".json";
        chunks.set(name, JSON.stringify([q]));
        q.chunk = name;
      }
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const reads = [];
      window.fetch = async url => {
        const name = url.split("/").pop();
        reads.push(name);
        if(name !== rows[0].id + ".json") await gate;
        return new Response(chunks.get(name));
      };
      const roundLoad = hydrate(rows.map(q=>q.id));
      await hydrate([rows[0].id]);
      release();
      await roundLoad;
      return reads;
    });
    assert.equal(requests.length,7);
    assert.equal(new Set(requests).size,7);
    await large.evaluate(()=>{
      const pre=el("pre");pre.append(el("code","a\nb"));
      magnify(pre,"ログ");
    });
    const reader=large.locator("dialog.reader-dialog");
    assert.equal(await reader.locator(".reader-line").count(),2);
    await reader.getByText("折り返し",{exact:true}).click();
    assert(await reader.locator(".reader-wrap").count());
    await reader.getByText("閉じる",{exact:true}).click();
    await large.close();
    // The article collection overlaps the integer collection and also
    // contains a calculation. Filter within the card as well as between cards.
    const mixed = await browser.newPage({
      viewport: { width: 320, height: 900 },
    });
    mixed.setDefaultTimeout(6000);
    mixed.on("dialog", (d) => d.accept());
    // Configured labels and question categories use the same
    // case-insensitive matching as the advanced filters.
    await mixed.route(url, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll("計算", "Math");
      await route.fulfill({ response, body });
    });
    await mixed.route("**/questions.json", async (route) => {
      const questions = await (await route.fetch()).json();
      questions[0].categories = ["math", "MATH"];
      questions[1].categories = ["MaTh"];
      questions[0].articles = [{ slug: "numbers" }];
      await route.fulfill({ json: questions });
    });
    await mixed.goto(url);
    const category = mixed.locator("#category-picks input");
    await mixed.locator("#library").waitFor();
    await mixed.click("#explore > summary");
    assert.deepEqual(
      await mixed.locator(".category-options span").allTextContents(),
      ["すべて", "Math", "整数"],
    );
    await category.first().focus();
    await mixed.keyboard.press("ArrowRight");
    await mixed.locator("#mix").waitFor();
    assert.deepEqual(
      await mixed.locator(".set:visible .set-count").allTextContents(),
      ["2 問", "1 問"],
    );
    // Both guide entry points must honor the category within the article book.
    const guide = mixed.locator(".guide-content details").first();
    await guide.locator("summary").first().click();
    await guide.getByRole("button", {name:/初級から始める/}).click();
    assert.deepEqual(await mixed.evaluate(()=>round.map(q=>q.id).sort()), ["demo-add","demo-multiply"]);
    await mixed.click("#home");
    await guide.locator("summary").first().click();
    await guide.locator(".study-tree > li > ol > li").nth(1).getByRole("button",{name:"初級 0/1"}).click();
    assert.deepEqual(await mixed.evaluate(()=>round.map(q=>q.id)), ["demo-add"]);
    await mixed.click("#home");
    await mixed.check("#library .counts [value=custom]");
    await mixed.fill("#set-n", "3");
    assert(await mixed.isDisabled("#mix-start"));
    await mixed.fill("#set-n", "2");
    await mixed.click("#mix-start");
    const ids = await mixed.evaluate(() => round.map((q) => q.id));
    assert.deepEqual([...ids].sort(), ["demo-add", "demo-multiply"]);
    await mixed.reload();
    await mixed.locator("#quiz").waitFor();
    assert.deepEqual(await mixed.evaluate(() => round.map((q) => q.id)), ids);
    await mixed.goBack();
    if (await mixed.isVisible("#explore:not([open])")) await mixed.click("#explore > summary");
    await mixed.locator("#mix").waitFor();
    assert(await category.nth(1).isChecked());
    assert.equal(await mixed.inputValue("#set-n"), "2");
    await mixed.check("#library .counts [value=all]");
    await mixed.locator(".set:visible").last().click();
    assert.deepEqual(await mixed.evaluate(() => round.map((q) => q.id)), [
      "demo-add",
    ]);
    await mixed.click("#home");
    await mixed
      .locator(".category-options label")
      .filter({ hasText: "整数" })
      .click();
    await mixed.click("#mix-start");
    assert.deepEqual(
      await mixed.evaluate(() => round.map((q) => q.number).sort()),
      [3, 4],
    );
    await mixed.click("#home");
    await mixed
      .locator(".category-options label")
      .filter({ hasText: "すべて" })
      .click();
    assert.equal(await mixed.locator(".set:visible").count(), 3);
    assert.equal(await mixed.isVisible("#mix"), false);
    assert(
      await mixed.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await mixed.close();

    for (const width of [390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(6000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", (d) => d.accept());
      await p.goto(url);
      const cards = p.locator("#sets .set");
      await p.locator("#library").waitFor();
      await p.click("#explore > summary");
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
      const size = (value) =>
        p.locator("#library input[value='" + value + "']");
      assert.deepEqual(
        await p.locator("#library .counts span").allTextContents(),
        ["10問", "20問", "50問", "全問", "指定"],
      );
      assert(await size("10").isChecked());
      assert(
        await p.evaluate(
          () =>
            document.getElementById("custom").getBoundingClientRect().bottom <=
            document.getElementById("sets").getBoundingClientRect().top,
        ),
      );
      assert.equal(
        await cards.first().locator(".set-action b").innerText(),
        "2問を解く",
      );
      const learning = p.locator("#learning");
      const summary = learning.locator("summary");
      const checkPlacement = async (container, next) => {
        const count = await p.locator(container + " .counts").boundingBox();
        const panel = await learning.boundingBox();
        const below = await p.locator(next).boundingBox();
        assert(count.y + count.height <= panel.y);
        assert(panel.y + panel.height <= below.y);
      };
      await checkPlacement("#library", "#sets");
      assert(!(await p.isVisible("#mode")));
      await summary.press("Enter");
      await p.check("#retrieval");
      await checkPlacement("#library", "#sets");
      await p.click("#custom");
      await checkPlacement("#filters", "#category");
      assert(await p.isChecked("#retrieval"));
      await p.uncheck("#retrieval");
      await summary.press("Enter");
      await p.click("#home");
      assert(!(await p.isChecked("#retrieval")));
      await checkPlacement("#library", "#sets");
      await size("custom").check();
      for (const value of ["", "0", "1.5", "3"]) {
        await p.fill("#set-n", value);
        assert(await cards.first().isDisabled());
      }
      await p.fill("#set-n", "1");
      await cards.first().click();
      assert.match(await p.innerText("#quiz"), /問題 1 \/ 1/);
      await p.click("#home");
      await size("all").check();
      await p.click("#custom");
      assert(await p.isChecked("#filters input[value='10']"));
      await p.selectOption("#category", "整数");
      await p.check("#filters input[value=custom]");
      await p.fill("#n", "1");
      await p.click("#start");
      assert.match(await p.innerText("#quiz"), /問題 1 \/ 1/);
      await p.click("#home");
      await cards.first().press("Enter");
      for (const [index, answer] of ["6", "12 個"].entries()) {
        assert.equal(await p.textContent("#quiz .set-title"), "計算の練習");
        assert.match(
          await p.textContent(".question-meta .muted"),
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
      assert.equal(await p.textContent("#quiz .set-title"), "計算の練習");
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
      assert.match(await p.textContent(".question-meta .muted"), /#3$/);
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
