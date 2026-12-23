import assert from "node:assert/strict";
import {handle} from "../worker/index.mjs";
import {challenge} from "../worker/guards.mjs";
import {cleanup} from "../worker/privacy.mjs";
const origin = "https://example.org";
const request = (path, token) => new Request(origin+"/api/"+path,{
  headers:{"X-ToiForge":"1",...(token ? {"X-Challenge":token} : {})},
});
const deny = {limit:async()=>({success:false})};
const env = {APP_ORIGIN:origin,ACCOUNT_LIMIT:deny};
for (const path of ["history","session","devices"]) {
  const r = await handle(request(path),env);
  assert.equal(r.status,429);
  assert.ok(r.headers.has("Strict-Transport-Security"));
}
const off = {...env,SYNC_DISABLED:"1"};
assert.equal((await handle(request("history"),off)).status,503);
assert.equal((await (await handle(request("session"),off)).json()).stopped,true);
const burst = {...env,LOGIN_BURST:deny,TURNSTILE_SECRET:"test",TURNSTILE_SITE_KEY:"demo"};
assert.equal((await challenge(request("auth/start"),burst)).status,428);
const verify = hostname => challenge(request("auth/start","demo"),burst,
  async()=>Response.json({success:true,action:"login",hostname}));
assert.equal((await verify("different.invalid")).status,429);
assert.equal(await verify("example.org"),undefined);
let batches = 0;
const mock = {DB:{prepare:()=>({bind(){return this}}),batch:async()=>{batches++;return [{results:[{uid:"old"}]}]}},
  HISTORY:{delete:async()=>{throw Error("offline")}}};
await assert.rejects(cleanup(mock));
assert.equal(batches,1);
mock.HISTORY.delete = async keys => assert.deepEqual(keys,["v1/old.json"]);
await cleanup(mock);
assert.equal(batches,3);
console.log("Headers, rate limits, shutdown, challenge and erasure retry passed");

import {fresh} from "../worker/auth.mjs";
assert.equal(fresh({authenticated_at:Date.now()-600001}),false);
const post = (path,data) => new Request(origin+"/api/"+path,{
  method:"POST",headers:{"X-ToiForge":"1",Origin:origin,"Content-Type":"application/json"},
  body:JSON.stringify(data),
});
const allowed = {limit:async()=>({success:true})};
const noSignup = {...env,ACCOUNT_LIMIT:allowed,REGISTRATION_DISABLED:"1"};
assert.equal((await handle(post("auth/start",{intent:"register"}),noSignup)).status,403);
for (const intent of ["register","recover"])
  assert.equal((await handle(post("auth/start",{intent}),{...env,ACCOUNT_LIMIT:allowed,SIGNUP_LIMIT:deny})).status,429);
assert.equal((await handle(post("auth/start",{intent:"login",data:"X".repeat(33000)}),noSignup)).status,400);
assert.equal((await handle(post("auth/finish",{}),env)).status,429);
assert.equal((await handle(request("auth/start"),noSignup)).status,405);
