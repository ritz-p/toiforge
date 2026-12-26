const MAX = 4 * 1024 * 1024;
const natural = n => Number.isSafeInteger(n) && n >= 0;
const string = v => typeof v === "string" && v.length <= 512;
const strings = v => Array.isArray(v) && v.length <= 256 && v.every(string);
const id = v => string(v) && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v);

const only = (obj, keys) => Object.keys(obj).every(key => keys.includes(key));
const recordKeys = ["version","attempts","correct","streak","last","due","last_variant"];
const eventKeys = ["id","version","concept_id","variant_id","exercise","format","at","duration_ms",
  "elapsed_ms","correct","first","related","layout","decoration","retrieval","flipped","shuffled",
  "order","selected_ids","pair_marks","event_id"];

function record(r, archived = false, nested = false) {
  const keys = nested ? recordKeys : [...recordKeys, "prefix"];
  return r && only(r, archived ? [...keys, "id"] : keys)
    && (r.prefix === undefined || (!nested && record(r.prefix,false,true) &&
      r.prefix.version === r.version && r.prefix.attempts < r.attempts &&
      r.prefix.correct <= r.correct && r.prefix.last <= r.last))
    && r.version <= 2147483647 && r.attempts < 2147483647 && [r.version, r.attempts, r.correct, r.streak, r.last, r.due].every(natural)
    && r.attempts && r.version && r.streak <= r.correct && r.correct <= r.attempts
    && r.last <= r.due && r.due <= 8640000000000000
    && (r.last_variant === undefined || string(r.last_variant));
}
function attempt(e) {
  return e && only(e, eventKeys) && e.version <= 2147483647 && id(e.id) && [e.version, e.at, e.duration_ms, e.elapsed_ms ?? 0].every(natural)
    && e.version && e.at <= 8640000000000000
    && [e.concept_id, e.format, e.layout, e.decoration].every(string)
    && [e.first, e.correct, e.related, e.retrieval, e.flipped === undefined ? false : e.flipped, e.shuffled === undefined ? false : e.shuffled]
      .every(v => typeof v === "boolean")
    && [e.event_id, e.variant_id, e.exercise].every(v => v === undefined || string(v))
    && strings(e.order) && (e.selected_ids === undefined || strings(e.selected_ids))
    && (e.pair_marks === undefined || (Array.isArray(e.pair_marks) && e.pair_marks.length <= 256
      && e.pair_marks.every(v => typeof v === "boolean")));
}
function validBookmarks(rows,limit=0) {
  return Array.isArray(rows) && rows.length <= 20000 &&
    rows.every(r => Array.isArray(r) && r.length === 3 && id(r[0]) &&
      (r[1] === null || (limit ? typeof r[1]==="string" && r[1].length<=limit : r[1] === "" || id(r[1]))) && natural(r[2]) && r[2] <= 8640000000000000) &&
    new Set(rows.map(r=>r[0])).size === rows.length;
}
export function valid(data) {
  return data?.schema === 2 && string(data.generation)
    && /^(0|[a-f0-9-]{36})$/.test(data.generation)
    && Object.keys(data).every(k => ["schema","records","events","archived","generation","preferences","bookmarks","notes","labels"].includes(k))
    && (data.labels === undefined || validBookmarks(data.labels,60))
    && (data.notes === undefined || validBookmarks(data.notes,4000))
    && (data.bookmarks === undefined || validBookmarks(data.bookmarks))
    && data.records && typeof data.records === "object" && !Array.isArray(data.records)
    && Object.keys(data.records).length <= 20000 && Object.entries(data.records).every(([k, r]) => id(k) && record(r))
    && Array.isArray(data.events) && data.events.length <= 20000 && data.events.every(attempt)
    && Array.isArray(data.archived) && data.archived.length <= 20000 && data.archived.every(r => id(r?.id) && record(r,true))
    && (data.preferences === undefined || (natural(data.preferences?.at)
      && only(data.preferences, ["at","values"]) && Array.isArray(data.preferences.values) && data.preferences.values.length === 5
      && data.preferences.values.every(v => typeof v === "boolean")));
}

function decoded(stored) {
  return stored.customMetadata?.format === "gzip"
    ? stored.body.pipeThrough(new DecompressionStream("gzip")) : stored.body;
}

// Merging may reorder attempts, recompute derived fields and archive older
// versions. Only an explicit deletion may discard previously synced answers.
const immutable = eventKeys.filter(k => !["first","related","elapsed_ms"].includes(k));
const answer = e => JSON.stringify(immutable.map(k => e[k]));
function totals(data) {
  const result = new Map();
  function add(id, r) {
    const key = id + ":" + r.version;
    result.set(key, Math.max(result.get(key) || 0, r.attempts));
  }
  for (const [id, r] of Object.entries(data.records)) add(id, r);
  for (const r of data.archived) add(r.id, r);
  return result;
}
function retains(previous, next) {
  const counts = totals(next);
  for (const [key, count] of totals(previous))
    if ((counts.get(key) || 0) < count) return false;
  const answers = new Set(next.events.map(answer));
  return previous.events.every(e => answers.has(answer(e)));
}

