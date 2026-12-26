const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const mergeHistory = vm.runInNewContext(fs.readFileSync(__dirname + "/../web/history-merge.js", "utf8") + "\nmergeHistory");
const schedule = {retry_days:1, stages:[{days:3}, {days:7}]};
const combine = (a,b) => JSON.parse(JSON.stringify(mergeHistory(a,b,schedule)));
const blank = {events:[], records:{}, archived:[]};
const old = {...blank, records:{q:{attempts:8, correct:6, streak:2, version:1, last:1, due:3}}};
const event = (at, correct, version = 1) => ({
  id:"q", version, at, correct, variant_id:"x" + at, duration_ms:2, order:["b","a"],
});
const a = {...blank, events:[event(2,true),event(3,false)], preferences:{at:9}};
const b = {...blank, events:[event(2,true),event(4,true)], preferences:{at:8}};
const result = combine(a,b);
assert.equal(result.events.length,3);
assert.equal(result.records.q.due,4+3*86400000);
assert.equal(result.records.q.correct,2);
assert.equal(result.records.q.streak,1);
assert.equal(result.records.q.last_variant,"x4");
assert.equal(result.events[2].elapsed_ms,1);
assert.equal(result.preferences.at,9);
assert.deepEqual(combine(result,result),result);
assert.deepEqual(combine(b,a),result);
const withPrefix = combine(old,b);
assert.equal(withPrefix.records.q.attempts,10);
assert.equal(withPrefix.records.q.streak,4);
assert.equal(withPrefix.records.q.due,4+7*86400000);
assert.deepEqual(combine(withPrefix,old),withPrefix);
const updated = combine(withPrefix, {...blank,events:[event(5,false,2)]});
assert.equal(updated.records.q.version,2);
assert.equal(updated.archived.length,1);
assert.equal(updated.archived[0].attempts,10);
assert.equal(updated.records.q.due,5+86400000);
assert.deepEqual(combine(updated,withPrefix),updated);
const simultaneous = {...blank,events:["x","y"].map(event_id => ({...event(5,true),event_id}))};
assert.equal(combine(simultaneous,simultaneous).events.length,2);
console.log("Legacy counters, independent attempts, version changes, deduplication and schedules passed");

const newer = {...blank, records:{q:{...old.records.q,last:20,due:23}}};
const merged = combine(newer,{...blank, events:[event(10,false)]});
assert.deepEqual(merged.records.q,{...newer.records.q,attempts:9,prefix:newer.records.q});
assert.deepEqual(combine(merged,merged),merged);

const mixed = combine(newer,{...blank,events:[event(10,false),event(30,true)]});
assert.equal(mixed.records.q.streak,3);
assert.deepEqual(combine(mixed,mixed),mixed);
assert.equal(combine(mixed,{...blank,events:[event(40,true)]}).records.q.streak,4);

const early = combine(old,{...blank,events:[event(20,false)]});
const late = combine(old,{...blank,events:[event(30,true)]});
const interleaved = combine(late,early);
assert.equal(interleaved.records.q.streak,1);
assert.equal(interleaved.records.q.attempts,10);
assert.deepEqual(interleaved,combine(early,late));
assert.deepEqual(interleaved,combine(interleaved,interleaved));

const afterPrefix = combine(newer,{...blank,events:[event(30,true)]});
assert.equal(afterPrefix.events[0].first,false);
assert.equal(afterPrefix.events[0].elapsed_ms,10);
assert.equal(mixed.events[0].elapsed_ms,null);
assert.equal(mixed.events[1].elapsed_ms,10);
assert.equal(interleaved.events[0].elapsed_ms,19);
assert.equal(interleaved.events[1].elapsed_ms,10);


const savedMarks = {...blank, bookmarks:[["a","base",5],["b","",12]]};
const removals = {...blank, bookmarks:[["a",null,5],["b",null,8],["c","x",10]]};
const marks = combine(savedMarks,removals);
assert.deepEqual(marks.bookmarks,[["a",null,5],["c","x",10],["b","",12]]);
assert.deepEqual(marks,combine(removals,savedMarks));
assert.deepEqual(marks,combine(marks,savedMarks));
assert.deepEqual(marks,combine(marks,blank));
