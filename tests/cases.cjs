const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.goto(process.env.URL);
    await p.waitForFunction(() => typeof bank !== "undefined" && bank?.length);
    const result = await p.evaluate(() => {
      const raw = "<em>data</em> {{1}} {{2}}";
      return [...casePrompts.keys()].filter(k=>k!=="multi_hotspot"&&k!=="impact").map(type => {
        const q = {...bank[0],type,items:null,diagram:null,stages:null,pick:0,choices:bank[0].choices.slice(0,2),
          panels:[{title:"Before",body:raw},{title:"After",body:"bar"}]};
        q.answers = [q.choices[0].id];
        const ordered = ["precedence","command_build","packet_path","timeline","pipeline"].includes(type);
        if (["command_delta", "log_gap", "lifecycle", "state_trace","state_compare","code_trace","dependency","placement","config_fill","shared_fill"].includes(type)) {
          q.items = ["first","last"];
          q.answers.push(q.answers[0]);
        }
        if(type==="change_reason"||type==="reason_pair"){
          q.items=["判定","記録"];
          q.answers=["edit_x","why_y"];
          q.choices=["edit_x","edit_y","why_x","why_y"].map(id=>({id,text:id,explanation:id}));
        }
        if (type==="triage") {
          q.items=["X / 原因","X / 対処","Y / 原因","Y / 対処"];
          q.answers=["cause_x","fix_x","cause_y","fix_y"];
          q.choices=q.answers.map(id=>({id,text:id,explanation:id}));
        }
        if (ordered || ["config_set", "delete_lines", "edit_scope", "solutions", "log_extract","option_build","multi_error","minimal_config","diagram_map"].includes(type)) {
          q.answers.push(q.choices[1].id);
          if(type==="diagram_map")q.items=["left","right"];
        }
        if(["incident","terminal","terminal_session","branch_case"].includes(type)||type==="step_run"||type==="investigation"||type==="case_series"){
          q.stages=["one","two"];
          q.choices=q.choices.map((c,i)=>({...c,stage:i+1,next:i?0:2}));
          q.answers.push(q.choices[1].id);
        }
        if(type==="chart") q.panels=[{title:"time",body:"x | 1\ny | 3"}];
        round = [q]; pos = 0;
        newSession(); display("quiz"); question();
        if(type==="chart") return [document.querySelectorAll("#quiz .trend circle").length,true,true,singleChoice(q)];
        const nodes = document.querySelectorAll("#quiz .case-panels pre code");
        return [nodes.length,nodes[0].textContent===raw,!nodes[0].querySelector("em"),
          q.items ? validPairs(q,q.answers,true) : q.stages ? validPath(q,q.answers,true) && !singleChoice(q) :
            ordered ? inOrder(q) && !singleChoice(q) :
            singleChoice(q) === !["config_set", "delete_lines", "edit_scope", "solutions", "log_extract","option_build","multi_error","minimal_config"].includes(type)];
      });
    });
    assert.deepEqual(result, Array(51).fill([2,true,true,true]));
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode=1});
