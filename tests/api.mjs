import assert from "node:assert/strict";
const origin = process.env.URL;
import {createRequire} from "node:module";
const require = createRequire(import.meta.url);
const {chromium} = require("playwright");
const {authenticator,perform} = require("./passkeys.cjs");
const packet = {schema:2, generation:"0", records:{}, events:[], archived:[]};
const cookie = response => response.headers.getSetCookie().map(c => c.split(";")[0]).filter(c => !c.endsWith("=")).join("; ");
async function request(path, session = {}, method = "GET", extra = {}, body) {
  const res = await fetch(origin + "/api/" + path, {
    method, redirect:"manual", body:body && JSON.stringify(body),
    headers: {"X-ToiForge":"1", Origin:origin, Cookie:session.cookie || "",
      ...(session.account && {"X-Account":session.account}), ...extra},
  });
  assert.match(res.headers.get("permissions-policy") || "", /camera=/);
  assert.match(res.headers.get("cache-control") || "", /no-store/);
  assert.match(res.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  return res;
}

assert.equal(new URL(origin).hostname,"localhost");
const browser = await chromium.launch();
try {
async function device() {
  const p = await browser.newPage();
  await p.route("**/*",r => r.fulfill({contentType:"text/html",body:"test"}));
  await p.goto(origin);
  await authenticator(p);
  return p;
}
const headers = {"Content-Type":"application/json"};
const post = (path,user,data) => request(path,user,"POST",headers,data);
async function ceremony(p,intent,user={},extra={}) {
  let res = await post("auth/start",user,{intent,...extra});
  assert.equal(res.status,200,intent+" start");
  do {
    const {options,flow} = await res.json();
    const ctx = {...user,cookie:[user.cookie,cookie(res)].filter(Boolean).join("; ")};
    const payload = {flow,credential:await perform(p,options)};
    assert.equal((await post("auth/finish",user,payload)).status,400);
    res = await post("auth/finish",ctx,payload);
    assert.equal(res.status,200,intent+" finish");
    assert.ok([400,401].includes((await post("auth/finish",ctx,payload)).status));
    if (!options.rp) break;
  } while (true);
  const result = await res.json();
  assert.match(res.headers.get("Set-Cookie"),/HttpOnly/);
  return {...result,cookie:cookie(res)};
}
const a=await device(), b=await device(), c=await device();
const signin = () => ceremony(a,"login");
const confirmFor = (user,purpose) => ceremony(a,"verify",user,{purpose});
assert.equal((await request("history")).status,401);
assert.equal((await request("auth/start",{},"POST",{Origin:"https://external.invalid"})).status,403);
assert.equal((await post("auth/start",{},{intent:"recover",key:"0".repeat(48)})).status,400);
let first = await ceremony(a,"register");
const second = await ceremony(b,"register");
assert.notEqual(first.account,second.account);
assert.ok(first.recovery && first.recovery !== second.recovery);
assert.equal((await post("auth/start",first,{intent:"add"})).status,403);
assert.equal((await post("recovery",first,{})).status,403);
const initialKeys = (await (await request("devices",first)).json()).keys;
assert.equal(initialKeys.length,1);
assert.equal((await post("auth/start",first,{intent:"verify",purpose:"remove-"+initialKeys[0].ref})).status,409);
const original = first;
first = await confirmFor(first,"history");
assert.equal((await request("history", original)).status,401);
assert.equal((await request("account",first,"DELETE")).status,403);
const fresh = {...headers, "If-None-Match":"*"};
assert.equal((await request("history", first, "PUT", headers, packet)).status, 428);
assert.equal((await request("history", first, "PUT", fresh, {...packet, events:[{}]})).status, 400);
const record = {version:1, attempts:1, correct:1, streak:1, last:1, due:2};
const event = {id:"q", version:1, at:1, duration_ms:1, concept_id:"", format:"standard", layout:"vertical",
  decoration:"plain", first:true, correct:true, related:false, retrieval:false, order:[]};
for (const fields of [
  {bookmarks:[["q","x",2],["q","",3]]}, {bookmarks:[["q",null,-1]]}, {bookmarks:[["q","",1,"note"]]},
  {notes:[["q","private"]]},
  {records:{q:{...record,privateNote:"not a history field"}}},
  {archived:[{...record,id:"q",privateNote:"not a history field"}]},
  {events:[{...event,event_id:"a".repeat(513)}]},
  {events:[{...event,order:Array(257).fill("x")}]},
  {events:[{...event,extra:"not a history field"}]},
  {preferences:{at:1,values:[true,true,true,true,true],extra:"not a preference"}},
]) assert.equal((await request("history", first, "PUT", fresh, {...packet,...fields})).status,400);
const snapshot = {...packet,records:{q:record},events:[event],archived:[{...record,id:"old"}]};
assert.equal((await request("history", first, "PUT", fresh, snapshot)).status, 204);
assert.equal((await request("history", first, "PUT", fresh, packet)).status, 412);
assert.equal((await request("history", second)).status, 204);
assert.equal((await request("history", {...second,account:first.account})).status, 401);
const saved = await request("history", first);
assert.deepEqual(await saved.json(), snapshot);
const match = {...headers, "If-Match":saved.headers.get("ETag")};
for (const change of [packet, {events:[]}, {events:[{...event,correct:false}]}, {records:{}}, {archived:[]}])
  assert.equal((await request("history",first,"PUT",match,{...snapshot,...change})).status,409);
const updated = await request("history",first,"PUT",match,{...snapshot,
  records:{q:{...record,version:2}}, archived:[...snapshot.archived,{...record,id:"q"}]});
assert.equal(updated.status,204);
match["If-Match"] = updated.headers.get("ETag");
assert.equal((await request("history",first,"GET",{"If-None-Match":match["If-Match"]})).status,304);

assert.equal((await request("history",first,"PATCH",match,["q"])).status,403);
first = await confirmFor(first,"reset");
assert.equal((await request("history",first,"DELETE",match)).status,403);
assert.equal((await request("history",first,"PATCH",match,[])).status,400);
const partial = await request("history",first,"PATCH",match,["q","offline"]);
assert.equal(partial.status,200);
const after = await partial.json();
assert.deepEqual(after.records,{});
assert.deepEqual(after.events,[]);
assert.deepEqual(after.archived,snapshot.archived);
assert.equal(after.resets.ids.q,after.generation);
assert.equal(after.resets.ids.offline,after.generation);
assert.equal((await request("history",first,"PATCH",match,["old"])).status,412);
match["If-Match"] = partial.headers.get("ETag");
assert.equal((await request("history",first,"PUT",match,snapshot)).status,412);
first = await confirmFor(first,"rotate");
const rotated = await (await post("recovery",first,{})).json();
assert.ok(rotated.recovery && rotated.recovery !== original.recovery);
assert.equal((await post("recovery",first,{})).status,403);
assert.equal((await post("auth/start",{},{intent:"recover",key:original.recovery})).status,400);
const another = await signin();
// Two browsers can start with the same backup key. Only the first
// successfully verified replacement may change the account.
const rival = await device();
const interrupted = await post("auth/start",{},{intent:"recover",key:rotated.recovery});
const firstStep = await interrupted.json();
const pending = await post("auth/finish",{cookie:cookie(interrupted)},{
  flow:firstStep.flow, credential:await perform(rival,firstStep.options),
});
assert.equal(pending.status,200);
const pendingStep = await pending.json();
assert.equal((await request("history",another)).status,200);
const recovered = await ceremony(c,"recover",{},{key:rotated.recovery});
const replay = await post("auth/finish",{cookie:cookie(pending)},{
  flow:pendingStep.flow, credential:await perform(rival,pendingStep.options),
});
assert.equal(replay.status,400);
assert.equal(replay.headers.get("Set-Cookie"),null);
assert.equal(recovered.account,first.account);
assert.ok(recovered.recovery && recovered.recovery !== rotated.recovery);
assert.equal((await post("auth/start",{},{intent:"recover",key:rotated.recovery})).status,400);
for (const old of [first,another]) assert.equal((await request("history",old)).status,401);
assert.equal((await request("history",recovered)).status,200);
assert.equal((await request("history",recovered,"DELETE",match)).status,403);
const metadata = JSON.stringify(await (await request("devices",recovered)).json());
assert.ok(!metadata.includes(recovered.recovery) && !metadata.includes("publicKey"));
const stale = await post("auth/start",{},{intent:"login"});
const {flow,options} = await stale.json();
assert.equal((await post("auth/finish",{cookie:cookie(stale)},{flow,credential:await perform(a,options)})).status,400);
first = await ceremony(c,"verify",recovered,{purpose:"history"});
const clear = await request("history", first, "DELETE", match);
assert.equal(clear.status, 200);
assert.notEqual((await clear.json()).generation, "0");
assert.equal((await request("history", first, "PUT", match, packet)).status, 412);
assert.equal((await request("history", first, "PUT", {...headers,"If-Match":clear.headers.get("ETag")}, packet)).status, 412);
assert.equal((await request("logout", first, "POST")).status, 204);
assert.equal((await request("history", first)).status, 401);

const login = () => ceremony(c,"login");
let owner = await login();
assert.equal(owner.account,first.account);
for (let i=0;i<5;i++) owner = await login();
const devices = async user => (await request("devices",user)).json();
const info = await devices(owner);
assert.equal(info.devices.length,5);
assert.ok(info.log.length > 0 && !JSON.stringify(info).includes("token_hash"));
const other = info.devices.find(d => !d.active);
assert.equal((await request("devices/"+other.handle,owner,"DELETE")).status,403);
owner = await ceremony(c,"verify",owner,{purpose:"sessions"});
assert.equal((await request("devices/"+other.handle,owner,"DELETE")).status,204);
assert.equal((await devices(owner)).devices.length,4);
assert.equal((await request("devices",owner,"DELETE")).status,204);
assert.equal((await request("history",owner)).status,401);
owner = await login();
assert.equal((await request("account",owner,"DELETE")).status,403);
owner = await ceremony(c,"verify",owner,{purpose:"account"});
assert.equal((await request("account",owner,"DELETE")).status,204);
assert.equal((await request("history",owner)).status,401);

assert.equal((await post("auth/start",{},{intent:"recover",key:recovered.recovery})).status,400);
console.log("WebAuthn API, replay, CSRF, recovery, history, account isolation and erasure OK");
} finally { await browser.close(); }
