// Build example/links.toml. Use the real Wasm grading and history paths.
const {chromium,firefox} = require("playwright");
const assert = require("node:assert/strict");
const url = new URL("/",process.env.URL).href;
assert.ok(["localhost","127.0.0.1"].includes(new URL(url).hostname));

async function run(engine) {
  const browser = await engine.launch();
  try {
    const p = await browser.newPage({viewport:{width:360,height:820},serviceWorkers:"block"});
    const errors = [];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("dialog",d=>d.accept());
    p.setDefaultTimeout(9000);
    await p.route("**/questions.json",async route=>{
      const bank = await (await route.fetch()).json();
      const q = bank.find(q=>q.number===1);
      q.variants = [{id:"spaces",kind:"application",task:{
        question:"<p>空白は二つ？</p>",type:"test_case",
        choices:["a b","a  b","a\tb"].map((s,i)=>({
          id:"c"+i,text:"<p><code>"+s+"</code></p>",explanation:i === 1 ? "<p>スペースを数えます。</p>" : "理由"+i
        })),answers:["c1"],explanation:"<p>スペースを数えます。</p>"
      }}];
      await route.fulfill({json:bank});
    });
    await p.goto(url);
    await p.waitForSelector("#library");
    assert.deepEqual(await p.evaluate(()=>{
      const q={difficulty:"beginner",type:"single",variants:[{id:"check",task:{type:"diff",difficulty:"advanced"}}]};
      $("find-level").value="advanced";
      const result=[matchingPatterns(q,"").map(v=>v?.id),matchingPatterns(q,"single").length];
      $("find-level").value="";
      return result;
    }),[["check"],0]);
    // A pending multi-book round must not block a restored view, even if
    // none of its network requests complete during Back navigation.
    await p.click("#records");
    await p.click("#home");
    await p.evaluate(()=>{
      const items=bank.slice(0,2);
      const pending=items.map((q,i)=>{
        q.chunk="stalled-"+i;
        return q.chunk;
      });
      let release;
      const wait=new Promise(resolve=>{release=resolve;});
      for (const file of pending) inFlight.set(file,wait);
      window.finishStalled=()=>{
        items.forEach(q=>delete q.chunk);
        pending.forEach(file=>inFlight.delete(file));
        release();
      };
      pendingStudy(items.map(q=>q.id),()=>{window.unexpectedRound=true;});
    });
    await p.waitForSelector(".round-loading[open]");
    await p.goBack();
    await p.waitForSelector("#history");
    assert.equal(await p.locator(".round-loading").count(),0);
    await p.evaluate(()=>window.finishStalled());
    await p.click("#home");
    assert.equal(await p.evaluate(()=>!!window.unexpectedRound),false);
    await p.click("#book-view");
    await p.reload();
    await p.waitForSelector("#sets.compact");
    const searchTop = () => p.locator("#find").evaluate(input => input.getBoundingClientRect().top);
    const beforeSearch = await searchTop();
    await p.fill("#find","#1");
    await p.waitForSelector(".match-preview mark");
    assert.ok(Math.abs(await searchTop() - beforeSearch) < 2, "search field moved when the review panel closed");
    await p.click("#search-filters > summary");
    await p.click("#saved-searches > summary");
    await p.fill("#saved-searches input","最初の条件");
    await p.click("#saved-searches button");
    await p.click(".edit-search summary");
    await p.fill(".edit-search input","新しい名前");
    await p.click(".edit-search button");
    assert.equal(await p.evaluate(()=>readStudy("searches")[0][0]),"新しい名前");
    await p.click("#see-results");
    const picker = p.locator("#found select");
    await p.click(".pattern-picker summary");
    await picker.waitFor();
    assert.equal(await picker.locator("option").count(),2);
    assert.equal(await p.locator(".search-hit").count(),1);
    await picker.selectOption("spaces");
    assert.ok(await p.isHidden("#today"));
    await p.waitForSelector(".match-preview mark");
    await p.click(".batch-search");
    await p.waitForSelector("#quiz .spaces-toggle");
    await p.click(".problem-note summary");
    const memo = p.locator(".problem-note textarea");
    await memo.fill("比較 <tag>\nメモ 1");
    await p.reload();
    await p.waitForSelector("#quiz .spaces-toggle");
    await p.click(".problem-note summary");
    assert.equal(await memo.inputValue(), "比較 <tag>\nメモ 1");
    assert.equal(await p.evaluate(()=>backup().includes("メモ 1")),false);
    await p.click(".problem-note button");
    assert.equal(await memo.inputValue(),"");
    await memo.fill("見直し <tag> １");
    const codes = p.locator(".option code");
    assert.deepEqual(await codes.allInnerTexts(),["a b","a  b","a\tb"]);
    await p.click("#quiz .spaces-toggle");
    assert.equal(await codes.nth(1).locator(".space-char").count(),2);
    assert.equal(await codes.nth(2).locator(".tab-char").count(),1);
    assert.deepEqual(await codes.allTextContents(),["a b","a  b","a\tb"]);
    await p.click(".bookmark");
    await p.locator(".option").first().click();
    await p.click("#quiz .primary");
    await p.waitForSelector(".feedback h2.wrong");
    assert.equal(await p.textContent(".answer-diff ins")," ");
    await p.click("#quiz .study-actions .primary");
    await p.waitForSelector(".result-actions");
    assert.equal(await p.locator(".score-bar progress").evaluate(e=>e.value),0);
    await p.click(".test-review button");
    await p.waitForSelector(".feedback");
    assert.equal(await p.evaluate(()=>events.length),1);
    await p.click("#quiz .study-actions .primary");
    await p.click(".result-actions .primary");
    await p.waitForSelector("#quiz .option");
    assert.equal(await p.evaluate(()=>round[0].variant_id),"spaces");
    await p.goto(url);
    await p.click("#search-filters summary");
    await p.selectOption("#find-level",await p.evaluate(()=>bank.find(q=>q.number===1).difficulty));
    await p.selectOption("#find-type","test_case");
    assert.equal(await p.locator(".search-hit").count(),1);
    assert.equal(await p.locator(".pattern-picker").count(),0);
    // Catalog matches store metadata only, even after the book has loaded.
    await p.evaluate(()=>{
      const q=bank.find(q=>q.number===1);
      browseBook(sets.find(s=>s.ids.includes(q.id)));
      shelfMatches.patterns.set(q.id,[{id:"spaces",task:{type:"test_case"}}]);
    });
    await p.click("#book .contents-list summary");
    assert.match(await p.innerText("#book .prompt"),/空白は二つ/);
    await p.click("#home");
    await p.fill("#find","#999999");
    await p.waitForSelector("#found p:nth-child(2)");
    assert.equal(await p.locator("#found .show-shelf").count(),0);
    await p.click("#clear-find");
    await p.check("#find-marked");
    assert.equal(await p.locator(".search-hit").count(),1);
    await p.selectOption("#find-status","new");
    assert.equal(await p.locator(".search-hit").count(),0);
    await p.selectOption("#find-status","wrong");
    await p.selectOption("#find-subject",await p.evaluate(()=>bank.find(q=>q.number===1).categories[0]));
    assert.equal(await p.locator(".search-hit").count(),1);
    await p.fill("#find","#1");
    await p.locator("#found select").waitFor({state:"attached"});
    await p.click("#reset-search-filters");
    assert.equal(await p.inputValue("#find"),"#1");
    assert.equal(await p.isChecked("#find-marked"),false);
    await p.click("#records");
    await p.click("#mistake-notebook summary");
    const card = p.locator(".mistake-card");
    await card.waitFor();
    assert.deepEqual(await card.locator(".mistake-comparison code").allInnerTexts(),["a b","a  b"]);
    assert.match(await card.innerText(),/スペースを数えます/);
    assert.equal((await card.innerText()).split("スペースを数えます").length,2);
    await card.locator(".spaces-toggle").click();
    assert.equal(await card.locator(".mistake-comparison code .space-char").count(),3);
    await p.click("#note-index summary");
    const filterNotes = p.locator("#note-index input");
    await filterNotes.fill("missing");
    assert.equal(await p.locator("#note-index article").count(),0);
    await filterNotes.fill("見直し 1");
    assert.equal(await p.locator("#note-index article p").textContent(),"見直し <tag> １");
    assert.equal(await p.locator("#note-index tag").count(),0);
    await p.click("#mistake-notebook .retry-open");
    assert.equal(await p.evaluate(()=>round[0].variant_id),"spaces");
    await p.waitForSelector("#quiz .spaces-toggle");
    assert.equal(await p.evaluate(()=>events.length),1);
    await p.goto(url);
    await p.fill("#find","#2");
    await p.click(".search-hit > .link");
    await p.click(".bookmark");
    await p.click("#home");
    if (await p.isVisible("#clear-find")) await p.click("#clear-find");
    await p.click("#bookmarks > summary");
    await p.locator("#bookmarks .mark-label").last().click();
    await p.fill(".label-editor input","復習用");
    await p.click(".label-editor .primary");
    await p.selectOption("#bookmarks select","=復習用");
    assert.equal(await p.locator("#bookmarks .mark-label").count(),1);
    await p.selectOption("#bookmarks select","*");
    await p.click("#bookmarks .primary");
    await p.waitForSelector(".option");
    assert.deepEqual(await p.evaluate(()=>round.map(q=>q.number)),[2,1]);
    assert.equal(await p.evaluate(()=>round[1].variant_id),"spaces");
    await p.click("#home");
    await p.click("#bookmarks > summary");
    await p.locator("#bookmarks [aria-label*='解除']").first().click();
    assert.equal(await p.locator("#bookmarks [aria-label*='解除']").count(),1);
    await p.evaluate(()=>{delete events[0].selected_ids;});
    await p.click("#records");
    await p.click("#mistake-notebook summary");
    await card.waitFor();
    assert.match(await card.innerText(),/記録なし/);
    // A success in a different pattern does not clear this mistake.
    await p.evaluate(()=>{
      events.push({...events[0],variant_id:"",correct:true,at:events[0].at+1});
      showHistory();
    });
    const state = p.locator("#mistake-notebook select");
    assert.equal(await state.inputValue(),"open");
    await p.evaluate(()=>{
      events.push({...events[0],correct:true,at:events[0].at+2});
      showHistory();
    });
    assert.equal(await state.inputValue(),"done");
    await p.click("#mistake-notebook summary");
    await state.selectOption("open");
    assert.equal(await card.count(),0);
    await state.selectOption("done");
    await card.waitFor();
    await p.evaluate(()=>{
      events.push({...events[0],at:events[0].at+3});
      showHistory();
    });
    assert.equal(await state.inputValue(),"open");
    await p.evaluate(()=>{
      events.push({...events[0],variant_id:"",at:events[0].at+4});
      showHistory();
    });
    await p.click("#mistake-notebook summary");
    assert.match(await p.innerText("#mistake-notebook .retry-open"),/1問/);
    await p.click("#mistake-notebook .retry-open");
    assert.deepEqual(await p.evaluate(()=>round.map(q=>q.variant_id || "")),[""]);
    await p.evaluate(()=>{for(const e of events)e.version++;});
    await p.click("#records");
    assert.match(await p.locator("#mistake-notebook summary").textContent(),/0件/);
    // A title match includes all eligible members even if the title is
    // absent from their problem text. Reload must not widen that pool.
    await p.goto(url);
    await p.waitForSelector("#library");
    const title = await p.evaluate(()=>sets.find(s=>s.ids.includes(bank.find(q=>q.number===1).id)).title);
    await p.fill("#find",title);
    await p.click("#search-filters summary");
    await p.selectOption("#find-status","wrong");
    await p.getByRole("button",{name:"問題集　"+title,exact:true}).click();
    const only = p.getByRole("button",{name:"表示中の1問を解く",exact:true});
    await only.waitFor();
    await p.reload();
    await only.click();
    await p.waitForSelector(".option");
    assert.deepEqual(await p.evaluate(()=>round.map(q=>q.number)),[1]);
    await p.goto(url);
    await p.waitForSelector("#library");
    await p.evaluate(()=>openPractice(bank.slice(0,2).map(q=>[q.id,""]),"保留"));
    const ids = await p.evaluate(()=>round.map(q=>q.id));
    await p.click(".defer");
    await p.reload();
    await p.waitForSelector("#quiz .prompt");
    assert.match(await p.innerText(".deferred-list summary"),/1問/);
    assert.deepEqual(await p.evaluate(()=>[session.grades.length,...round.map(q=>q.id)]),[0,ids[1],ids[0]]);
    await p.click(".deferred-list summary");
    await p.click(".jump-deferred");
    assert.deepEqual(await p.evaluate(()=>[pos,...session.saved.map(q=>q.id)]),[0,...ids]);
    await p.goto(url);
    await p.waitForSelector("#library");
    await p.evaluate(()=>browseBook(sets.find(s=>s.ids.includes(bank.find(q=>q.number===1).id))));
    await p.fill("#book input[type=search]","空白は二つ");
    await p.getByRole("button",{name:"表示中の1問を解く",exact:true}).click();
    await p.waitForSelector("#quiz .option");
    assert.equal(await p.evaluate(()=>round[0].variant_id),"spaces");
    await p.goBack();
    await p.waitForSelector("#book .subset:enabled");
    assert.equal(await p.inputValue("#book input[type=search]"),"空白は二つ");
    assert.equal(await p.locator(".contents-list details:visible").count(),1);
    await p.click("#records");
    await p.click("#history .history-chart summary");
    await p.waitForSelector("#history .score-bar");
    const stale = await p.evaluate(()=>{
      const q=bank.find(q=>q.number===1);
      const other=bank.find(item=>item!==q);
      openPractice([[q.id,""],[other.id,""]],"削除する演習");
      return structuredClone(session);
    });
    await p.evaluate(()=>forgetRounds([session.saved[0].id]));
    assert.deepEqual(await p.evaluate(data=>{
      pauseTimer();
      return [playing,ownsRound(data),roundOwners().has(data.id),readStudy("round")];
    },stale),[false,false,false,null]);
    await p.click("#records");
    await p.click("#history .past-answer summary");
    await p.waitForSelector(".past-answer .answer-detail");
    await p.click("#history .history-menu summary");
    await p.click("#history .reset-answers");
    assert.deepEqual(await p.evaluate(()=>[events.length,bookmarks().size,savedNotes().size]),[0,1,1]);
    await p.evaluate(()=>sessionStorage.setItem("toideck:temporary","1"));
    await p.goto(url);
    await p.waitForSelector("#library");
    assert.equal(await p.locator("#bookmarks").count(),0);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),"whitespace, pattern search, bookmarks and mistakes OK");
  } finally { await browser.close(); }
}
(async()=>{for (const engine of [chromium,firefox]) await run(engine);})()
  .catch(e=>{console.error(e);process.exitCode=1});
