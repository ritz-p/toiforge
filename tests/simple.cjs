// Local example/links.toml with account_sync, served by tests/local.sh.
const assert = require("node:assert/strict");
const {chromium, firefox} = require("playwright");
const url = process.env.URL;
assert.ok(["127.0.0.1","localhost"].includes(new URL(url).hostname));
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      for (const width of [320,1280]) {
        const p = await browser.newPage({viewport:{width,height:844},
          colorScheme:width===320?"dark":"light",reducedMotion:"reduce"});
        p.setDefaultTimeout(7000);
        const errors=[];
        p.on("pageerror",e=>errors.push(e.message));
        p.on("dialog",d=>d.accept());
        const fits = async () => assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await p.goto(url);
        await p.waitForSelector("#library");
        assert.equal(await p.locator('#library input[type=search]:visible').count(),1);
        assert.equal(await p.isVisible("#custom"),false);
        assert((await p.locator(".set").first().boundingBox()).y < 844);
        await fits();
        await p.fill("#find","＃１");
        await p.waitForSelector("#found button.link");
        assert(!await p.isVisible("#sets"));
        await p.keyboard.press("Escape");
        assert.equal(await p.locator(".set:visible").count(),1);
        assert(await p.isHidden("#found"));
        assert.equal(await p.inputValue("#find"),"＃１");
        await p.keyboard.press("Enter");
        await p.click("#found .show-shelf");
        assert.equal(await p.locator(".set:visible").count(),1);
        await p.click(".book-card:visible .browse");
        await p.waitForSelector(".contents-list");
        assert.equal(await p.locator(".contents-list details:visible").count(),1);
        assert.match(await p.innerText(".subset"),/1問/);
        await p.goBack();
        await p.waitForSelector(".set:visible");
        assert.equal(await p.inputValue("#find"),"＃１");
        await p.click("#clear-shelf");
        assert.equal(await p.inputValue("#find"),"");
        assert.equal(await p.locator(".set:visible").count(),2);
        await p.locator("#explore > summary").press("Enter");
        assert(await p.isVisible("#custom"));
        await p.locator("#explore > summary").press("Enter");
        await p.locator(".set").first().press("Enter");
        await p.waitForSelector("#quiz .option");
        assert(!await p.isVisible(".question-meta"));
        await p.locator(".question-info > summary").press("Enter");
        assert(await p.isVisible(".question-meta"));
        const wrong=await p.evaluate(()=>round[0].choices.findIndex(c=>!round[0].answers.includes(c.id)));
        await p.locator(".option").nth(wrong).click();
        await p.getByRole("button",{name:"答え合わせ",exact:true}).click();
        await p.waitForSelector(".key-answers .mistaken");
        assert.equal(await p.locator(".key-answers .correct-detail").count(),1);
        assert.equal(await p.locator(".choice-notes[open]").count(),0);
        assert(await p.isVisible(".feedback > .pinned-review ~ h2"));
        await fits();
        await p.click("#home");
        await p.click("#resume-round button");
        assert.deepEqual(await p.evaluate(()=>round.slice(pos).map(q=>q.number)),[2]);
        await p.click("#records");
        await p.waitForSelector("#history .item");
        assert(!await p.isVisible("#account-sync"));
        await p.click("#preferences");
        await p.waitForSelector("#account-sync");
        await p.click("#preferences");
        await p.goBack();
        await p.waitForSelector("#history .item");
        await fits();
        assert.deepEqual(errors,[]);
        await p.close();
      }
      console.log(engine.name(),"compact library, search, feedback, continuation and settings OK");
    } finally { await browser.close(); }
  }
})().catch(err=>{ console.error(err); process.exitCode=1; });
