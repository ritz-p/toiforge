const {chromium, firefox} = require("playwright");
const assert = require("node:assert/strict");
const {authenticator} = require("./passkeys.cjs");
const site = process.env.URL;
const click = (p, name) => p.getByRole("button", {name, exact:true}).click();
const count = p => p.evaluate(() => events.length);
const answer = p => p.evaluate(() => {
  const q = bank.find(q => q.type === "single");
  const item = deal({mode:"standard", shuffle:false, filter:{ids:[q.id]}})[0];
  started = performance.now();
  update(item, [item.choices[0].id]);
  showSettings();
});
const wait = p => p.locator("#account-sync").waitFor();
async function run(engine) {
  const browser = await engine.launch(), errors = [];
  async function device() {
    const context = await browser.newContext({viewport:{width:375,height:812}});
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror", e => errors.push(e.message));
    p.on("dialog", d => d.accept());
    if (engine === chromium) p.device = await authenticator(p);
    else await p.addInitScript(()=>Object.defineProperty(window,"PublicKeyCredential",{value:undefined}));
    await p.goto(site + "/history?settings");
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
    if (engine === firefox) {
      await a.getByText(/このブラウザではパスキー/).waitFor();
      assert.equal(await count(a),1);
      assert.deepEqual(errors,[]);
      return;
    }
    await a.evaluate(()=>writeStudy("bookmarks",[[bank[0].id,""]]));
    await click(a,"パスキーを作成");
    const code = await a.locator("dialog.recovery code").innerText();
    assert.match(code,/^[a-f0-9-]{55}$/);
    await auth(a,"保存しました");
    assert.ok(await a.evaluate(v=>![location.href,JSON.stringify(localStorage),JSON.stringify(sessionStorage),
      document.body.textContent].some(s=>s.includes(v)),code));
    assert.ok(await a.evaluate(() => JSON.parse(localStorage.getItem("toideck:history:v1:old")).savedAt));
    assert.equal(await a.evaluate(() => localStorage.getItem("toideck:history:v1:expired")),null);
    assert.equal(await count(a),0);
    assert.equal(await a.evaluate(() => document.cookie.includes("toi_session")),false);
    await click(a,"ゲスト履歴を取り込む");
    await a.getByText("同期済み",{exact:true}).waitFor();
    await click(a,"ゲスト履歴を取り込む");
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),1);
    assert.equal(await a.evaluate(()=>bookmarks().size),0);
    await click(a,"ゲストのブックマークを取り込む");
    await a.waitForFunction(()=>bookmarks().size===1);
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await a.evaluate(()=>bookmarks().size),1);
    assert.ok(await a.evaluate(()=>changeBookmark(bank[0].id,null)));
    assert.ok(await a.evaluate(()=>sync.flush()));
    const saved = await a.evaluate(() => backup());
    await a.locator("#settings input[type=file]").setInputFiles({
      name:"copy.json", mimeType:"application/json", buffer:Buffer.from(saved),
    });
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),1);
    const choiceSetting = await a.evaluate(() => {
      $("choiceShuffle").click();
      return $("choiceShuffle").checked;
    });
    assert.equal(await a.evaluate(() => sync.flush()),true);
    const manage = async p => {
      const details = p.locator("#account-sync details:first-of-type");
      if (!await details.evaluate(d=>d.open)) await details.locator("summary").click();
    };
    await manage(a);
    await auth(a,"本人確認してパスキーを追加");
    const [primary] = await a.device.credentials();
    await a.device.remove();
    a.device = await authenticator(a);
    await auth(a,"パスキーを追加");
    // Migrate marks previously saved only in this account's browser.
    const mark = await a.evaluate(()=>{
      const q = bank.find(q=>q !== bank[0] && q.variants?.length) || bank[1];
      const row = [q.id,q.variants?.[0]?.id || ""];
      writeStudy("bookmarks",[row]);
      writeStudy("labels",[[q.id,"復習"]]);
      writeStudy("notes",[[q.id,"private text"]]);
      return row;
    });
    await a.reload();
    await wait(a);
    assert.ok(await a.evaluate(()=>sync.flush()));
    const b = await device();
    await b.device.add(primary);
    await auth(b,"パスキーでログイン");
    assert.equal(await count(b),1);
    assert.deepEqual(await b.evaluate(()=>[...bookmarks()]),[mark]);
    assert.equal(await b.evaluate(()=>readStudy("notes")),null);
    assert.equal(await b.evaluate(([id])=>bookmarkLabels().get(id),mark),"復習");
    assert.equal(await b.evaluate(()=>savedNotes().size),0);
    await a.click(".note-sync");
    await a.waitForFunction(()=>sync.notesEnabled());
    assert.ok(await a.evaluate(()=>sync.flush()));
    assert.ok(await b.evaluate(()=>sync.flush()));
    assert.equal(await b.evaluate(()=>JSON.parse(localStorage.getItem(key)).notes),undefined);
    await b.click(".note-sync");
    await b.waitForFunction(()=>savedNotes().size===1);
    assert.equal(await b.evaluate(([id])=>savedNotes().get(id),mark),"private text");
    await b.context().setOffline(true);
    assert.ok(await b.evaluate(([id])=>sync.setMark(id,null,"notes"),mark));
    assert.equal(await b.evaluate(()=>sync.flush()),false);
    await b.context().setOffline(false);
    assert.ok(await b.evaluate(()=>sync.flush()));
    assert.ok(await a.evaluate(()=>sync.flush()));
    assert.equal(await a.evaluate(()=>savedNotes().size),0);
    await b.click(".note-sync");
    await b.waitForFunction(()=>!sync.notesEnabled());
    await a.click(".note-sync");
    await a.waitForFunction(()=>!sync.notesEnabled());
    assert.ok(await a.evaluate(([id])=>writeStudy("notes",[[id,"private again"]]),mark));
    assert.equal(await b.evaluate(() => $("choiceShuffle").checked),choiceSetting);
    assert.equal(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await click(a,"同期を停止");
    await answer(a);
    assert.equal(await a.evaluate(() => sync.flush()),false);
    await b.context().setOffline(true);
    assert.ok(await b.evaluate(([id])=>changeBookmark(id,null),mark));
    await answer(b);
    assert.equal(await b.evaluate(() => sync.flush()),false);
    await b.context().setOffline(false);
    await b.getByText("同期済み",{exact:true}).waitFor();
    await click(a,"同期を再開");
    await a.getByText("同期済み",{exact:true}).waitFor();
    assert.equal(await count(a),3);
    assert.deepEqual(await a.evaluate(()=>[...bookmarks()]),[]);
    assert.ok(await a.evaluate(([id,v])=>changeBookmark(id,v),mark));
    assert.ok(await a.evaluate(()=>sync.flush()));
    assert.ok(await b.evaluate(()=>sync.flush()));
    assert.deepEqual(await b.evaluate(()=>[...bookmarks()]),[mark]);
    await Promise.all([answer(a),answer(b)]);
    assert.deepEqual(await Promise.all([a,b].map(p => p.evaluate(() => sync.flush()))),[true,true]);
    await a.reload();
    await wait(a);
    assert.equal(await count(a),5);
    assert.equal(await a.evaluate(() => historyData[events[0].id].attempts),5);
    const tab = await a.context().newPage();
    await tab.goto(site + "/history?settings");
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
    await tab.evaluate(()=>{
      const id = events[0].id;
      openPractice([[id,""],[bank.find(q=>q.id!==id).id,""]],"別タブの演習");
    });
    await tab.waitForSelector("#quiz .prompt");

    // Reset only one question while a second device has unsent, unrelated work.
    await click(b,"同期を停止");
    const other = await b.evaluate(()=>{
      const q = bank.find(q=>q.id!==events[0].id);
      const item = deal({mode:"standard",shuffle:false,filter:{ids:[q.id]}})[0];
      started = performance.now();
      update(item,item.answers);
      return item.id;
    });
    const writer = await a.context().newPage();
    await writer.goto(site + "/history?settings");
    await wait(writer);
    let releasePatch,signalPatch;
    const duringPatch = new Promise(resolve=>signalPatch=resolve);
    const gatePatch = new Promise(resolve=>releasePatch=resolve);
    await a.route("**/api/history",async route=>{
      if (route.request().method()==="PATCH") {
        signalPatch();
        await gatePatch;
      }
      await route.continue();
    });
    await click(a,"学習履歴");
    await a.click("#history .history-menu summary");
    await a.click("#history .reset-answers");
    await duringPatch;
    try {
      await writer.evaluate(id=>{
        const item = deal({mode:"standard",shuffle:false,filter:{ids:[id]}})[0];
        started = performance.now();
        update(item,item.answers);
      },other);
    } finally { releasePatch(); }
    await writer.waitForFunction(id=>events.length===1 && events[0].id===id,other);
    assert.ok(await writer.evaluate(()=>sync.flush()));
    await writer.close();
    await a.waitForFunction(id=>events.length===1 && events[0].id===id,other);
    await tab.waitForFunction(()=>!playing && !readStudy("round"));
    await tab.waitForSelector("#library");
    await tab.close();
    assert.ok(await a.evaluate(()=>readStudy("notes")?.length));
    assert.deepEqual(await a.evaluate(()=>[...bookmarks()]),[mark]);
    await click(b,"同期を再開");
    await b.waitForFunction(id=>events.length===2 && events.every(e=>e.id===id),other);
    await b.getByText("同期済み",{exact:true}).waitFor();
    assert.ok(await a.evaluate(()=>sync.flush()));
    assert.deepEqual(await a.evaluate(()=>events.map(e=>e.id)),[other,other]);
    await click(a,"設定");
    await wait(a);
    await click(b,"同期を停止");
    await answer(b);
    await manage(a);
    await auth(a,"本人確認してクラウド履歴を削除");
    await Promise.all([a.waitForEvent("load"),click(a,"クラウド履歴を削除")]);
    await wait(a);
    assert.equal(await count(a),0);
    await Promise.all([b.waitForEvent("load"),click(b,"同期を再開")]);
    await wait(b);
    assert.equal(await count(b),0);
    assert.deepEqual(await b.evaluate(()=>[...bookmarks()]),[]);
    await manage(a);
    const remove = a.getByRole("button",{name:"本人確認してこのパスキーを削除",exact:true}).first();
    await Promise.all([a.waitForEvent("load"),remove.click()]);
    await wait(a);
    await Promise.all([a.waitForEvent("load"),click(a,"このパスキーを削除")]);
    await wait(a);
    assert.equal(await b.evaluate(() => sync.flush()),false);
    await Promise.all([a.waitForEvent("load"),click(a,"ログアウト")]);
    await wait(a);
    assert.equal(await count(a),1);
    assert.equal(await a.evaluate(()=>bookmarks().size),1);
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
    console.log(engine.name(), "guest, login, explicit import, multiple keys, offline, pause, concurrency, delete, logout passed");
  } catch (err) {
    for (const context of browser.contexts()) {
      for (const p of context.pages()) console.error(new URL(p.url()).pathname,await p.locator("#account-sync").allTextContents(),errors);
    }
    throw err;
  } finally { await browser.close(); }
}
(async () => { for (const engine of [chromium, firefox]) await run(engine); })()
  .catch(err => { console.error(err); process.exitCode=1; });
