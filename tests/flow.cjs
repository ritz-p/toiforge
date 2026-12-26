// Build example/links.toml and serve with clean URLs.
const {chromium, firefox} = require("playwright");
const assert = require("node:assert/strict");
const url = new URL("/", process.env.URL).href;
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
      // Removing the last selection must replace the saved selection with [].
      await fresh.click(".option");
      await fresh.click(".option");
      assert.deepEqual(await fresh.evaluate(()=>readStudy("round").selected), []);
      await fresh.goto(url);
      await fresh.click("#resume-round button");
      await fresh.waitForSelector(".option");
      assert.equal(await fresh.locator(".option[aria-pressed=true]").count(), 0);
      await fresh.goto(url);
      await fresh.locator(".set").first().click();
      await fresh.click(".option");
      const other = await context.newPage();
      await other.goto(url);
      await other.click("#resume-round button");
      // Many transfers must neither reactivate the original tab nor revoke the current one.
      await other.evaluate(()=>{
        for (let i=0;i<10;i++) takeRound({id:"other-"+i});
        if (!ownsRound(session)) throw Error("current tab lost ownership");
      });
      await other.click("#quiz .primary");
      await other.waitForSelector(".feedback");
      await fresh.click("#quiz .primary");
      assert.match(await fresh.locator("#notice").textContent(), /別のタブ/);
      await fresh.goto(url);
      assert.equal(await other.evaluate(()=>readStudy("round").grades.length), 1);
      assert.equal(await other.evaluate(()=>JSON.parse(localStorage.getItem(key)).events.length), 3);
      await other.close();
      await fresh.waitForSelector("#resume-round");
      fresh.once("dialog",d=>d.accept());
      await fresh.getByRole("button",{name:"取り消す"}).click();
      await fresh.evaluate(()=>sessionStorage.setItem("toideck:temporary","1"));
      await fresh.goto(url);
      await fresh.waitForSelector("#library");
      assert.equal(await fresh.locator("#study-shelf .continue-book").count(),0);
      await fresh.locator(".set").first().click();
      await fresh.waitForSelector(".option");
      assert.equal(await fresh.evaluate(()=>localStorage.getItem(localStudyKey(key,"round"))),null);
      // A guest home tab was opened before the other tab graded question 1.
      const guest = await browser.newContext();
      guest.setDefaultTimeout(8000);
      const a = await guest.newPage();
      await a.goto(url);
      await a.locator(".set").first().click();
      await a.click(".option");
      const b = await guest.newPage();
      await b.goto(url);
      await b.waitForSelector("#resume-round");
      await a.click("#quiz .primary");
      await a.waitForSelector(".feedback");
      await b.click("#resume-round button");
      await b.getByRole("button",{name:"2問目から再開"}).click();
      await b.click(".option");
      await b.click("#quiz .primary");
      await b.waitForSelector(".feedback");
      assert.deepEqual(await b.evaluate(()=>JSON.parse(localStorage.getItem(key)).events.map(e=>e.id)),
        await b.evaluate(()=>round.map(q=>q.id)));
      await guest.close();
      // Model adding a related item to a graded single-question round.
      const more = await browser.newPage();
      await more.goto(url+"questions/1");
      await more.click(".option");
      await more.click("#quiz .primary");
      await more.waitForSelector(".feedback");
      await more.evaluate(()=>{
        const extra = deal({filter:{ids:[bank[1].id]},shuffle:false})[0];
        session.saved.push(saveItem(extra));
        round = resumeItems(session.saved);
        saveSessions();
      });
      assert.deepEqual(await more.evaluate(()=>[readStudy("round").saved.length,
        readStudy("round").grades.length]),[2,1]);
      await more.close();
      const legacy = await browser.newPage();
      await legacy.goto(url);
      await legacy.locator(".set").first().click();
      await legacy.click(".option");
      await legacy.evaluate(()=>{
        delete session.owner;
        writeStudy("owners", null);
        writeStudy("round", session);
        sessionStorage.setItem(roundsKey,JSON.stringify([...sessions]));
        playing = false; // Leave the old snapshot intact across reload.
      });
      await legacy.reload();
      await legacy.waitForSelector(".option[aria-pressed=true]");
      assert(await legacy.evaluate(()=>!!session.owner && ownsRound(session)));
      await legacy.click("#quiz .primary");
      await legacy.waitForSelector(".feedback");
      await legacy.close();
      assert.deepEqual(errors,[]);
      console.log(engine.name(), "courses, pins, resume and variant links OK");
    } finally { await browser.close(); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
