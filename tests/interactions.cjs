// Run against the demo build with URL set to the local server.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
const examples = [
  {type:"spot_error", answers:["b"], diagram:{kind:"sequence", actors:["A","B"],
    rows:["A -> B: □","B -> A: □","A -> B: □"]}},
  {type:"matching", bidirectional:true, items:["甲","乙","丙"], answers:["c","a","b"]},
  {type:"next_step", situation:"<p>変更あり</p>", answers:["c"]},
  {type:"repair", situation:"<p>修正対象</p>", answers:["b"]},
  {type:"grouping", items:["1","2","3","4"], answers:["a","b","a","c"]},
  {type:"hotspot", answers:["c"], diagram:{kind:"tree",title:"分岐",rows:["- □","-- □","-- □"]}},
  {type:"staged", stages:["出発","左側","右側"], answers:["b","f"],
    choices:[..."abcdef"].map((id,i)=>({id,text:id,explanation:id,stage:1+Math.floor(i/2),next:[2,3][i]}))},
];

examples.push({type:"line_select",source:"spec:\n  env: <b>\n\n  port: 10\n  count: 2\n",answers:["b"],
  choices:[2,4,5].map((line,i)=>({line,id:"abc"[i],text:"項目"+i,explanation:"理由"}))});
examples.push({type:"log_diagnosis",source:"start\n  <main> connection refused",evidence:[2],answers:["a"]});
examples.push({type:"spot_error", answers:["a"], diagram:{kind:"graph",title:"経路",rows:["□ -> □ | □"]}});

