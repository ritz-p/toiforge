const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.goto(process.env.URL);
    await p.waitForFunction(() => typeof bank !== "undefined" && bank?.length && !$("home").disabled);
    assert.equal(await p.evaluate(() => {
      const old = byId;
      try {
        byId = new Map(["a1","a2","a3","b1","c1"].map(id => [id,{id,concept_id:id[0]}]));
        const seq = conceptOrder([...byId.keys()],5);
        return seq.length === 5 && seq.every((v,i)=> !i || v[0] !== seq[i-1][0]);
      } finally { byId=old; }
    }),true);
    const ids = await p.evaluate(() => {
      const ids = bank.slice(0,3).map(q=>q.id);
      assessment([[ids[0],ids[1]],[ids[2]]],"test",{n:2});
      $("assess-start").click();
      return [conceptOrder(ids,3),round.map(q=>q.id),ids[2]];
    });
    assert.equal(new Set(ids[0]).size,3);
    assert.equal(ids[1].length,2);
    assert.ok(ids[1].includes(ids[2]));
    for (let i=0;i<2;i++) {
      if (i) await p.reload();
      await p.waitForSelector("#quiz .prompt");
      assert.equal(await p.locator("#quiz .feedback").count(),0);
      const reveal = p.getByText("選択肢を表示する",{exact:true});
      if (await reveal.isVisible()) await reveal.click();
      await p.locator("#quiz .option").first().click();
      await p.locator("#quiz .primary").last().click();
    }
    await p.locator(".test-review summary").click();
    assert.equal(await p.locator(".test-review button").count(),2);
    await p.locator(".test-review button").first().click();
    await p.waitForSelector("#quiz .feedback");
    assert.equal(await p.evaluate(()=>events.length),2);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
