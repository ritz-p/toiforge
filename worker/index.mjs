import {limited,challenge} from "./guards.mjs";
import {closeAccount,cleanup} from "./privacy.mjs";
import {manage,purposes} from "./sessions.mjs";
import {enabled, fresh, start, callback, logout, session} from "./auth.mjs";
import {history} from "./history.mjs";

const fail = status => new Response(null, {status});

async function route(req, env, send) {
  const url = new URL(req.url);
  if (url.origin !== env.APP_ORIGIN || (url.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname))) return fail(403);
  const path = url.pathname;
  const oauth = /^\/api\/(auth|callback)\/(google|github)$/.exec(path);
  const stopped = env.SYNC_DISABLED === "1";
  const providers = stopped ? [] : enabled(env);
  const returning = oauth?.[1] === "callback";
  if (!returning && (req.headers.get("X-ToiForge") !== "1" ||
    (req.method !== "GET" && req.headers.get("Origin") !== url.origin))) return fail(403);
  if (stopped && path !== "/api/logout") {
    if (path === "/api/session") return Response.json({providers:[],linked:[],account:null,stopped:true});
    return fail(503);
  }
  if (oauth && !providers.includes(oauth[2])) return fail(404);
  if (oauth) {
    if (await limited(env,oauth[1],req)) return fail(429);
    if (!returning && req.method === "POST") {
      const required = await challenge(req,env,send);
      if (required) return required;
    }
  } else if (path !== "/api/logout" && await limited(env,path === "/api/session" ? "session" : "data",req)) {
    return fail(429);
  }
  const user = await session(req, env.DB);
  const allowed = purpose => !!fresh(user) && user.proof === purpose;
  if (returning && req.method === "GET") return callback(req, env, oauth[2], user, send);
  if (path === "/api/session" && req.method === "GET") {
    const linked = user ? (await env.DB.prepare("SELECT provider FROM identities WHERE user_id=?")
      .bind(user.user_id).all()).results.map(row => row.provider) : [];
    return Response.json({providers, linked, account:user?.user_id ?? null, recent:!!fresh(user), proof:fresh(user) ? user.proof : null});
  }
  if ((req.headers.get("X-Account") || null) !== (user?.user_id ?? null)) return fail(401);
  if (oauth?.[1] === "auth" && req.method === "POST") {
    const link = req.headers.get("X-Link") === "1";
    const verify = req.headers.get("X-Verify") === "1";
    if (!user) return link || verify ? fail(401) : start(env, oauth[2], null, "login");
    if (link === verify) return fail(409);
    const linked = await env.DB.prepare("SELECT 1 FROM identities WHERE user_id=? AND provider=?")
      .bind(user.user_id, oauth[2]).first();
    if (verify !== !!linked) return fail(409);
    if (link && !allowed("link")) return fail(403);
    const purpose = req.headers.get("X-Purpose");
    if (verify && (!purposes.includes(purpose) || purpose === "unlink-" + oauth[2])) return fail(403);
    return start(env, oauth[2], user, verify ? "verify" : "link", verify ? purpose : null);
  }
  if (!user) return fail(401);
  if (/^\/api\/(devices|identities)(\/|$)/.test(path))
    return manage(req,path,env,user,allowed,providers);
  if (path === "/api/account" && req.method === "DELETE")
    return allowed("account") ? closeAccount(env,user) : fail(403);
  if (path === "/api/logout" && req.method === "POST") return logout(req, env.DB, user);
  if (path === "/api/history") {
    if (req.method === "DELETE" && !allowed("history")) return fail(403);
    const operation = req.method === "GET" ? "read:" : "write:";
    if (!(await env.ACCOUNT_LIMIT.limit({key:operation + user.user_id})).success)
      return fail(429);
    const result = await history(req, env.HISTORY, user.user_id);
    if (req.method !== "GET" && result.ok &&
        !await env.DB.prepare("SELECT 1 FROM users WHERE id=?").bind(user.user_id).first()) {
      await env.HISTORY.delete("v1/"+user.user_id+".json");
      return fail(401);
    }
    return result;
  }
  return fail(404);
}

export async function handle(req, env, send = fetch) {
  if (!new URL(req.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
  let response;
  try { response = await route(req, env, send); }
  catch { response = fail(503); }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=()");
  if (req.url.startsWith("https:")) response.headers.set("Strict-Transport-Security","max-age=31536000");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

export default {scheduled(_event,env) { return cleanup(env); }, fetch(req, env) { return handle(req, env); }};
