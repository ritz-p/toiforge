// Serve the default demo at URL. Exercise the actual browser / Wasm boundary.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
const examples = [
  {type: "ordering", answers: ["c","a","b"]},
  {type: "ordering", answers: ["a","b","c"], diagram:{kind:"sequence",actors:["端末","受付"]},
    choices:["a","b","c"].map(id => ({id,text:"<p>"+id+"</p>",from:id==="b"?"受付":"端末",explanation:id}))},
];

(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const p = await browser.newPage({viewport:{width:320,height:850}});
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      p.setDefaultTimeout(6000);
      await p.route("**/questions.json", async route => {
        const [q] = await (await route.fetch()).json();
        await route.fulfill({ json: examples.map((spec,i) => ({
          ...q, id:"steps-"+i, number:i+1, question:"<p>順番は？</p>", variants:[],
          choices:["a","b","c"].map(id => ({id,text:"<p>"+id+"</p>",explanation:"理由 "+id})),
          explanation:"解説", ...spec
        })) });
      });
      const start = async i => {
        await p.goto("about:blank");
        await p.goto(process.env.URL);
        await p.waitForFunction(() => typeof bank !== "undefined" && bank?.length && typeof window.toiforge === "function");
        await p.evaluate(i => start({filter:{ids:["steps-"+i]}}),i);
        await p.waitForSelector(".option");
      };
      const choice = async id => p.locator(".option").nth(await p.evaluate(id =>
        round[pos].choices.findIndex(c=>c.id===id),id));
      const pick = async id => (await choice(id)).click();
      const grade = p.getByRole("button",{name:"答え合わせ",exact:true});
      const order = () => p.evaluate(()=>session.selected.join(""));
      await start(0);
      await pick("b");await pick("a");await pick("b");
      assert.equal(await order(),"a");
      await pick("c");
      await p.reload();
      await p.waitForSelector(".answer-plan");
      assert.equal(await order(),"ac");
      assert.ok(await grade.isDisabled());
      await (await choice("c")).press("ArrowUp");
      assert.equal(await order(),"ca");
      await p.getByText("1つ戻す",{exact:true}).click();
      assert.equal(await order(),"c");
      await p.getByText("やり直す",{exact:true}).click();
      for (const id of "acb") await pick(id);
      await grade.click();
      assert.match(await p.locator(".order-comparison").innerText(),/最初の違いは 1 番目/);
      assert.equal(await p.locator(".feedback h2").innerText(),"不正解");
      await p.reload();
      await p.waitForSelector(".feedback");
      assert.equal(await p.evaluate(()=>events.length),1);
      assert.match(await p.evaluate(()=>analysisPanel(call("stats",{events})).textContent),/並べ替え/);
      for (const [i,spec] of examples.entries()) {
        await start(i);
        for (const id of spec.answers) await pick(id);
        assert.equal(await p.locator(".feedback").count(),0);
        await grade.click();
        assert.equal(await p.locator(".feedback h2").innerText(),"正解！");
        assert.ok(await p.evaluate(()=>document.body.scrollWidth <= innerWidth));
      }
      await start(1);
      await pick("b");
      assert.equal(await p.locator(".answer-plan .incoming b").innerText(),"b");
      assert.equal(await p.locator(".answer-plan figcaption span").first().innerText(),"端末");
      await pick("a"); await pick("c"); await grade.click();
      assert.equal(await p.locator(".feedback .sequence li").first().innerText().then(t=>t.endsWith("a")),true);
      assert.deepEqual(errors,[]);
      console.log(engine.name(),examples.length,"forms OK");
    } finally { await browser.close(); }
  }
})().catch(e => {console.error(e);process.exitCode=1});
