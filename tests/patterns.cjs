const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.URL);
    await page.waitForFunction(() => typeof patternScores === "function");
    const actual = await page.evaluate(() => {
      const q = {id:"a",version:2,variants:[{id:"alt",kind:"application"}]};
      const result = [];
      const history = [{id:"a",version:1,variant_id:"alt",correct:false}];
      const record = (variant_id, correct) => history.push({id:"a",version:2,variant_id,correct});
      const sample = () => result.push(patternScores([q],history)[0]?.status || "-");
      sample();
      record("",true); record("",true); sample();
      record("alt",false); sample();
      record("alt",false); sample();
      for (let i=0;i<3;i++) record("alt",true);
      sample();
      record("alt",true); sample();
      record("removed",false); sample();
      return result;
    });
    assert.deepEqual(actual, ["-", "判定保留", "判定保留", "要復習", "練習中", "安定", "安定"]);
  } finally {
    await browser.close();
  }
})().catch(e => {console.error(e);process.exitCode=1;});
