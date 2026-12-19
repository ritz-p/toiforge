const day = 86400000;
const fail = status => new Response(null, {status});
export const idle = 7 * day;
export const purposes = ["link","history","unlink-google","unlink-github","account","sessions"];

export function activity(db, uid, kind, provider) {
  return db.prepare("INSERT INTO activity VALUES (?,?,?,?)").bind(uid, Date.now(), kind, provider);
}
export function track(req, db, uid, digest, purpose, kind, provider, now) {
  const agent = req.headers.get("User-Agent") || "";
  const label = ["Edg","Firefox","Chrome","Safari"].find(v => agent.includes(v + "/")) || "Other";
  return [
    db.prepare("UPDATE sessions SET handle=?,agent=?,last_seen=?,proof=? WHERE token_hash=?")
      .bind(crypto.randomUUID(),label,now,purpose,digest),
    db.prepare(`DELETE FROM sessions WHERE user_id=? AND token_hash<>?
      AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id=? AND token_hash<>?
        ORDER BY last_seen DESC,rowid DESC LIMIT 4)`).bind(uid,digest,uid,digest),
    activity(db,uid,kind,provider),
    db.prepare(`DELETE FROM activity WHERE user_id=? AND rowid NOT IN
      (SELECT rowid FROM activity WHERE user_id=? ORDER BY at DESC,rowid DESC LIMIT 20)`).bind(uid,uid),
  ];
}

export async function manage(req, path, env, user, allowed, providers) {
  const uid = user.user_id, db = env.DB;
  if (path === "/api/devices" && req.method === "GET") {
    const now = Date.now();
    const [devices, log] = await db.batch([
      db.prepare(`SELECT handle,agent,last_seen,handle=? AS active FROM sessions
        WHERE user_id=? AND expires>? AND last_seen>? ORDER BY last_seen DESC`)
        .bind(user.handle,uid,now,now-idle),
      db.prepare("SELECT at,kind,provider FROM activity WHERE user_id=? ORDER BY at DESC,rowid DESC LIMIT 20").bind(uid),
    ]);
    return Response.json({devices:devices.results,log:log.results});
  }
  if (req.method !== "DELETE") return fail(405);
  if (path === "/api/devices" || /^\/api\/devices\/[a-f0-9-]{32,36}$/.test(path)) {
    if (!allowed("sessions")) return fail(403);
    if (path === "/api/devices") {
      await db.prepare("DELETE FROM sessions WHERE user_id=?").bind(uid).run();
    } else {
      const handle = path.split("/").pop();
      if (handle === user.handle) return fail(409);
      await db.prepare("DELETE FROM sessions WHERE user_id=? AND handle=?").bind(uid,handle).run();
    }
    return fail(204);
  }
  const match = /^\/api\/identities\/(google|github)$/.exec(path);
  if (!match) return fail(404);
  const target = match[1], keep = target === "google" ? "github" : "google";
  if (!allowed("unlink-" + target)) return fail(403);
  if (!providers.includes(keep)) return fail(409);
  // Serialize removal with the survivor check. Revoke other sessions on unlink.
  const [removed] = await db.batch([
    db.prepare(`DELETE FROM identities WHERE user_id=? AND provider=?
      AND EXISTS (SELECT 1 FROM identities WHERE user_id=? AND provider=?)
      AND EXISTS (SELECT 1 FROM sessions WHERE token_hash=? AND proof=?)`)
      .bind(uid,target,uid,keep,user.token_hash,"unlink-" + target),
    db.prepare("INSERT INTO activity SELECT ?,?,?,? WHERE changes()>0").bind(uid,Date.now(),"unlink",target),
    db.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash<>? AND changes()>0").bind(uid,user.token_hash),
    db.prepare("UPDATE sessions SET proof=NULL WHERE token_hash=?").bind(user.token_hash),
  ]);
  return fail(removed.meta.changes ? 204 : 409);
}
