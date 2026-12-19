const {chromium, firefox} = require("playwright");
const assert = require("node:assert/strict");
const site = process.env.URL;
const click = (p, name) => p.getByRole("button", {name, exact:true}).click();
const count = p => p.evaluate(() => events.length);
const answer = p => p.evaluate(() => {
  const q = bank.find(q => q.type === "single");
  const item = deal({mode:"standard", shuffle:false, filter:{ids:[q.id]}})[0];
  started = performance.now();
  update(item, [item.choices[0].id]);
  showHistory();
});
const wait = p => p.locator("#account-sync").waitFor();
async function run(engine) {
  const browser = await engine.launch(), id = Date.now(), errors = [];
  async function device() {
    const context = await browser.newContext({viewport:{width:375,height:812}});
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", e => errors.push(e.message));
    p.on("dialog", d => d.accept());
    await p.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === site) return route.continue();
      if (!["accounts.google.com","github.com"].includes(url.hostname)) return route.abort();
      const params = url.searchParams, target = new URL(params.get("redirect_uri"));
      target.searchParams.set("state", params.get("state"));
      target.searchParams.set("code", id + "." + params.get("code_challenge"));
      return route.fulfill({status:302, headers:{location:target.href}});
    });
    await p.goto(site + "/history");
    await wait(p);
    return p;
  }
  async function auth(p, label) {
    await Promise.all([p.waitForEvent("load"), click(p,label)]);
    await p.getByText(/ログイン中/).first().waitFor();
    await wait(p);
  }
  try {
    const a = await device();
    await answer(a);
    assert.equal(await count(a),1);
    await a.evaluate(() => {
      localStorage.setItem("toideck:history:v1:old",JSON.stringify({dirty:true}));
      localStorage.setItem("toideck:history:v1:expired",JSON.stringify({dirty:true,savedAt:1}));
    });
    await auth(a,"Google でログイン");
    assert.ok(await a.evaluate(() => JSON.parse(localStorage.getItem("toideck:history:v1:old")).savedAt));
    assert.equal(await a.evaluate(() => localStorage.getItem("toideck:history:v1:expired")),null);
    assert.equal(await count(a),0);
    assert.equal(await a.evaluate(() => document.cookie.includes("toi_session")),false);
    await click(a,"ゲスト履歴を取り込む");
    await a.getByText("同期済み",{exact:true}).waitFor();
    await click(a,"ゲスト履歴を取り込む");
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),1);
    const saved = await a.evaluate(() => backup());
    await a.locator("#history input[type=file]").setInputFiles({
      name:"copy.json", mimeType:"application/json", buffer:Buffer.from(saved),
    });
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),1);
    const choiceSetting = await a.evaluate(() => {
      $("choiceShuffle").click();
      return $("choiceShuffle").checked;
    });
    assert.equal(await a.evaluate(() => sync.flush()),true);
    await a.route("**/api/session", async route => {
      const response = await route.fetch();
      await route.fulfill({response, json:{...await response.json(), recent:false}});
    });
    await a.reload();
    await wait(a);
    assert.equal(await a.getByRole("button",{name:"クラウド履歴を削除"}).count(),0);
    await a.unroute("**/api/session");
    await auth(a,"本人確認してGitHub を連携");
    assert.equal(await count(a),1);
    await auth(a,"GitHub を連携");
    assert.match(await a.locator("#account-sync h3").innerText(), /GitHub.*Google|Google.*GitHub/);
    const b = await device();
    await auth(b,"GitHub でログイン");
    assert.equal(await count(b),1);
    assert.equal(await b.evaluate(() => $("choiceShuffle").checked),choiceSetting);
    assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await click(a,"同期を停止");
    await answer(a);
    assert.equal(await a.evaluate(() => sync.flush()),false);
    await b.context().setOffline(true);
    await answer(b);
    assert.equal(await b.evaluate(() => sync.flush()),false);
    await b.context().setOffline(false);
    await b.getByText("同期済み",{exact:true}).waitFor();
    await click(a,"同期を再開");
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),3);
    await Promise.all([answer(a),answer(b)]);
    assert.deepEqual(await Promise.all([a,b].map(p => p.evaluate(() => sync.flush()))),[true,true]);
    await a.reload();
    await wait(a);
    assert.equal(await count(a),5);
    assert.equal(await a.evaluate(() => historyData[events[0].id].attempts),5);
    const tab = await a.context().newPage();
    await tab.goto(site + "/history");
    await wait(tab);
    let unblock, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const gate = new Promise(resolve => { unblock = resolve; });
    await a.route("**/api/history",async route => {
      entered();
      await gate;
      await route.continue();
    },{times:1});
    const pending = a.evaluate(() => sync.flush());
    await started;
    await Promise.all([answer(a),answer(tab)]);
    await a.waitForFunction(() => JSON.parse(localStorage.getItem(key)).events.length === 7);
    unblock();
    await pending;
    await Promise.all([a,tab].map(p => p.evaluate(() => sync.flush())));
    await a.reload();
    await wait(a);
    assert.equal(await count(a),7);
    await tab.close();
    await click(b,"同期を停止");
    await answer(b);
    await a.locator("#account-sync details:first-of-type summary").click();
    await auth(a,"本人確認してクラウド履歴を削除");
    await Promise.all([a.waitForEvent("load"),click(a,"クラウド履歴を削除")]);
    await wait(a);
    assert.equal(await count(a),0);
    await Promise.all([b.waitForEvent("load"),click(b,"同期を再開")]);
    await wait(b);
    assert.equal(await count(b),0);
    await auth(a,"本人確認してGitHub の連携を解除");
    await Promise.all([a.waitForEvent("load"),click(a,"GitHub の連携を解除")]);
    await wait(a);
    await a.getByRole("button",{name:"本人確認してGitHub を連携",exact:true}).waitFor();
    assert.equal(await b.evaluate(() => sync.flush()),false);
    await Promise.all([a.waitForEvent("load"),click(a,"ログアウト")]);
    await wait(a);
    assert.equal(await count(a),1);
    await click(a,"共有端末モードで開始");
    await a.getByText("共有端末モードを終了").waitFor();
    assert.equal(await count(a),0);
    await answer(a);
    await a.reload();
    await a.getByText("共有端末モードを終了").waitFor();
    assert.equal(await count(a),0);
    await click(a,"共有端末モードを終了");
    await wait(a);
    assert.equal(await count(a),1);
    assert.deepEqual(errors,[]);
    console.log(engine.name(), "guest, login, explicit import, link, offline, pause, concurrency, delete, logout passed");
  } catch (err) {
    for (const context of browser.contexts()) {
      for (const p of context.pages()) console.error(new URL(p.url()).pathname,await p.locator("#account-sync").allTextContents(),errors);
    }
    throw err;
  } finally { await browser.close(); }
}
(async () => { for (const engine of [chromium, firefox]) await run(engine); })()
  .catch(err => { console.error(err); process.exitCode=1; });
