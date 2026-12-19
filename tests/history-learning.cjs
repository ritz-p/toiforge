// Default demo. Use a small synthetic bank to exercise evidence boundaries.
const { chromium, firefox } = require("playwright");
const assert = require("node:assert/strict");

async function check(engine) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage();
    await page.goto(process.env.URL || "http://127.0.0.1:8787/");
    await page.waitForSelector("#today button");
    const actual = await page.evaluate(() => {
      const make = (id, subject) => ({id, title:id, number:id, version:1, concept_id:"shared",
        difficulty:"beginner", categories:[subject,"other"], type:"single", choices:[]});
      const a = make("a","first"), b = make("b","second"), c = make("c","first");
      a.variants = [{id:"alternate", task:{type:"multiple"}}];
      c.type = "matching";
      c.items = ["word", "another", "word 2"];
      c.choices = ["shared","second","shared"].map((concept_id,i) => ({id:String(i),concept_id}));
      c.answers = ["0","1","2"];
      bank = [a,b,c];
      byId = new Map(bank.map(q=>[q.id,q]));
      subjectLabels = {first:"first",second:"second"};
      const mark = (q,correct,other={}) => {
        historyData[q.id] = {version:1, attempts:1, last:events.length, streak:+correct, due:0};
        events.push({id:q.id,version:1,at:events.length,correct,...other});
      };
      const answers = () => study.profile().topics.get("shared");
      mark(a,true); mark(a,true); mark(a,true);
      const evidence = [answers().types.size,answers().categories.size];
      mark(b,false); mark(b,false);
      const m = study.profile();
      const scoped = [{ids:["a","b"],categories:new Map([["first",{ids:["a"]}]])}];
      const reason = study.recommendationList({...m,weak:[],items:new Map([["b",{q:b,contrast:true}]])},scoped,"first");
      if (reason.some(p => p.related)) throw Error("unrelated category");
      const gap = m.peerGaps.get("shared").difficult[0].q.id;
      const difficulty = [study.rank(a,m), m.items.get(b.id).difficulty];
      mark(b,true); mark(b,true);
      const recovered = study.profile().peerGaps.size;
      mark(c,false,{pair_marks:[true,true,false]});
      const pair = [answers().rows[0].correct,answers().rows.length,study.profile().topics.get("second").rows[0].correct];
      mark(a,true,{variant_id:"alternate"});
      const snapshot = answers();
      const expanded = [snapshot.types.size,snapshot.categories.size,snapshot.rows[0].type];
      mark(a,false,{version:3}); mark(a,false,{variant_id:"missing"});
      const stale = answers().rows.length;
      defaults.concept_review=false;
      const disabled = study.profile().topics.size;
      events = [];
      defaults.concept_review=true;
      const legacy = study.profile().items.size;
      return {evidence,gap,difficulty,recovered,pair,expanded,stale,disabled,legacy};
    });
    assert.deepEqual(actual,{evidence:[1,1],gap:"b",difficulty:[0,null],recovered:0,pair:[false,8,true],
      expanded:[3,2,"multiple"],stale:9,disabled:0,legacy:0});
    console.log(engine.name(),"history thresholds, matching, transfer, versions and legacy records OK");
  } finally { await browser.close(); }
}
(async()=>{ for (const engine of [chromium,firefox]) await check(engine); })()
  .catch(e=>{console.error(e);process.exitCode=1;});
