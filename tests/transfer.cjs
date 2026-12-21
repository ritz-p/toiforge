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
const items=["a","b","c"].map(concept_id=>({...basic,concept_id}));
items.push({type:"matching"});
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

const overlap=[basic,lab,{type:"single",concept_id:"y"}];
study.interleave(overlap);
assert.equal(overlap[1].concept_id,"y");
const bank=[{id:"1",number:1,concept_id:"y"},{id:"2",number:2,type:"matching",choices:[{concept_id:"x"}]}];
const route=vm.runInNewContext(require("node:fs").readFileSync("web/learning.js","utf8")+"\nstudy.route",{
 document:{body:{dataset:{prerequisites:JSON.stringify({y:["x"]})}}},
 byId:new Map(bank.map(q=>[q.id,q])),difficultyRank:{},record:()=>null
});
assert.equal(route(["1","2"],{items:new Map()})[0].id,"2");

settings.concept_review=true;
const fresh=answer(basic,4,true,"matching");
assert(!study.profile([{...fresh,elapsed:600000},...rows.slice(1)]).items.get("b").stable);
const gap=study.profile([answer(lab,5,false),answer(lab,4,false),...rows.slice(1)]);
assert(gap.transfer.has("x"));
const oneDay=86400000;
const observed=[true,false,false].map((correct,i)=>{
 const a={...answer(basic,3-i,correct,"matching"),elapsed:oneDay};
 a.outcomes=[["secondary",a]];
 return a;
});
assert.equal(study.deadline(basic,{streak:1,last:0,due:6*oneDay},study.profile(observed)),3*oneDay);
