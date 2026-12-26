// Serve a split catalog (more than 256 questions) on loopback.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const origin = new URL(process.env.URL).origin;
assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
(async()=>{
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.goto(origin);
    await p.getByText("オフライン学習",{exact:true}).click();
    await p.getByText("教材を端末に保存・更新",{exact:true}).click();
    await p.waitForFunction(()=>navigator.serviceWorker.controller &&
      document.body.innerText.includes("保存しました。オフライン"),null,{timeout:90000});
    const [n,version,id] = await p.evaluate(()=>{
      const q = bank.find(q=>q.variants?.length);
      return [q.number,q.version,q.variants[0].id];
    });
    await p.context().setOffline(true);
    const link = origin + "/questions/" + n + "?version=" + version + "&variant=" + encodeURIComponent(id);
    await p.goto(link);
    await p.waitForSelector("#quiz .prompt");
    assert.equal(await p.evaluate(()=>round[0].variant_id), id);
    await assert.rejects(p.goto(link+"&private=1"));
    console.log("Saved pattern loads offline, unknown parameters bypass fallback");
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
