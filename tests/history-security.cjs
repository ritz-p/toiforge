// Run against a local build with URL set to its origin.
const {chromium, firefox} = require("playwright");
const assert = require("node:assert/strict");
async function run(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.URL);
    await page.waitForSelector("#today button");
    const result = await page.evaluate(() => {
      const r = {version:1, attempts:2, correct:1, streak:0, last:10, due:11, unrelated:"omit"};
      const a = {id:"demo-add", version:1, concept_id:"addition", format:"standard", exercise:"test",
        layout:"vertical", decoration:"plain", first:true, related:false, retrieval:false,
        at:10, duration_ms:5, correct:true, order:["a","b"], selected_ids:["a"], unrelated:"omit"};
      const snapshot = {schema:2, records:{q:r}, archived:[{id:"old",...r}], events:[a]};
      const parsed = parseBackup(JSON.stringify(snapshot));
      const rejects = patch => {
        try { parseBackup(JSON.stringify({...snapshot, ...patch})); return false; }
        catch { return true; }
      };
      return [
        !JSON.stringify(parsed).includes("omit"),
        parsed.events[0].exercise, parsed.events[0].selected_ids,
        parseBackup(JSON.stringify({...snapshot,schema:1})).records.q.correct,
        rejects({events:[{...a,exercise:{}}]}),
        rejects({events:[{...a,at:Number.MAX_SAFE_INTEGER}]}),
        rejects({events:[{...a,event_id:42}]}),
        rejects({records:{q:{...r,attempts:2**32}}}),
        rejects({archived:[{...r,id:""}]}),
      ];
    });
    assert.deepEqual(result,[true,"test",["a"],1,true,true,true,true,true]);
    await page.click("#preferences");
    const limited = await page.evaluate(async () => {
      const file = document.querySelector("#settings input[type=file]");
      let read = false, warning = "";
      const before = backup();
      window.alert = text => warning = text;
      Object.defineProperty(file,"files",{value:[{size:16*1024*1024+1,text:()=>{read=true;}}]});
      await file.onchange();
      return !read && warning.includes("16 MiB") && before === backup();
    });
    assert.ok(limited);
    console.log(engine.name(),"history import and field filtering OK");
  } finally { await browser.close(); }
}
(async()=>{ for (const engine of [chromium,firefox]) await run(engine); })()
  .catch(e=>{console.error(e);process.exitCode=1;});
