import assert from "node:assert/strict";
const origin = process.env.URL;
const id = Date.now();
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
async function begin(provider, user, verify = false) {
  const res = await request("auth/" + provider, user, "POST", verify ? {"X-Verify":"1","X-Purpose":verify === true ? "history" : verify} : user ? {"X-Link":"1"} : {});
  assert.equal(res.status, 200);
  const params = new URL((await res.json()).url).searchParams;
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(params.get("redirect_uri"), origin + "/api/callback/" + provider);
  const session = {cookie:[user?.cookie, cookie(res)].filter(Boolean).join("; ")};
  const query = "?state=" + params.get("state") + "&code=" + id + "." + params.get("code_challenge");
  return {session, query};
}
async function signin(provider, user, expected = "signed-in") {
  const {session,query} = await begin(provider, user);
  const path = "callback/" + provider + query;
  const res = await request(path, session);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("Location"), "/history?account=" + expected);
  assert.equal((await request(path, session)).headers.get("Location"), "/history?account=failed");
  if (expected === "conflict") return;
  assert.match(res.headers.get("Set-Cookie"), /HttpOnly/);
  const logged = {cookie:cookie(res)};
  const info = await (await request("session", logged)).json();
  assert.ok(info.account);
  return {...logged, ...info};
}

assert.equal((await request("history")).status, 401);
assert.equal((await request("auth/google", {}, "POST", {Origin:"https://external.invalid"})).status, 403);
const {query,session} = await begin("google");
for (const [provider, browser] of [["github",session],["google",{}]]) {
  const res = await request("callback/" + provider + query, browser);
  assert.equal(res.headers.get("Location"), "/history?account=failed");
}
let google = await signin("google");
const github = await signin("github");
assert.notEqual(google.account, github.account);
assert.equal((await request("auth/github", google, "POST")).status, 409);
async function confirmFor(user, purpose, via="google") {
  const {session,query} = await begin(via,user,purpose);
  const res = await request("callback/"+via+query, session);
  assert.equal(res.headers.get("Location"),"/history?account=verified");
  return {...user,cookie:cookie(res)};
}
assert.equal((await request("auth/github", google, "POST", {"X-Link":"1"})).status,403);
google = await confirmFor(google,"link");
await signin("github", google, "conflict");
assert.equal((await request("auth/github", google, "POST", {"X-Verify":"1"})).status,409);
assert.equal((await request("auth/google", google, "POST", {"X-Verify":"1","X-Link":"1"})).status,409);
const mismatch = await begin("google", google, true);
const failed = await request("callback/google" + mismatch.query.replace("code=" + id, "code=" + (id+1)), mismatch.session);
assert.equal(failed.headers.get("Location"),"/history?account=failed");
const proof = await begin("google", google, true);
const verified = await request("callback/google" + proof.query, proof.session);
assert.equal(verified.headers.get("Location"),"/history?account=verified");
assert.equal((await request("history", google)).status,401);
google = {...google,cookie:cookie(verified)};
assert.equal((await request("history", google)).status,204);
const headers = {"Content-Type":"application/json"};
const fresh = {...headers, "If-None-Match":"*"};
assert.equal((await request("history", google, "PUT", headers, packet)).status, 428);
assert.equal((await request("history", google, "PUT", fresh, {...packet, events:[{}]})).status, 400);
const record = {version:1, attempts:1, correct:1, streak:1, last:1, due:2};
const event = {id:"q", version:1, at:1, duration_ms:1, concept_id:"", format:"standard", layout:"vertical",
  decoration:"plain", first:true, correct:true, related:false, retrieval:false, order:[]};
for (const fields of [
  {records:{q:{...record,privateNote:"not a history field"}}},
  {archived:[{...record,id:"q",privateNote:"not a history field"}]},
  {events:[{...event,event_id:"a".repeat(513)}]},
  {events:[{...event,order:Array(257).fill("x")}]},
  {events:[{...event,extra:"not a history field"}]},
  {preferences:{at:1,values:[true,true,true,true,true],extra:"not a preference"}},
]) assert.equal((await request("history", google, "PUT", fresh, {...packet,...fields})).status,400);
const snapshot = {...packet,records:{q:record},events:[event],archived:[{...record,id:"old"}]};
assert.equal((await request("history", google, "PUT", fresh, snapshot)).status, 204);
assert.equal((await request("history", google, "PUT", fresh, packet)).status, 412);
assert.equal((await request("history", github)).status, 204);
assert.equal((await request("history", {...github,account:google.account})).status, 401);
const saved = await request("history", google);
assert.deepEqual(await saved.json(), snapshot);
const match = {...headers, "If-Match":saved.headers.get("ETag")};
for (const change of [packet, {events:[]}, {events:[{...event,correct:false}]}, {records:{}}, {archived:[]}])
  assert.equal((await request("history",google,"PUT",match,{...snapshot,...change})).status,409);
const updated = await request("history",google,"PUT",match,{...snapshot,
  records:{q:{...record,version:2}}, archived:[...snapshot.archived,{...record,id:"q"}]});
assert.equal(updated.status,204);
match["If-Match"] = updated.headers.get("ETag");
assert.equal((await request("history",google,"GET",{"If-None-Match":match["If-Match"]})).status,304);
const clear = await request("history", google, "DELETE", match);
assert.equal(clear.status, 200);
assert.notEqual((await clear.json()).generation, "0");
assert.equal((await request("history", google, "PUT", match, packet)).status, 412);
assert.equal((await request("history", google, "PUT", {...headers,"If-Match":clear.headers.get("ETag")}, packet)).status, 412);
assert.equal((await request("logout", google, "POST")).status, 204);
assert.equal((await request("history", google)).status, 401);
assert.equal((await signin("google")).account, google.account);
let owner = await signin("google");
for (let i=0;i<5;i++) owner = await signin("google");
const devices = async user => (await request("devices",user)).json();
const info = await devices(owner);
assert.equal(info.devices.length,5);
assert.ok(info.log.length > 0 && !JSON.stringify(info).includes("token_hash"));
const other = info.devices.find(d => !d.active);
assert.equal((await request("devices/"+other.handle,owner,"DELETE")).status,403);
owner = await confirmFor(owner,"sessions");
assert.equal((await request("devices/"+other.handle,owner,"DELETE")).status,204);
assert.equal((await devices(owner)).devices.length,4);
assert.equal((await request("devices",owner,"DELETE")).status,204);
assert.equal((await request("history",owner)).status,401);
owner = await signin("google");
assert.equal((await request("account",owner,"DELETE")).status,403);
owner = await confirmFor(owner,"account");
assert.equal((await request("account",owner,"DELETE")).status,204);
assert.equal((await request("history",owner)).status,401);
const again = await signin("google");
assert.notEqual(again.account,owner.account);
assert.equal((await request("history",again)).status,204);
console.log("API: login, PKCE, replay, CSRF, isolation, linking conflict, conditional writes, delete, logout passed");
