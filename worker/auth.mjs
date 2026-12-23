import {limited} from "./guards.mjs";
import {idle,track,purposeOK} from "./sessions.mjs";
import {random, digest, creation, requestOptions, registration, assertion} from "./passkeys.mjs";

const lifetime = 30 * 86400;
const proofWindow = 10 * 60 * 1000;
export const fresh = user => user && user.authenticated_at > Date.now() - proofWindow;
function cookie(url, name, value, seconds) {
  const secure = url.protocol === "https:";
  return (secure ? "__Host-" : "") + name + "=" + value +
    "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" + seconds + (secure ? "; Secure" : "");
}
function read(req, name) {
  const prefix = (req.url.startsWith("https:") ? "__Host-" : "") + name + "=";
  return req.headers.get("Cookie")?.split(";").map(v => v.trim())
    .find(v => v.startsWith(prefix))?.slice(prefix.length);
}

export async function session(req, db) {
  const token = read(req, "toi_session");
  if (!token) return null;
  const now = Date.now();
  const user = await db.prepare("SELECT user_id,token_hash,authenticated_at,proof,handle,last_seen FROM sessions WHERE token_hash=? AND expires>? AND last_seen>?")
    .bind(await digest(token), now, now-idle).first();
  if (user && user.last_seen < now - 3600000)
    await db.prepare("UPDATE sessions SET last_seen=? WHERE token_hash=? AND last_seen<?").bind(now,user.token_hash,now).run();
  return user;
}

export async function logout(req, db, current) {
  await db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(current.token_hash).run();
  return new Response(null, {status: 204, headers: {
    "Set-Cookie": cookie(new URL(req.url), "toi_session", "", 0),
  }});
}

const fail = status => new Response(null,{status});
const ttl = 300;
const canAdd = user => fresh(user) && user.proof === "add";
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),
  b => b.toString(16).padStart(2,"0")).join("").match(/.{6}/g).join("-");
const canonical = value => typeof value === "string" ? value.replace(/[ -]/g,"").toLowerCase() : "";

async function body(req) {
  if (req.headers.get("Content-Type") !== "application/json" || !req.body) throw Error();
  let raw = "";
  for await (const bytes of req.body.pipeThrough(new TextDecoderStream())) {
    raw += bytes;
    if (raw.length > 32768) throw Error();
  }
  return JSON.parse(raw);
}

// A random HttpOnly browser secret and a separate per-request id bind each
// ceremony. No recovery key, account selector or challenge in URLs.
async function issue(env, user, state, options) {
  const secret = random(), flow = random();
  await env.DB.prepare("INSERT INTO challenges VALUES(?,?,?,?,?)")
    .bind(await digest(secret + "." + flow), user?.token_hash ?? null,
      JSON.stringify(state),options.challenge,Date.now()+ttl*1000).run();
  return Response.json({flow,options},{headers:{
    "Set-Cookie":cookie(new URL(env.APP_ORIGIN),"toi_flow",secret,ttl),
  }});
}

async function begin(req, env, user, data) {
  const {intent,purpose} = data;
  const db = env.DB, origin = env.APP_ORIGIN;
  if (!user) {
    if (intent === "login") return issue(env,null,{intent},requestOptions(origin));
    if (intent !== "register" && intent !== "recover") return fail(401);
    if (intent === "register" && env.REGISTRATION_DISABLED === "1") return fail(403);
    if (await limited(env,intent,req,"SIGNUP_LIMIT")) return fail(429);
    const handle = random();
    if (intent === "register")
      return issue(env,null,{intent,handle,uid:crypto.randomUUID()},creation(origin,handle));
    const key = canonical(data.key);
    if (!/^[0-9a-f]{48}$/.test(key)) return fail(400);
    const hash = await digest(key);
    const account = await db.prepare("SELECT id FROM users WHERE recovery_hash=?").bind(hash).first();
    if (!account) return fail(400);
    return issue(env,null,{intent,handle,uid:account.id,hash},creation(origin,handle));
  }
  const uid = user.user_id;
  const {results:keys} = await db.prepare("SELECT id,ref FROM passkeys WHERE user_id=?").bind(uid).all();
  if (intent === "add") {
    if (!canAdd(user)) return fail(403);
    if (keys.length >= 8) return fail(409);
    const handle = random();
    return issue(env,user,{intent,handle,uid},creation(origin,handle,keys.map(k=>k.id)));
  }
  if (intent !== "verify" || !purposeOK(purpose)) return fail(400);
  const allowed = keys.filter(k=>purpose !== "remove-"+k.ref).map(k=>k.id);
  if (!allowed.length) return fail(409);
  return issue(env,user,{intent,purpose,uid,allowed},requestOptions(origin,allowed));
}

