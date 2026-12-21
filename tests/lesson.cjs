const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const url=process.env.URL;
assert.ok(["localhost","127.0.0.1"].includes(new URL(url).hostname));
(async()=>{
 const b=await chromium.launch();
 try {
  const p=await b.newPage();
  await p.goto(url);
  await p.waitForFunction(()=>typeof renderLessons==="function");
  await p.waitForFunction(()=>typeof bank!=="undefined" && bank.length>0);
  await p.evaluate(async()=>{
    const q=bank[0];
    if(q.chunk) await hydrate([q.id]);
    openResult(q,null);
    round[0].question='<p>例</p><pre><code class="language-timespan">時間\nA | 0 | 3</code></pre>';
    question();
  });
  await p.waitForSelector("#quiz .prompt figure.visual-timespan");
  await p.evaluate(()=>{
    round[0].question='<p>例</p><pre><code class="language-codesteps">操作\n1 | x=1 | 初期値\n2 | x++ | 更新</code></pre>';
    question();
  });
  await p.waitForSelector("#quiz .prompt .visual-codesteps .effect");
  assert.deepEqual(await p.evaluate(()=>{
    const card=casePanels({type:"config_log",panels:[{title:"表示",body:"$ df -i\nIFree 0",language:"terminal",focus:[2]}]});
    const code=card.querySelector("code");
    consoleLines(code,[2]);
    return [code.querySelector(".console-command").textContent,code.querySelector("mark.console-result").textContent];
  }),["$ df -i","IFree 0"]);
  assert.deepEqual(await p.evaluate(()=>{
    const root=el("div"), options=el("div");
    const code=el("code",Array(12).fill("sample").join("\n"));
    const pre=el("pre");
    pre.append(code);
    root.append(pre);
    document.body.append(root,options);
    codeTools(root,{});
    materialTools(root,options);
    if(!code.dataset.gutter)throw Error("missing default gutter");
    root.querySelector(".code-tools button:last-child").click();
    if(code.dataset.gutter)throw Error("gutter toggle");
    root.querySelector(".code-tools button:last-child").click();
    const fold=root.querySelector("details");
    fold.open=false;
    focusMaterial(code);
    root.className="prompt";
    code.className="language-diff";
    const line=el("span","sample","patch-line");
    code.replaceChildren(line,"\n"+"sample\n".repeat(10)+"sample");
    if(Math.abs(line.getBoundingClientRect().top-code.getBoundingClientRect().top)>4)
      throw Error("numbered patch starts below the gutter");
    const result=[fold.open,code.dataset.gutter.split("\n").length,code.textContent.split("\n").length];
    options.previousElementSibling.remove();
    root.remove();options.remove();
    return result;
  }),[true,12,12]);
  assert.deepEqual(await p.evaluate(()=>{
    const code=el("code","fn([1])\n  x = ')'"),raw=code.textContent;
    codeGuide(code);
    code.querySelector(".bracket").click();
    const guide=[code.textContent===raw,code.querySelectorAll(".bracket-on").length,code.querySelectorAll(".indent-guide").length];
    const sample=el("code","f(1, // )\n  2)","language-go");
    codeGuide(sample);
    if(!sample.querySelector(".bracket").title.includes(" 2 "))throw Error("comment delimiter");
    const rawGo=el("code","f(\n  `value\n)\n`,\n  1,\n)","language-go");
    codeGuide(rawGo);
    if(!rawGo.querySelector(".bracket").title.includes(" 6 "))throw Error("multiline delimiter");
    const d=el("div","API API2");
    dictionary.unshift(["API","用語の意味"]);
    inlineWords(d);
    dictionary.shift();
    d.querySelector("button").click();
    return [...guide,d.querySelectorAll("button").length,d.querySelector(".term-note").hidden];
  }),[true,2,1,1,false]);
  for(const width of [320,390,1280]){
   await p.setViewportSize({width,height:740});
   const res=await p.evaluate(()=>{
    const rows={
     timespan:"api | 0 | 90\ndb | 8 | 78",messages:"a | b | send\nb | c | forward\nc | a | done",
     topology:"app | db | read",memory:"x | 1 | data",setmap:"a | common | b",
     queryplan:"- join | 8 | root\n-- scan | 3 | leaf",
     rangeplot:"t0 | 1 | out\nt1 | 4 | in",beforeafter:"x | <img src=x> | 4"
    };
    const root=el("div");
    root.style.width="95%";
    document.body.replaceChildren(root);
    for(const [lang,body] of [...Object.entries(rows),["timespan","bad | 3 | 1"]]){
     const pre=el("pre");
     pre.append(el("code","例\n"+body,"language-"+lang));
     root.append(pre);
    }
    renderLessons(root);
    return [root.querySelectorAll("figure.lesson").length,root.querySelectorAll("pre").length,
      root.querySelectorAll("img").length,root.querySelectorAll(".range-in").length,
      root.querySelectorAll(".lane-arrow.back").length,root.scrollWidth<=root.clientWidth+1,
      getComputedStyle(root.querySelector(".time-rail div")).backgroundColor!=="rgba(0, 0, 0, 0)"];
   });
   assert.deepEqual(res,[8,1,0,1,1,true,true]);
   await p.evaluate(()=>{
     const root=el("div"),pre=el("pre");
     pre.append(el("code","例\n1 | foo() | start\n2 | bar() | finish","language-codesteps"));
     root.append(pre);
     renderLessons(root);
     readingTools(root);
     document.body.replaceChildren(root);
   });
   await p.getByRole("button",{name:"自動再生"}).click();
   await p.getByRole("button",{name:"一時停止"}).click();
   await p.locator(".lesson-rows button").last().click();
   assert.equal(await p.locator(".effect:visible strong").innerText(),"finish");
   await p.locator(".expand-material").click();
   await p.locator("dialog .lesson-rows button").first().click();
   assert.equal(await p.locator("dialog .effect:visible strong").innerText(),"start");
   await p.keyboard.press("ArrowRight");
   assert.equal(await p.locator("dialog .effect:visible strong").innerText(),"finish");
   await p.keyboard.press("Escape");
  }
  console.log("Lesson layouts and fallback OK");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
