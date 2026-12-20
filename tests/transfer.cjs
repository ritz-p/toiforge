const vm=require("node:vm"),assert=require("node:assert/strict");
const basic={id:"b",type:"single",categories:["Linux"],concept_id:"x",choices:[{},{}],variants:[{id:"a",task:{type:"matching"}}]};
const lab={...basic,id:"p",categories:["Linux・実践編"]};
const study=vm.runInNewContext(require("node:fs").readFileSync("web/learning.js","utf8")+"\nstudy",{
 document:{body:{dataset:{}}},bank:[basic,lab],defaults:{concept_review:true},
 subjectKey:q=>q.categories[0],conceptProgress:()=>new Map(),topicAnswers:a=>[["x",a]]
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
