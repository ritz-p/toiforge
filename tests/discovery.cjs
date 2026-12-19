const { chromium }=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch();
 try {
  const p=await b.newPage();
  await p.goto(process.env.URL);
  await p.waitForFunction(()=>typeof bank!=="undefined" && bank?.length && !$("home").disabled);
  const raw="INFO 10:00:19 key=2 ERROR <button>text</button>";
  assert.deepEqual(await p.evaluate(s=>{
   const code=el("code",s);highlightRecord(code);
   return [code.textContent,code.querySelector(".alert-token").textContent,code.querySelector("button")===null];
  },raw),[raw,"ERROR",true]);
  await p.fill("#find","＃１");
  await p.waitForSelector("#found button.link");
  assert.equal(await p.locator("#found button.link").count(),1);
  await p.locator("#found button.link").click();
  await p.waitForSelector("#quiz .prompt");
  assert.equal(await p.evaluate(()=>round[0].number),1);
  await p.goBack();
  await p.waitForSelector("#found button.link");
  await p.fill("#find","<script>");
  await p.waitForFunction(()=>document.querySelector("#found p")?.textContent.endsWith("問題 0問"));
  await p.click("#clear-find");
  assert.equal(await p.locator("#found").innerText(),"");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
