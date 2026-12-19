const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      await page.goto(process.env.URL);
      await page.waitForSelector("#today button");
      assert.deepEqual(await page.evaluate(()=>{
        const q=bank[0];
        q.concept_id="alpha";
        q.type="single";
        q.choices=[{id:"a",text:"A"},{id:"b",text:"B",confused_with:"beta"}];
        q.answers=["a"];
        historyData[q.id]={version:q.version,last:42};
        function attempt(correct=false) {
          events.push({id:q.id,version:q.version,selected_ids:[correct?"a":"b"],correct});
          return confusions().get("alpha")?.other || "";
        }
        const results=[attempt(),attempt(),attempt(true),attempt(true)];
        q.type="matching";
        q.items=["A","B"];
        q.answers=["a","b"];
        q.choices[0].concept_id="a";
        q.choices[1].concept_id="b";
        events=[];
        for (const at of [1,2]) events.push({id:q.id,version:q.version,at,selected_ids:["b","a"]});
        results.push(confusions().size);
        q.items=["A1","A2","B"];
        q.answers=["a","a2","b"];
        q.choices.push({id:"a2",text:"A2",concept_id:"a"});
        for (const selected_ids of [["b","a","a2"],["a2","b","a"]]) {
          events=[];
          for (const at of [1,2]) {
            events.push({id:q.id,version:q.version,at,selected_ids});
            results.push(confusions().get("a")?.other || "");
          }
        }
        const view=document.createElement("div");
        view.id="demo";
        view.append(sequenceFigure("x","y",[[0,"x","y","one"],[1,"y","x","two"]]));
        document.body.append(view);
        readingTools(view);
        return results;
      }),["","beta","beta","",2,"","b","","b"]);
      const visible=page.locator("#demo li:visible");
      assert.equal(await visible.count(),2);
      for (const [label,n] of [["1手順ずつ見る",1],["次の手順",2],["前の手順",1],["全体を表示",2]]) {
        await page.locator("#demo").getByText(label,{exact:true}).click();
        assert.equal(await visible.count(),n);
      }
    } finally { await browser.close(); }
  }
})().catch(err=>{console.error(err); process.exitCode=1;});
