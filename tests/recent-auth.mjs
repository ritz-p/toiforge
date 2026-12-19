import assert from "node:assert/strict";
import {handle} from "../worker/index.mjs";
import {callback, fresh} from "../worker/auth.mjs";

const now = Date.now();
assert.equal(fresh({authenticated_at:now-601000}), false);
assert.equal(fresh({authenticated_at:now-590000}), true);

// A pre-migration session is still usable for reading history.
// No storage mutation or authorization challenge should be attempted.
const account = "current";
const env = {
  APP_ORIGIN:"https://example.org",
  GITHUB_CLIENT_ID:"test", GITHUB_CLIENT_SECRET:"test",
  ACCOUNT_LIMIT:{limit:async()=>({success:true})},
  DB:{prepare(sql) {
    return {bind:() => ({first:async() => sql.includes("FROM sessions") ?
      {user_id:account, authenticated_at:0} : null})};
  }},
  HISTORY:{get:async()=>null},
};
for (const [method,path,status] of [
  ["GET","history",204], ["DELETE","history",403], ["POST","auth/github",403],
]) {
  const response = await handle(new Request(env.APP_ORIGIN+"/api/"+path, {
    method, headers:{"X-ToiForge":"1","X-Account":account,"X-Link":"1",
      Cookie:"__Host-toi_session=demo", Origin:env.APP_ORIGIN},
  }), env);
  assert.equal(response.status,status);
}
// A link must still be authorized after the external round trip.
const current = {proof:"link",token_hash:"session",user_id:account,authenticated_at:Date.now()};
const linkDB = {prepare(sql) {
  return {bind:() => ({first:async() => sql.includes("FROM challenges") ?
    {session_hash:current.token_hash,intent:"link"} : null})};
}};
const req = new Request(env.APP_ORIGIN+"/api/callback/github?code=test&state=test",
  {headers:{Cookie:"__Host-toi_pkce=demo"}});
const result = await callback(req, {...env,DB:linkDB}, "github", current, async (_, init) => {
  current.authenticated_at = 0;
  return Response.json(init.method === "POST" ? {access_token:"demo"} : {id:1});
});
assert.equal(result.headers.get("Location"),"/history?account=verify-required");
console.log("Sensitive actions require recent authentication");
