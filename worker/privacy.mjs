const key = uid => "v1/" + uid + ".json";

export async function closeAccount(env, user) {
  // The trigger enqueues cleanup atomically with the FK cascades.
  const result = await env.DB.prepare(`DELETE FROM users WHERE id=? AND EXISTS (
    SELECT 1 FROM sessions WHERE user_id=users.id AND token_hash=? AND proof='account'
      AND authenticated_at>? AND expires>?)`)
    .bind(user.user_id,user.token_hash,Date.now()-600000,Date.now()).run();
  if (!result.meta.changes) return new Response(null,{status:403});
  let status = 204;
  try { await env.HISTORY.delete(key(user.user_id)); }
  catch { status = 202; }
  const prefix = env.APP_ORIGIN.startsWith("https:") ? "__Host-" : "";
  return new Response(null,{status,headers:{"Set-Cookie":prefix+"toi_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"+(prefix ? "; Secure" : "")}});
}

// Sweep twice to catch a last in-flight conditional write from another device.
export async function cleanup(env) {
  const now = Date.now(), db = env.DB;
  const [pending] = await db.batch([
    db.prepare("SELECT uid FROM erasures WHERE requested<? ORDER BY requested LIMIT 50").bind(now-3600000),
    db.prepare("DELETE FROM sessions WHERE expires<=? OR last_seen<=?").bind(now,now-7*86400000),
    db.prepare("DELETE FROM challenges WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM activity WHERE at<?").bind(now-90*86400000),
  ]);
  if (pending.results.length) {
    await env.HISTORY.delete(pending.results.map(r => key(r.uid)));
    await db.batch(pending.results.map(r => db.prepare("DELETE FROM erasures WHERE uid=?").bind(r.uid)));
  }
}
