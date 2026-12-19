// Run on a built site with URL=http://localhost:8080 node tests/reader.cjs
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
 for (const engine of [chromium, firefox]) {
  const browser = await engine.launch();
  try {
   const p = await browser.newPage({viewport:{width:375,height:812}});
   await p.goto(process.env.URL || "http://127.0.0.1:8080/");
   await p.waitForSelector("#find");
   await p.evaluate(() => {
    const q = {type:"diff", question:"<p>Example</p>",environment:"TTL",full_code:"zulu42", answers:["a"], choices:[],
      panels:[{title:"log",body:"first\n<sample>",focus:[2]}],explanation:"<p>理由です。</p><pre><code>test</code></pre>"};
    dictionary.push(["TTL","例の保持期限"],["zulu42","補足"]);
    const box=answerSummary(q);
    termsFor(q,box);
    readingTools(box);
    document.body.replaceChildren(box);
   });
   assert.equal(await p.innerText(".worked-example mark"),"<sample>");
   await p.locator(".glossary summary").first().click();
   assert.ok(await p.locator(".glossary details[open] p").isVisible());
   assert.equal(await p.locator(".glossary summary").count(),2);
   await p.click(".worked .expand-material");
   assert.equal(await p.textContent("dialog code"),"first\n<sample>");
   await p.click("dialog button:nth-of-type(2)");
   assert.equal(await p.innerText("dialog output"),"160%");
   await p.keyboard.press("Escape");
   await p.waitForSelector("dialog",{state:"detached"});
  } finally {await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