async function finish(req, env, user, data) {
  const secret = read(req,"toi_flow");
  if (!secret || !/^[\w-]{43}$/.test(data.flow)) return fail(400);
  const db = env.DB, origin = env.APP_ORIGIN;
  const flow = await db.prepare(`DELETE FROM challenges WHERE nonce=? AND session_hash IS ?
    AND expires>? RETURNING state,challenge`)
    .bind(await digest(secret + "." + data.flow),user?.token_hash ?? null,Date.now()).first();
  if (!flow) return fail(400);
  const state = JSON.parse(flow.state);
  const {intent,handle,purpose} = state;
  const response = data.credential;
  if (intent === "register" && env.REGISTRATION_DISABLED === "1") return fail(403);
  if (intent === "add" && !canAdd(user)) return fail(403);
  if (intent === "login" || intent === "verify") {
    const key = await db.prepare("SELECT * FROM passkeys WHERE id=?").bind(response.id).first();
    if (!key || (user && (user.user_id !== key.user_id || !state.allowed.includes(key.id)))) return fail(400);
    const counter = await assertion(origin,flow.challenge,response,key,!user);
    return commit(req,env,user,{intent,purpose,uid:key.user_id},key,counter);
  }
  // Attestation 'none' by itself is not proof of possession. Confirm the new
  // credential before creating a session or invalidating any existing keys.
  if (!state.pending) {
    const pending = {...await registration(origin,flow.challenge,response),handle};
    return issue(env,user,{...state,pending},requestOptions(origin,[pending.id]));
  }
  const counter = await assertion(origin,flow.challenge,response,state.pending,false);
  return commit(req,env,user,state,state.pending,counter);
}

async function commit(req,env,user,state,key,counter) {
  const {intent,uid,purpose} = state;
  const db = env.DB, now = Date.now(), token = random(), hash = await digest(token);
  const batch = [];
  const add = (sql,...params) => batch.push(db.prepare(sql).bind(...params));
  const recovery = ["register","recover"].includes(intent) ? code() : null;
  const nextHash = recovery && await digest(canonical(recovery));
  if (intent === "register") add("INSERT INTO users(id,created,recovery_hash) VALUES(?,?,?)",uid,now,nextHash);

  // D1 batch is atomic. A stale session, counter, key or recovery hash makes
  // the subquery return NULL, aborting the entire batch via sessions.user_id.
  let source = "SELECT id FROM users WHERE id=?";
  const params = [uid];
  if (intent === "recover") {
    source += " AND recovery_hash=?";
    params.push(state.hash);
  }
  if (user) {
    source += " AND EXISTS (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND expires>? AND last_seen>?";
    params.push(user.token_hash,uid,now,now-idle);
    if (intent === "add") {
      source += " AND proof='add' AND authenticated_at>?";
      params.push(now-proofWindow);
    }
    source += ")";
  }
  if (intent === "login" || intent === "verify") {
    source += " AND EXISTS (SELECT 1 FROM passkeys WHERE id=? AND user_id=? AND counter=? AND ref=?)";
    params.push(key.id,uid,key.counter,key.ref);
  }
  add("INSERT INTO sessions(token_hash,user_id,expires,authenticated_at) VALUES(?,("+source+"),?,?)",
    hash,...params,now+lifetime*1000,now);
  if (intent === "recover") {
    add("UPDATE users SET recovery_hash=? WHERE id=?",nextHash,uid);
    add("DELETE FROM sessions WHERE user_id=? AND token_hash<>?",uid,hash);
    add("DELETE FROM passkeys WHERE user_id=?",uid);
  }
  if (user) add("DELETE FROM sessions WHERE token_hash=?",user.token_hash);
  if (intent === "login" || intent === "verify") {
    add("UPDATE passkeys SET counter=? WHERE id=?",counter,key.id);
  } else {
    add(`INSERT INTO passkeys(id,user_id,ref,handle,publicKey,counter,created)
      VALUES(?,(SELECT id FROM users WHERE id=? AND (SELECT count(*) FROM passkeys WHERE user_id=?)<8),?,?,?,?,?)`,
      key.id,uid,uid,crypto.randomUUID(),key.handle,key.publicKey,counter,now);
  }
  batch.push(...track(req,db,uid,hash,purpose ?? null,intent,now));
  await db.batch(batch);
  return Response.json({account:uid,recovery},{headers:{
    "Set-Cookie":cookie(new URL(env.APP_ORIGIN),"toi_session",token,lifetime),
  }});
}

export async function authenticate(req,env,user,step) {
  try {
    const data = await body(req);
    return await (step === "start" ? begin(req,env,user,data) : finish(req,env,user,data));
  } catch {
    return fail(400);
  }
}

export async function replaceRecovery(db,user) {
  const recovery = code();
  const result = await db.batch([
    db.prepare(`UPDATE users SET recovery_hash=? WHERE id=? AND EXISTS
      (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=? AND proof='rotate'
        AND authenticated_at>? AND expires>?)`)
      .bind(await digest(canonical(recovery)),user.user_id,user.token_hash,user.user_id,Date.now()-proofWindow,Date.now()),
    db.prepare("UPDATE sessions SET proof=NULL WHERE token_hash=?").bind(user.token_hash),
  ]);
  return result[0].meta.changes ? Response.json({recovery}) : fail(403);
}
