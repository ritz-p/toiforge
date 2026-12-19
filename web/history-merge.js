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
      if (!counts.has(g)) counts.set(g, {total:0, right:0, all:true, latest:0});
      const count = counts.get(g);
      count.total++;
      count.latest = Math.max(count.latest, e.at);
      if (e.correct) count.right++;
      else count.all = false;
      // Legacy events predate random attempt IDs. Include the presentation
      // and timing so that independently answered variants remain distinct.
      const k = JSON.stringify([e.id, e.version, e.event_id ||
        [e.at, e.duration_ms, e.variant_id, e.order, e.correct, e.selected_ids]]);
      attempts.set(k, e);
    }
    for (const {id, ...r} of [
      ...data.archived, ...Object.entries(data.records).map(([id, r]) => ({...r, id})),
    ]) {
      const g = group(id, r.version), n = counts.get(g);
      const remaining = r.attempts - (n?.total || 0);
      if (remaining <= 0) continue;
      const correct = Math.min(remaining, Math.max(0, r.correct - (n?.right || 0)));
      const past = n && n.latest >= r.last;
      const streak = !past ? r.streak : n && !n.all ? 0 : Math.max(0, r.streak - n.total);
      if (!g.base || remaining > g.base.attempts ||
          (remaining === g.base.attempts && r.last > g.base.last))
        g.base = {...r, attempts:remaining, correct, streak:Math.min(streak, correct), legacy:!past};
    }
  }

  const events = [...attempts].sort(([a, x], [b, y]) =>
    x.at - y.at || (a < b ? -1 : a > b ? 1 : 0)).map(([, e]) => ({...e}));
  for (const e of events) group(e.id, e.version).ordered.push(e);
  const records = Object.create(null), archived = [];
  for (const {id, version, ordered, base} of groups.values()) {
    const r = base ? {...base} : {version, attempts:0, correct:0, streak:0};
    delete r.legacy;
    for (const e of ordered) {
      e.first = r.attempts === 0;
      if (!e.first) e.related = false;
      if (!base || r.attempts > base.attempts) e.elapsed_ms = e.first || e.at < r.last ? null : e.at - r.last;
      r.attempts++;
      if (e.correct) r.correct++;
      if (base?.legacy && e.at < base.last) continue;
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
  return {schema:2, records, events, archived, preferences};
}
