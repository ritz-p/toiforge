"use strict";

// Merge attempts, not the totals of two snapshots with a common ancestor.
// Old schema-1 counters have no IDs, so retain the largest untracked prefix.
function mergeHistory(left, right, schedule) {
  const groups = new Map(), attempts = new Map();
  const group = (id, version) => {
    const k = id + ":" + version;
    if (!groups.has(k)) groups.set(k, {id, version, ordered: [], base: null});
    return groups.get(k);
  };
  for (const data of [left, right]) {
    const counts = new Map();
    for (const e of data.events) {
      const g = group(e.id, e.version);
      if (!counts.has(g)) counts.set(g, new Set());
      // Legacy events predate random attempt IDs. Include the presentation
      // and timing so that independently answered variants remain distinct.
      const k = JSON.stringify([e.id, e.version, e.event_id ||
        [e.at, e.duration_ms, e.variant_id, e.order, e.correct, e.selected_ids]]);
      counts.get(g).add(k);
      attempts.set(k, e);
    }
    for (const {id, ...r} of [
      ...data.archived, ...Object.entries(data.records).map(([id, r]) => ({...r, id})),
    ]) {
      const g = group(id, r.version), n = counts.get(g);
      // Preserve the pre-log checkpoint. Independently extended replicas
      // must replay both logged suffixes in timestamp order. Older mixed
      // backups without a checkpoint keep their known aggregate as fallback.
      const remaining = r.attempts - (n?.size || 0);
      if (remaining <= 0) continue;
      const checkpoint = r.prefix || (!n ? r : null);
      const count = checkpoint?.attempts ?? remaining;
      const base = checkpoint || r;
      if (!g.base || count > g.remaining || (count === g.remaining &&
          (checkpoint && g.covered || !!checkpoint === !g.covered && base.last > g.base.last))) {
        g.base = base;
        g.remaining = count;
        g.covered = checkpoint ? undefined : n;
      }
    }
  }

  const events = [...attempts].sort(([a, x], [b, y]) =>
    x.at - y.at || (a < b ? -1 : a > b ? 1 : 0)).map(([key, original]) => {
      const e = {...original}, g = group(e.id, e.version);
      if (!g.covered?.has(key)) g.ordered.push(e);
      return e;
    });
  const records = Object.create(null), archived = [];
  for (const {id, version, ordered, base, covered} of groups.values()) {
    const r = base ? {...base} : {version, attempts:0, correct:0, streak:0};
    if (base && !covered && ordered.length) r.prefix = {...base};
    for (const e of ordered) {
      e.first = r.attempts === 0;
      if (!e.first) e.related = false;
      // A real prefix has a known timestamp even for the first logged
      // answer. A fallback aggregate may already cover later events.
      if (!covered || r.attempts > base.attempts)
        e.elapsed_ms = e.first || e.at < r.last ? null : e.at - r.last;
      r.attempts++;
      if (e.correct) r.correct++;
      if (base && e.at < base.last) continue;
      r.streak = e.correct ? r.streak + 1 : 0;
      r.last = e.at;
      r.last_variant = e.variant_id || "";
      const stage = schedule.stages[Math.min(schedule.stages.length, r.streak) - 1];
      r.due = r.last + (stage?.days ?? schedule.retry_days) * 86400000;
    }
    if (!r.attempts) continue;
    if (records[id]?.version > version) archived.push({id, ...r});
    else {
      if (records[id]) archived.push({id, ...records[id]});
      records[id] = r;
    }
  }
  const preferences = (left.preferences?.at || 0) > (right.preferences?.at || 0)
    ? left.preferences : right.preferences;
  const merged = {schema:2, records, events, archived, preferences};
  if (left.bookmarks || right.bookmarks) {
    merged.bookmarks = mergeBookmarks(left.bookmarks, right.bookmarks);
  }
  for (const field of ["labels","notes"]) {
    if (left[field] || right[field]) merged[field]=mergeBookmarks(left[field],right[field]);
  }
  return merged;
}


// A null presentation is a removal. Keep it across offline merges so an old
// snapshot cannot restore deleted marks. Ties favor removal, then stable ID.
function mergeBookmarks(left = [], right = []) {
  const latest = new Map();
  for (const row of [...left, ...right]) {
    const [id, variant, at] = row;
    const prev = latest.get(id);
    if (!prev || at > prev[2] || (at === prev[2] && prev[1] !== null &&
        (variant === null || variant > prev[1]))) latest.set(id,row);
  }
  return [...latest.values()].sort((a,b) => a[2]-b[2] || (a[0]<b[0] ? -1 : 1));
}