const fail = status => new Response(null, {status});
export async function history(req, bucket, uid) {
  const includeNotes=req.headers.get("X-Study-Notes")==="1";
  const key = "v1/" + uid + ".json";
  if (req.method === "GET") {
    const etag = req.headers.get("If-None-Match");
    const stored = await bucket.get(key, /^"[a-f0-9]+"$/.test(etag)
      ? {onlyIf:{etagDoesNotMatch:etag.slice(1,-1)}} : {});
    if (!stored) return fail(204);
    if (!stored.body) return new Response(null,{status:304,headers:{ETag:stored.httpEtag}});
    if (!includeNotes && stored.customMetadata?.notes==="1") {
      const data=await new Response(decoded(stored)).json();
      delete data.notes;
      return Response.json(data,{headers:{ETag:stored.httpEtag}});
    }
    return new Response(decoded(stored), {headers: {"Content-Type":"application/json", ETag:stored.httpEtag}});
  }
  if (!["PUT", "DELETE", "PATCH"].includes(req.method)) return fail(405);
  const tag = req.headers.get("If-Match");
  const fresh = req.headers.get("If-None-Match") === "*";
  if (fresh ? tag !== null : !/^"[a-f0-9]+"$/.test(tag)) return fail(428);
  const onlyIf = fresh ? {etagDoesNotMatch:"*"} : {etagMatches:tag.slice(1, -1)};
  let data;
  if (req.method === "DELETE") {
    // A unique empty revision prevents offline devices from resurrecting deleted answers.
    data = {schema:2, generation:crypto.randomUUID(), records:{}, events:[], archived:[]};
  } else {
    if (!req.body || req.headers.get("Content-Type") !== "application/json") return fail(415);
    if (Number(req.headers.get("Content-Length")) > MAX) return fail(413);
    let raw = "", size = 0;
    const decoder = new TextDecoder();
    for await (const chunk of req.body) {
      size += chunk.length;
      if (size > MAX) return fail(413);
      raw += decoder.decode(chunk, {stream:true});
    }
    try { data = JSON.parse(raw + decoder.decode()); } catch { return fail(400); }
    if (req.method === "PATCH") {
      if (fresh || !Array.isArray(data) || !data.length || data.length>20000 || !data.every(id)) return fail(400);
      const remove = new Set(data);
      const previous = await bucket.get(key);
      if (previous?.httpEtag !== tag) {
        await previous?.body.cancel();
        return fail(412);
      }
      data = await new Response(decoded(previous)).json();
      // Keep the last reset revision per question. Offline devices can keep
      // unrelated unsent attempts within the same full-deletion generation.
      const resets = data.resets || {base:data.generation, ids:{}};
      // Even a question with no uploaded attempts may be pending offline.
      if (![...Object.keys(data.records),...data.archived.map(r=>r.id),...data.events.map(e=>e.id)]
          .some(k=>remove.has(k))) return fail(409);
      data.generation = crypto.randomUUID();
      for (const k of remove) {
        delete data.records[k];
        resets.ids[k] = data.generation;
      }
      if (Object.keys(resets.ids).length>20000) return fail(413);
      data.resets = resets;
      data.events = data.events.filter(e=>!remove.has(e.id));
      data.archived = data.archived.filter(r=>!remove.has(r.id));
    } else if (!valid(data) || (!includeNotes && data.notes!==undefined)) return fail(400);
    else if (fresh) {
      if (data.generation !== "0") return fail(412);
    } else {
      const previous = await bucket.get(key);
      if (previous?.httpEtag !== tag || previous.customMetadata?.generation !== data.generation) {
        await previous?.body.cancel();
        return fail(412);
      }
      const stored = await new Response(decoded(previous)).json();
      // Reset markers are server-owned. A PUT cannot create or change them.
      if (stored.resets) data.resets = stored.resets;
      // Older clients do not know this field. Keep the last saved state
      // across their history updates, including removal timestamps.
      for (const field of ["bookmarks","labels","notes"]) {
        if (!stored[field]) continue;
        if (data[field]===undefined) data[field]=stored[field];
        const updated = new Map(data[field].map(([id,,at]) => [id,at]));
        if (stored[field].some(([id,,at]) => !(updated.get(id) >= at))) return fail(409);
      }
      if (JSON.stringify(stored) === JSON.stringify(data))
        return new Response(null,{status:204,headers:{ETag:tag}});
      if (!retains(stored, data)) return fail(409);
    }
  }
  const encoded = JSON.stringify(data);
  if (new TextEncoder().encode(encoded).length > MAX) return fail(413);
  const stream = new Response(encoded).body.pipeThrough(new CompressionStream("gzip"));
  const compressed = await new Response(stream).arrayBuffer();
  const saved = await bucket.put(key, compressed, {
    onlyIf, customMetadata: {generation:data.generation, format:"gzip", notes:data.notes?"1":"0"},
    httpMetadata: {contentType:"application/gzip"},
  });
  if (!saved) return fail(412);
  const headers = {ETag:saved.httpEtag};
  if (!includeNotes) delete data.notes;
  return req.method !== "PUT" ? Response.json(data, {headers}) : new Response(null, {status:204, headers});
}
