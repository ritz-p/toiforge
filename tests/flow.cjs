// Build example/links.toml and serve with clean URLs.
const {chromium, firefox} = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.URL;
assert.ok(["localhost","127.0.0.1"].includes(new URL(url).hostname));
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({viewport:{width:320,height:820}});
      context.setDefaultTimeout(7000);
      const errors = [];
      context.on("page", p => p.on("pageerror", e => errors.push(e.message)));
      const p = await context.newPage();
      await p.goto(url);
      await p.click(".courses > summary");
      await p.click("[data-course] > summary");
      await p.click("[data-course] li:first-child button");
      await p.click(".pin-book");
      await p.click("#home");
      await p.waitForSelector("#study-shelf .continue-book button");
      await p.locator(".set").first().click();
      await p.waitForSelector(".option");
      assert.equal(await p.title(), "問題 #1 | ToiForge Demo");
      await p.click(".option");
      await p.click("#quiz .primary");
      await p.waitForSelector(".feedback");
      assert.match(await p.title(), /足し算/);
      await p.click("#quiz .primary");
      await p.click(".option");
      const selected = await p.locator(".option[aria-pressed=true]").innerText();
      await p.close();
      const fresh = await context.newPage();
      await fresh.goto(url);
      await fresh.waitForSelector("#study-shelf .continue-book button");
      await fresh.getByRole("button", {name:"2問目から再開"}).click();
      assert.equal(await fresh.locator(".option[aria-pressed=true]").innerText(), selected);
      assert.equal(await fresh.evaluate(()=>events.length), 1);
      await fresh.click("#quiz .primary");
      await fresh.waitForSelector(".feedback");
      await fresh.goto(url);
      await fresh.waitForSelector("#library");
      assert.equal(await fresh.locator("#resume-round").count(), 0);
      assert.match(await fresh.locator("[data-course] > summary").textContent(), /2 \/ 4/);
      await fresh.goto(url+"questions/1?version=1&variant=shopping");
      await fresh.waitForSelector(".option");
      assert.match(await fresh.locator("#quiz .prompt").innerText(), /バス/);
      await fresh.evaluate(()=>Object.defineProperty(navigator,"clipboard",{
        value:{writeText:async text=>{window.copied=text;}}
      }));
      await fresh.click(".question-info > summary");
      await fresh.getByText("このパターンのリンクをコピー").click();
      const link = await fresh.evaluate(()=>window.copied);
      assert.equal(link,"https://quiz.example.org/questions/1?version=1&variant=shopping");
      await fresh.getByText("誤りを報告").click();
      await fresh.getByRole("button", {name:"報告用の情報をコピー"}).click();
      const report = await fresh.evaluate(()=>window.copied);
      assert(report.includes(link));
      assert(!/selected|answers|correct|バス/.test(report));
      assert(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await fresh.goto(url+"questions/1?version=2&variant=shopping");
      await fresh.waitForSelector(".option");
      assert.match(await fresh.locator("#notice").textContent(), /パターン/);
      await fresh.evaluate(()=>sessionStorage.setItem("toideck:temporary","1"));
      await fresh.goto(url);
      await fresh.waitForSelector("#library");
      assert.equal(await fresh.locator("#study-shelf .continue-book").count(),0);
      await fresh.locator(".set").first().click();
      await fresh.waitForSelector(".option");
      assert.equal(await fresh.evaluate(()=>localStorage.getItem(localStudyKey(key,"round"))),null);
      assert.deepEqual(errors,[]);
      console.log(engine.name(), "courses, pins, resume and variant links OK");
    } finally { await browser.close(); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
