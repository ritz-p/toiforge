const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.goto(process.env.URL);
    await p.waitForFunction(() => typeof bank !== "undefined" && bank?.length);
    const result = await p.evaluate(() => {
      const raw = "<em>data</em>";
      return [...casePrompts.keys()].map(type => {
        const q = {...bank[0],type,items:null,diagram:null,stages:null,pick:0,choices:bank[0].choices.slice(0,2),
          panels:[{title:"Before",body:raw},{title:"After",body:"bar"}]};
        q.answers = [q.choices[0].id];
        if (type==="state_trace" || type==="state_compare") {
          q.items = ["first","last"];
          q.answers.push(q.answers[0]);
        }
        if (["command_build","multi_error","minimal_config","diagram_map"].includes(type)) {
          q.answers.push(q.choices[1].id);
          if(type==="diagram_map")q.items=["left","right"];
        }
        if(type==="investigation"||type==="case_series"){
          q.stages=["one","two"];
          q.choices=q.choices.map((c,i)=>({...c,stage:i+1,next:i?0:2}));
          q.answers.push(q.choices[1].id);
        }
        round = [q]; pos = 0;
        newSession(); display("quiz"); question();
        const nodes = document.querySelectorAll("#quiz .case-panels pre code");
        return [nodes.length,nodes[0].textContent===raw,!nodes[0].querySelector("em"),
          q.items ? validPairs(q,q.answers,true) : q.stages ? validPath(q,q.answers,true) && !singleChoice(q) :
            type==="command_build" ? inOrder(q) && !singleChoice(q) :
            singleChoice(q) === !["multi_error","minimal_config"].includes(type)];
      });
    });
    assert.deepEqual(result, Array(13).fill([2,true,true,true]));
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode=1});
