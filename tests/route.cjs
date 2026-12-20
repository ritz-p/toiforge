const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:360,height:770}});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.goto(process.env.URL);
    await p.waitForSelector(".roadmap");
    await p.click(".roadmap summary");
    await p.locator(".roadmap button").first().click();
    await p.waitForSelector(".route summary");
    const facts=await p.evaluate(()=>{
      const q=bank.find(q=>q.concept_id && q.type!=="matching" && q.variants?.length);
      const day=86400000, now=Date.now();
      const rows=[true,true,false,false].map((correct,i)=>({q,at:now-(2+i)*day,correct,
        type:q.type,variant:i<2?"":q.variants[0].id,first:i===3,elapsed:i===0?60000:i===1?60000:day}));
      const model=study.profile(rows);
      const r={streak:2,last:now,due:now+7*day};
      const list=el("div");
      study.graduation(list,model,now);
      const pairBox=el("div");
      const pairRows=rows.map(a=>({...a,type:"matching",task:{type:"matching",choices:[{concept_id:"row-only"}]}}));
      study.graduation(pairBox,{topics:new Map([["row-only",{rows:pairRows}]])},now);
      if(!pairBox.querySelector("button"))throw Error("matching graduation");
      const a={type:"single",choices:[{id:"a",text:"alpha!"}],answers:["a"],concept_id:"x"};
      const b={type:"single",choices:[],concept_id:"y",question:"alpha!"};
      const c={type:"single",choices:[],concept_id:"z"};
      const d={type:"multiple",choices:[],concept_id:"x"};
      const order=[a,b,d,c];
      study.interleave(order);
      return [study.needsReview(q,model),study.deadline(q,r,model)===now+3*day,
        study.deadline(q,r,study.profile([]))===r.due,list.querySelectorAll("button").length,
        order[1]===c,new Set(order).size];
    });
    assert.deepEqual(facts,[true,true,true,1,true,4]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
