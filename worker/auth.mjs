import {limited} from "./guards.mjs";
import {idle,track} from "./sessions.mjs";
const providers = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    profile: "https://openidconnect.googleapis.com/v1/userinfo",
  },
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    profile: "https://api.github.com/user",
  },
};

function credentials(env, provider) {
  return {
    client_id: env[provider.toUpperCase() + "_CLIENT_ID"],
    client_secret: env[provider.toUpperCase() + "_CLIENT_SECRET"],
  };
}
export function enabled(env) {
  return Object.keys(providers).filter(p => Object.values(credentials(env, p)).every(Boolean));
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async value => base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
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
    .bind(await hash(token), now, now-idle).first();
  if (user && user.last_seen < now - 3600000)
    await db.prepare("UPDATE sessions SET last_seen=? WHERE token_hash=? AND last_seen<?").bind(now,user.token_hash,now).run();
  return user;
}

export async function start(env, provider, current, intent, purpose = null) {
  const state = random(), verifier = random(), now = Date.now();
  const challenge = await hash(verifier);
  // The public PKCE challenge must never suffice as the browser cookie.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires<=?").bind(now),
    env.DB.prepare("DELETE FROM sessions WHERE expires<=?").bind(now),
    env.DB.prepare("INSERT INTO challenges(state_hash,browser_hash,provider,session_hash,expires,intent,purpose) VALUES(?,?,?,?,?,?,?)")
      .bind(await hash(state), challenge, provider, current?.token_hash ?? null, now + proofWindow, intent, purpose),
  ]);
  const dest = new URL(providers[provider].authorize);
  dest.search = new URLSearchParams({
    client_id: credentials(env, provider).client_id,
    redirect_uri: env.APP_ORIGIN + "/api/callback/" + provider,
    response_type: "code", state, code_challenge: challenge, code_challenge_method: "S256",
    ...(provider === "google" ? {scope:"openid", prompt:"select_account"} : {prompt:"select_account"}),
  });
  return Response.json({url: dest.href}, {headers: {
    "Set-Cookie": cookie(new URL(env.APP_ORIGIN), "toi_pkce", verifier, 600),
  }});
}

async function identify(env, provider, code, verifier, send) {
  const {token, profile} = providers[provider];
  const headers = {Accept: "application/json", "User-Agent": "ToiForge"};
  const grant = await send(token, {
    method: "POST", headers, redirect: "error",
    body: new URLSearchParams({
      ...credentials(env, provider), code, code_verifier: verifier,
      redirect_uri: env.APP_ORIGIN + "/api/callback/" + provider,
      grant_type: "authorization_code",
    }),
  });
  if (!grant.ok) throw Error();
  const {access_token} = await grant.json();
  if (typeof access_token !== "string" || !access_token) throw Error();
  const result = await send(profile, {
    headers: {...headers, Authorization: "Bearer " + access_token}, redirect: "error",
  });
  if (!result.ok) throw Error();
  const {sub, id} = await result.json();
  if (provider === "google" && typeof sub === "string" && sub.length && sub.length <= 255) return sub;
  if (provider === "github" && Number.isSafeInteger(id) && id > 0) return String(id);
  throw Error();
}

export async function callback(req, env, provider, current, send) {
  const url = new URL(req.url);
  const redirect = (status, token) => {
    const headers = new Headers({Location: "/history?account=" + status});
    headers.append("Set-Cookie", cookie(url, "toi_pkce", "", 0));
    if (token) headers.append("Set-Cookie", cookie(url, "toi_session", token, lifetime));
    return new Response(null, {status: 303, headers});
  };
  const state = url.searchParams.get("state"), code = url.searchParams.get("code");
  const verifier = read(req, "toi_pkce"), db = env.DB;
  if (!state || !verifier || !code) return redirect("failed");
  const match = await db.prepare(
    "DELETE FROM challenges WHERE state_hash=? AND browser_hash=? AND provider=? AND expires>? RETURNING session_hash,intent,purpose"
  ).bind(await hash(state), await hash(verifier), provider, Date.now()).first();
  if (!match || match.session_hash !== (current?.token_hash ?? null)) return redirect("failed");
  if (current ? !["link","verify"].includes(match.intent) : match.intent !== "login")
    return redirect("failed");
  if (match.intent === "link" && (!fresh(current) || current.proof !== "link")) return redirect("verify-required");

  try {
    const subject = await identify(env, provider, code, verifier, send);
    const known = await db.prepare("SELECT user_id FROM identities WHERE provider=? AND subject=?")
      .bind(provider, subject).first();
    // Reverification can only prove an identity already bound to this user.
    // Never turn a failed proof into a new login or an account link.
    if (match.intent === "verify" && known?.user_id !== current.user_id) return redirect("failed");
    if (match.intent === "link" && known) return redirect("conflict");
    if (!current && !known && (env.REGISTRATION_DISABLED === "1" ||
        await limited(env,"signup",req,"SIGNUP_LIMIT"))) return redirect("registration-unavailable");
    const uid = current?.user_id ?? known?.user_id ?? crypto.randomUUID();
    const token = random(), digest = await hash(token), now = Date.now();
    // The proof may expire during the provider round trip.
    if (match.intent === "link" && !fresh(current)) return redirect("verify-required");
    const batch = [];
    if (current) {
      // Recheck the live session inside the transaction. NOT NULL aborts the batch on logout.
      batch.push(db.prepare(`INSERT INTO sessions(token_hash,user_id,expires,authenticated_at) VALUES(?,
        (SELECT user_id FROM sessions WHERE token_hash=? AND expires>?),?,?)`)
        .bind(digest, current.token_hash, now, now + lifetime * 1000, now));
      batch.push(db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(current.token_hash));
    } else {
      if (!known) batch.push(db.prepare("INSERT INTO users VALUES(?,?)").bind(uid, now));
      batch.push(db.prepare("INSERT INTO sessions(token_hash,user_id,expires,authenticated_at) VALUES(?,?,?,?)").bind(digest, uid, now + lifetime * 1000, now));
    }
    if (!known) batch.push(db.prepare("INSERT INTO identities VALUES(?,?,?)").bind(provider, subject, uid));
    batch.push(...track(req, db, uid, digest, match.intent === "verify" ? match.purpose : null, match.intent, provider, now));
    await db.batch(batch);
    const states = {login:"signed-in", link:"linked", verify:"verified"};
    return redirect(states[match.intent], token);
  } catch {
    return redirect("failed");
  }
}

export async function logout(req, db, current) {
  await db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(current.token_hash).run();
  return new Response(null, {status: 204, headers: {
    "Set-Cookie": cookie(new URL(req.url), "toi_session", "", 0),
  }});
}
