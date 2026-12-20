const vm=require("node:vm"),assert=require("node:assert/strict");
const basic={id:"b",type:"single",categories:["Linux"],concept_id:"x",choices:[{},{}],variants:[{id:"a",task:{type:"matching"}}]};
const lab={...basic,id:"p",categories:["Linux・実践編"]};
const settings={concept_review:true};
const study=vm.runInNewContext(require("node:fs").readFileSync("web/learning.js","utf8")+"\nstudy",{
 singleChoice:q=>["single","files","config_log","chart"].includes(q.type),
 document:{body:{dataset:{}}},bank:[basic,lab],defaults:settings,
 subjectKey:q=>q.categories[0],conceptProgress:()=>new Map(),topicAnswers:a=>a.outcomes||[["x",a]]
});
const answer=(q,at,correct,type="single")=>({at,q,correct,type,variant:type==="single"?"":"a"});
const rows=[answer(basic,2,true),answer(basic,1,true)];
const plan=(rows,pairs=new Map())=>study.nextExercises(study.profile(rows),33*86400000,pairs);
assert(!study.profile(rows).items.get("b").stable);
assert.equal(plan(rows)[0].variant,"a");
rows.unshift(answer(basic,3,true,"matching"));
assert(study.profile(rows).items.get("b").stable);
assert.equal(plan(rows)[0].q,lab);
assert(plan(rows).some(p=>p.priority===2));
rows.unshift(answer(lab,4,false));
assert.equal(plan(rows)[0].q,basic);
assert.equal(plan([answer(lab,4,false,"matching")])[0].q,basic);
assert.equal(plan([],new Map([["x",{source:"b",other:"z"}]]))[0].q,lab);
const items=[basic,basic,basic,{type:"matching"}];
study.interleave(items);
assert.equal(items[2].type,"matching");

const expanded={...basic,choices:[{},{},{},{}],variants:[{id:"a",choices:[{},{}]},{id:"b",choices:[{},{}]}]};
const sample=["a","b"].map(variant=>({...answer(expanded,4,true),variant}));
assert(!study.profile(sample).items.get("b").stable);
expanded.variants[1].choices.push({});
assert(study.profile(sample).items.get("b").stable);
sample[1].count=2;
assert(!study.profile(sample).items.get("b").stable);

const fail=answer(lab,6,false,"matching");
fail.outcomes=[["x",{...fail,correct:true}],["y",{...fail,correct:false}]];
assert.equal(plan([fail]).length,0);
settings.concept_review=false;
assert.equal(plan([answer(lab,8,false)]).length,0);

for(const type of ["files","config_log","chart"]){
  const q={...basic,type,choices:[],variants:[],binary:true};
  assert(!study.profile([answer(q,3,true,type),answer(q,2,true,type)]).items.get("b").stable);
  const alt={...q,variants:[{id:"a",task:{type,binary:true,choices:[]}}]};
  const attempts=[{...answer(alt,3,true,type),task:alt.variants[0].task},{...answer(alt,2,true,type),variant:""}];
  assert(!study.profile(attempts).items.get("b").stable);
  attempts[0].count=3;
  assert(study.profile(attempts).items.get("b").stable);
}
