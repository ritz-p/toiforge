import {limited,challenge} from "./guards.mjs";
import {closeAccount,cleanup} from "./privacy.mjs";
import {manage} from "./sessions.mjs";
import {fresh, authenticate, logout, session, replaceRecovery} from "./auth.mjs";
import {history} from "./history.mjs";

const fail = status => new Response(null, {status});

async function route(req, env, send) {
  const url = new URL(req.url);
  if (url.origin !== env.APP_ORIGIN || (url.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname))) return fail(403);
  const path = url.pathname;
  const auth = /^\/api\/auth\/(start|finish)$/.exec(path);
  const stopped = env.SYNC_DISABLED === "1";
  if (req.headers.get("X-ToiForge") !== "1" ||
      (req.method !== "GET" && req.headers.get("Origin") !== url.origin)) return fail(403);
  if (stopped && path !== "/api/logout") {
    if (path === "/api/session") return Response.json({account:null,stopped:true});
    return fail(503);
  }
  if (auth) {
    if (req.method !== "POST") return fail(405);
    if (await limited(env,auth[1],req)) return fail(429);
    if (auth[1] === "start") {
      const required = await challenge(req,env,send);
      if (required) return required;
    }
  } else if (path !== "/api/logout" && await limited(env,path === "/api/session" ? "session" : "data",req)) {
    return fail(429);
  }
  const user = await session(req, env.DB);
  const allowed = purpose => !!fresh(user) && user.proof === purpose;
  if (path === "/api/session" && req.method === "GET") {
    return Response.json({account:user?.user_id ?? null, registration:env.REGISTRATION_DISABLED !== "1",
      proof:fresh(user) ? user.proof : null});
  }
  if ((req.headers.get("X-Account") || null) !== (user?.user_id ?? null)) return fail(401);
  if (auth) return authenticate(req,env,user,auth[1]);
  if (!user) return fail(401);
  if (path === "/api/recovery" && req.method === "POST")
    return allowed("rotate") ? replaceRecovery(env.DB,user) : fail(403);
  if (/^\/api\/(devices|keys)(\/|$)/.test(path))
    return manage(req,path,env,user,allowed);
  if (path === "/api/account" && req.method === "DELETE")
    return allowed("account") ? closeAccount(env,user) : fail(403);
  if (path === "/api/logout" && req.method === "POST") return logout(req, env.DB, user);
  if (path === "/api/history") {
    if (req.method === "PATCH" && !allowed("reset")) return fail(403);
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
