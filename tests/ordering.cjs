// Serve the default demo at URL. Exercise the actual browser / Wasm boundary.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
const messages = {kind:"sequence",actors:["端末","受付"],rows:["端末 -> 受付: □","受付 -> 端末: 応答","端末 -> 受付: □"]};
const templates = {
  state: ["操作 | 値", "前 | 1", "後 | □"],
  table: ["名前 | 値", "x | □"],
  tree: ["- root", "-- □"],
  graph: ["A + B -> □ | 共有"],
  array: ["0 | □ | 最初"],
};
const examples = [
  {type: "ordering", answers: ["c","a","b"]},
  {type: "ordering", answers: ["a","b","c"], diagram:{kind:"sequence",actors:["端末","受付"]},
    choices:["a","b","c"].map(id => ({id,text:"<p>"+id+"</p>",from:id==="b"?"受付":"端末",explanation:id}))},
  {type:"fill", answers:["c","a"],diagram:messages},
  {type:"fill", answers:["b"],diagram:{...messages,rows:messages.rows.slice(0,2)}},
  {type:"ordering",pick:2,answers:["c","b"]},
  ...Object.entries(templates).map(([kind,rows]) =>
    ({type:"fill", answers:["b"],diagram:{kind,rows,title:"練習"}})),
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
        if (spec.type==="fill") {
          assert.match(await p.locator(".answer-plan .slot").first().innerText(),/1 · [bc]/);
        }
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
      await start(2);
      assert.equal(await p.locator(".slot").count(),2);
      await pick("a"); await pick("c"); await pick("b");
      assert.equal(await order(),"ac");
      await grade.click();
      assert.match(await p.locator(".feedback .slot").first().innerText(),/1 · c/);
      await start(3);
      await pick("a"); await pick("b");
      assert.equal(await order(),"b");
      for (const [pair,why] of [["ab","不要"],["bc","位置違い"]]) {
        await start(4);
        assert.match(await p.locator("#quiz").innerText(),/3 個から必要な 2 個/);
        await pick(pair[0]);
        assert.ok(await grade.isDisabled());
        await pick(pair[1]);
        await pick(pair==="ab"?"c":"a");
        assert.equal(await order(),pair);
        await grade.click();
        const comparison = await p.locator(".order-comparison").innerText();
        assert.ok(comparison.includes(why));
        assert.equal(comparison.includes("未選択"),pair==="ab");
        assert.equal(await p.evaluate(()=>events.at(-1).exercise),"並べ替え・候補選別");
      }
      await p.evaluate(() => {
        document.getElementById("retrieval").checked = true;
        start({filter:{ids:["steps-2"]}});
      });
      assert.equal(await p.locator(".option").count(),0);
      assert.equal(await p.locator("#quiz .slot").count(),2);
      await p.getByText("選択肢を表示する",{exact:true}).click();
      assert.equal(await p.locator("#quiz .slot").count(),2);
      await pick("a"); await pick("c"); await grade.click();
      await p.getByText("解説を隠して思い出す",{exact:true}).click();
      assert.equal(await p.locator(".recall .slot:not(.filled)").count(),2);
      assert.deepEqual(errors,[]);
      console.log(engine.name(),examples.length,"forms OK");
    } finally { await browser.close(); }
  }
})().catch(e => {console.error(e);process.exitCode=1});