(async () => {
  for (const engine of [chromium, firefox]) {
    const b = await engine.launch();
    try {
      const p = await b.newPage({viewport:{width:320,height:760}});
      const errors = [];
      p.on("pageerror", e => errors.push(e.message));
      p.setDefaultTimeout(5000);
      await p.route("**/questions.json", async r => {
        const [q] = await (await r.fetch()).json();
        await r.fulfill({json:examples.map((x,i) => ({
          ...q, id:"case-"+i, number:i+1, variants:[], question:"<p>例</p>",
          choices:["a","b","c"].map(id => ({id,text:"<p>"+id+"</p>",explanation:"理由 "+id})),
          ...x,
          concept_id:"topic-"+i,
          ...(i===1 ? {choices:[..."abc"].map((id,k)=>({id,text:id,concept_id:"topic-"+[2,3,0][k],formal:"用語"+id,explanation:"理由 "+id}))} : {})
        }))});
      });
      await p.goto(process.env.URL);
      await p.waitForFunction(() => typeof bank !== "undefined" && bank?.length && typeof window.toiforge === "function");
      const begin = i => p.evaluate(i => start({filter:{ids:["case-"+i]}}),i);
      const grade = p.getByRole("button",{name:"答え合わせ",exact:true});
      const result = async correct => {
        await grade.click();
        assert.equal(await p.locator(".feedback h2").innerText(),correct?"正解！":"不正解");
        assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth+1));
      };
      await begin(examples.length - 1);
      assert.equal(await p.getByRole("button",{name:/ · [abc]/}).count(),3);
      await p.locator(".target").first().click();
      await result(true);
      assert.match(await p.evaluate(() => analysisPanel(call("stats",{events})).textContent),/誤り箇所の特定/);
      assert.deepEqual(await p.evaluate(() => [events.at(-1).layout,events.at(-1).retrieval]),["vertical",false]);
      await p.getByText("解説を隠して思い出す",{exact:true}).click();
      await p.getByText("答えを確認する",{exact:true}).click();
      assert.match(await p.locator(".recall").innerText(),/1 番目/);
      await begin(0);
      await p.locator(".target").first().click();
      await p.locator(".arrow").nth(1).click();
      await p.reload();
      assert.match(await p.locator('.target[aria-pressed=true]').innerText(),/b/);
      await result(true);
      await begin(0);
      await p.locator(".target").last().press("Space");
      await result(false);
      await begin(1);
      const fields = p.locator(".pair-fields select");
      await fields.nth(1).selectOption("a");
      await p.reload();
      assert.equal(await fields.nth(1).inputValue(),"a");
      assert.ok(await fields.first().locator('[value="a"]').isDisabled());
      await fields.first().selectOption("c");
      assert.ok(await grade.isDisabled());
      await fields.last().selectOption("b");
      await result(true);
      await begin(1);
      await p.reload();
      assert.equal(await fields.first().locator('[value="c"]').textContent(),"甲");
      assert.equal(await p.locator(".pair-fields label span").first().innerText(),"c");
      for (const [i,id] of ["b","a","c"].entries()) await fields.nth(i).selectOption(id);
      await result(false);
      assert.equal(await p.locator("dd.wrong").count(),2);
      assert.equal(await p.locator(".pair-note").count(),3);
      assert.match(await p.locator(".pair-note").first().innerText(),/「b」[\s\S]*理由 c/);
      assert.ok(await p.evaluate(() => events.at(-1).flipped));
      assert.deepEqual(await p.evaluate(() => parseBackup(backup()).events.at(-1).pair_marks),[false,true,false]);
      await begin(1);
      for (const [i,id] of ["b","a","c"].entries()) await fields.nth(i).selectOption(id);
      await result(false);
      assert.deepEqual(await p.evaluate(() => pairProgress(round[pos]).map(r=>r.weak)),[true,false,true]);
      assert.deepEqual(await p.evaluate(() => {
        const topics = conceptProgress(recentAnswers());
        return [topics.get("topic-3").weak,topics.get("topic-2").practice,topics.has("topic-1")];
      }),[true,true,false]);
      await begin(1);
      await p.reload();
      await fields.first().waitFor();
      assert.deepEqual(await p.locator(".pair-fields label span").allTextContents(),["c","用語a","b"]);
      await begin(2);
      assert.match(await p.locator(".situation").innerText(),/変更あり/);
      const choose = async id => p.locator(".option").nth(await p.evaluate(
        id => round[pos].choices.findIndex(c => c.id === id), id)).click();
      await choose("a");
      await choose("c");
      await result(true);
      await p.reload();
      await p.waitForSelector(".feedback");
      assert.equal(await p.locator(".feedback h2").innerText(),"正解！");
      await begin(3);
      await choose("b");
      await p.reload();
      assert.match(await p.locator(".revision").innerText(),/b/);
      await choose("a");
      await result(false);
      assert.equal(await p.locator(".revision").count(),0);
      await begin(4);
      for (const [i,id] of ["a","b","a"].entries()) await fields.nth(i).selectOption(id);
      await p.reload();
      await fields.nth(3).selectOption("c");
      await result(true);
      await p.reload();
      await p.waitForSelector(".feedback");
      assert.equal(await p.locator("dd.right").count(),4);
      await begin(5);
      await p.locator(".visual-tree .target").last().press("Enter");
      await result(true);
      assert.equal(await p.locator(".visual-tree .target.good").count(),1);
      await begin(6);
      const step = id => p.locator(".stage-view .option").filter({hasText:new RegExp(id+"$")}).click();
      await step("a");
      assert.ok(await grade.isDisabled());
      await p.reload();
      assert.equal(await p.locator(".stage-view h3").innerText(),"左側");
      await p.getByText("1つ戻す",{exact:true}).click();
      await step("b");
      await step("f");
      await result(true);
      await begin(6);
      await step("a");
      await step("c");
      await result(false);
      await p.reload();
      await p.waitForSelector(".feedback");
      assert.equal(await p.locator(".feedback ol").count(),2);
      await begin(7);
      assert.equal(await p.locator(".source-row").count(),5);
      assert.equal(await p.locator(".source-view button code").first().textContent(),"  env: <b>");
      await p.getByRole("button",{name:/4行目/}).press("Enter");
      await p.reload();
      await p.waitForSelector(".source-row[aria-pressed=true]");
      await result(true);
      assert.equal(await p.evaluate(()=>events.at(-1).exercise),"行の直接選択");
      await begin(8);
      assert.equal(await p.locator(".source-row.evidence").count(),0);
      assert.equal(await p.locator(".source-row main").count(),0);
      await p.locator(".option").filter({hasText:/b$/}).click();
      await result(false);
      await p.reload();
      await p.waitForSelector(".feedback .evidence");
      assert.equal(await p.locator(".prompt .evidence code").textContent(),"  <main> connection refused");
      assert.equal(await p.evaluate(()=>events.at(-1).exercise),"ログ診断");
      await p.getByText("解説を隠して思い出す",{exact:true}).click();
      assert.equal(await p.locator(".prompt .evidence").count(),0);
      await p.getByText("答えを確認する",{exact:true}).click();
      assert.equal(await p.locator(".prompt .evidence").count(),1);
      for (const id of ["case-7", "case-8"]) {
        await p.evaluate(id => browseBook({title:"例", ids:[id]}, id), id);
        await p.waitForSelector("#book .source-view");
        assert.equal(await p.locator("#book .source-row").count(), id==="case-7" ? 5 : 2);
        assert.equal(await p.locator("#book .source-view button, #book .evidence").count(),0);
      }
      assert.deepEqual(errors,[]);
      console.log(engine.name(), "interactions OK");
    } finally { await b.close(); }
  }
})().catch(e => {console.error(e); process.exitCode=1;});
