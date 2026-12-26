"use strict";
const $ = (id) => document.getElementById(id);
const defaults = JSON.parse(document.body.dataset.learning);
const siteURL = document.body.dataset.site;
const assetRoot = siteURL ? "/" : "";
const sync = typeof accountSync === "undefined" ? null : accountSync;
let key = "toideck:history:v1";
const temporary = (() => {
  try { return sessionStorage.getItem("toideck:temporary") === "1"; }
  catch { return false; }
})();
const sets = [];
const childPicks = new Map();
let canMix = false;
let setTitle = "";
let bank,
  byId,
  categories,
  subjectLabels,
  round,
  pos,
  playing = false;
let events = [],
  archived = [],
  started;
let historyData = Object.create(null),
  writable = true;
const levels = { beginner: "初級", intermediate: "中級", advanced: "上級" };
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function button(label, action, cls) {
  const b = el("button", label, cls);
  b.onclick = action;
  return b;
}
function markdown(html, cls) {
  const container = el("div", undefined, cls);
  container.innerHTML = html; // Rendered by Goldmark at build time.
  return container;
}
// Enhance only fenced examples in feedback.
function explanation(html, cls) {
  const content = markdown(html, cls);
  renderVisuals(content);
  for (const code of content.querySelectorAll(
    "pre > code:is(.language-flow, .language-parts)",
  )) {
    const figure = studyFigure(code);
    if (figure) code.parentElement.replaceWith(figure);
  }
  for (const code of content.querySelectorAll("pre > code.language-sequence")) {
    const rows = code.textContent
      .trim()
      .split(/\r?\n/)
      .map((line) => /^([^:]+?) -> ([^:]+?): (.+)$/.exec(line.trim()));
    if (!rows.length || rows.some((row) => !row)) continue;
    const [, left, right] = rows[0];
    if (
      left === right ||
      rows.some(
        ([, from, to]) =>
          !((from === left && to === right) || (from === right && to === left)),
      )
    )
      continue;
    code.parentElement.replaceWith(sequenceFigure(left, right, rows));
  }
  for (const code of content.querySelectorAll("pre > code.language-cidr")) {
    const diagram = call("cidr", { source: code.textContent });
    if (diagram) code.parentElement.replaceWith(cidrFigure(diagram));
  }
  return content;
}

function call(action, params = {}) {
  const result = JSON.parse(
    window.toiforge(JSON.stringify({ action, ...params })),
  );
  if (result.error) throw new Error(result.error);
  return result.value;
}
function notice(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
function record(q) {
  const r = historyData[q.id];
  return r?.version === q.version ? r : null;
}
// History from older backups may have counters but no individual attempts.
// Use only the last known outcome in that case, never reconstruct a sequence.
function recentAnswers() {
  const answers = [];
  const seen = new Set();
  for (let i = events.length - 1; i >= 0; i--) {
    const a = events[i];
    const q = byId.get(a.id);
    if (!q || q.version !== a.version || !record(q)) continue;
    seen.add(a.id);
    const variant = a.variant_id && q.variants?.find(v => v.id === a.variant_id);
    if (a.variant_id && !variant) continue;
    const task = variant?.task;
    answers.push({ q, correct:a.correct, at:a.at, first:a.first, elapsed:a.elapsed_ms, marks:a.pair_marks, count:a.order?.length,
      task, type:task?.type || q.type, variant:a.variant_id || "" });
  }
  for (const q of bank) {
    const r = record(q);
    if (r && !seen.has(q.id))
      answers.push({ q, correct: r.streak > 0, at: r.last });
  }
  return answers.sort((a, b) => b.at - a.at);
}

// Do not attribute a whole matching failure to the question's first concept.
// A concept represented by several rows gets a single observation per attempt.
function topicAnswers(answer) {
  const {marks} = answer;
  const q = answer.task || answer.q;
  if (q.type !== "matching" || !q.choices.some(c => c.concept_id))
    return [[answer.q.concept_id, answer]];
  if (marks?.length !== q.items.length) return [];
  const groups = new Map();
  q.answers.forEach((id,i) => {
    const concept = choiceFor(q,id).concept_id;
    if (!concept) return;
    if (!groups.has(concept) || !marks[i])
      groups.set(concept, {...answer, correct:marks[i], term:q.items[i]});
  });
  return groups;
}

function conceptProgress(answers) {
  const groups = new Map();
  for (const answer of answers) {
    for (const [id, entry] of topicAnswers(answer)) {
      if (!id) continue;
      if (!groups.has(id)) groups.set(id, []);
      const list = groups.get(id);
      if (list.length < 5) list.push(entry);
    }
  }
  const progress = new Map();
  for (const [id, list] of groups) {
    const misses = list.filter(a => !a.correct);
    const recovered = list[0].correct && list[1]?.correct;
    progress.set(id, {
      weak: misses.length >= 2 && !recovered,
      recentMiss: !list[0].correct,
      term: misses[0]?.term,
      practice: recovered && !!list[0].term,
      example: misses[0]?.q,
      missedAt: misses[0]?.at,
      misses: misses.length,
      total: list.length,
    });
  }
  return progress;
}

// Pair marks follow the author's item order, independent of the order of options.
function pairProgress(q, taskID="") {
  const rows = q.items.map((name, index) => ({name, index, total:0, misses:0, streak:0}));
  let remaining = 5;
  for (let i = events.length - 1; i >= 0 && remaining; i--) {
    const a = events[i];
    if (a.id !== q.id || a.version !== q.version || a.pair_marks?.length !== rows.length ||
        (taskID ? a.variant_id!==taskID : byId.get(q.id)?.variants?.some(v => v.id === a.variant_id && v.task))) continue;
    remaining--;
    rows.forEach(row => {
      if (!a.pair_marks[row.index]) row.misses++;
      else if (!row.misses) row.streak++;
      row.total++;
    });
  }
  for (const row of rows) row.weak = row.misses >= 2 && row.streak < 2;
  return rows;
}

function appendPairHistory(panel) {
  const section = el("details", undefined, "weak-topics");
  const list = el("ul");
  let weak = 0;
  for (const q of bank) {
    if (!record(q)) continue;
    for(const v of [null,...(q.variants||[]).filter(v=>v.task?.type==="matching")]) {
    const task=v?.task||q;
    if (task.type!=="matching") continue;
    for (const row of pairProgress({...task,id:q.id,version:q.version},v?.id)) {
      if (!row.total) continue;
      const item = el("li");
      const label = "#" + q.number + " " + row.name + "　" + (row.total - row.misses) + " / " + row.total;
      item.append(button(label, () => start({filter:{ids:[q.id]},mode:"standard",preferred:{[q.id]:v?.id || ""}},"項目の復習"), "link"));
      if (row.weak) {
        weak++;
        item.append(el("b"," 要復習","wrong"));
        list.prepend(item);
      } else list.append(item);
    }
    }
  }
  if (!list.childElementCount) return;
  section.append(el("summary","マッチングの項目別成績（要復習 " + weak + " 件）"),
    el("p","直近5回の正答数 / 回答数。2回誤ると要復習、連続2回正解で解除。項目を押すとその問題を解けます。","muted"),list);
  panel.append(section);
}

function patternScores(questions, attempts) {
  const results = new Map();
  const labels = {paraphrase:"言い換え", application:"応用", reverse:"逆方向", distractors:"誤答の変更"};
  for (const q of questions) {
    if (!q.variants?.length) continue;
    const scores = new Map([["", {name:"通常", right:0, total:0}]]);
    for (const v of q.variants) {
      const name = labels[v.kind];
      const same = q.variants.filter(other => other.kind === v.kind);
      const suffix = same.length > 1 ? " " + (same.indexOf(v) + 1) : "";
      scores.set(v.id,{name:name + suffix, right:0, total:0});
    }
    results.set(q.id,{q,scores});
  }
  for (let i = attempts.length - 1; i >= 0; i--) {
    const a = attempts[i], group = results.get(a.id);
    if (!group || a.version !== group.q.version) continue;
    const score = group.scores.get(a.variant_id || "");
    if (!score || score.total === 5) continue;
    score.total++;
    if (a.correct) score.right++;
  }
  const rows = [];
  for (const {q,scores} of results.values()) {
    const all = [...scores.values()];
    if (!all.some(s => s.total)) continue;
    let status = "判定保留";
    if (all.some(s => s.total >= 2 && s.right / s.total < 0.6)) status = "要復習";
    else if (all.every(s => s.total >= 2 && s.right / s.total >= 0.8)) status = "安定";
    else if (all.every(s => s.total >= 2)) status = "練習中";
    rows.push({q,all,status});
  }
  return rows;
}

function appendPatterns(panel, questions) {
  const rows = patternScores(questions, events);
  if (!rows.length) return;
  const section = el("details", undefined, "weak-topics");
  const count = rows.filter(r => r.status === "要復習").length;
  section.append(el("summary", "出題パターン別の理解度（要復習 " + count + " 問）"),
    el("p", "現在の版で各パターン直近5回の正答率を比較します。2回以上解いて60%未満の型があれば「要復習」。全パターンを2回以上解き、すべて80%以上なら「安定」、それ以外は「練習中」です。記録不足の場合は判定を保留します。", "muted"));
  const list = el("ul");
  for (const {q,all,status} of rows) {
    const row = el("li");
    row.append(button("#" + q.number + " " + q.title, () => start({filter:{ids:[q.id]}}), "link"),
      el("b", " " + status, status === "要復習" ? "wrong" : status === "安定" ? "right" : "muted"),
      el("p", all.map(s => s.name + " " + (s.total ? s.right + "/" + s.total + "（" + Math.round(100 * s.right / s.total) + "%）" : "未回答")).join("　")));
    if (status === "要復習") list.prepend(row);
    else list.append(row);
  }
  section.append(list);
  panel.append(section);
}

function appendWeakTopics(panel, model = study.profile()) {
  if (!defaults.concept_review) return;
  const weak = model.weak;
  if (!weak.length) return;
  const section = el("details", undefined, "weak-topics");
  section.append(
    el("summary", "重点的に復習するテーマ（" + weak.length + "）"),
    el("p", "同じテーマで直近5回までに2回以上誤答。2回連続で正解すると対象から外れます。", "muted"),
  );
  const list = el("ul");
  for (const [id, {example, term, misses, total}] of weak) {
    const entry = el("li", example.categories[0] + " ・ " + (term || example.title) +
      "　直近" + total + "回中" + misses + "回誤答　");
    const pool = [...(model.questions.get(id) || [example])].sort(study.compare(model));
    const pick = pool.find(p=>!record(p)) || pool[0] || example;
    entry.append(el("b","正答率 "+Math.round(100*(total-misses)/total)+"%"),
      el("br"),button("おすすめ　#"+pick.number+" "+pick.title,
        ()=>openResult(pick,null,"重点的に復習するテーマ"),"link"));
    entry.append(button("集中演習", () => study.practice(pool, "苦手な概念の集中演習", {concept:id}), "link"));
    list.append(entry);
  }
  section.append(list);
  panel.append(section);
}

// Only retain fields used by the quiz, including optional fields from older
// versions. Never forward arbitrary metadata from an imported file.
const attemptFields = [
  "id", "version", "concept_id", "variant_id", "exercise", "format",
  "at", "duration_ms", "elapsed_ms", "correct", "first", "related",
  "layout", "decoration", "retrieval", "flipped", "shuffled", "order",
  "selected_ids", "pair_marks", "event_id",
];
const validHistoryID = id => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id);
function parseBackup(raw) {
  const data = JSON.parse(raw);
  if (
    ![1, 2].includes(data?.schema) ||
    !data.records ||
    typeof data.records !== "object" ||
    Array.isArray(data.records)
  )
    throw Error();
  function cleanRecord(id, r, nested = false) {
    if (
      !validHistoryID(id) ||
      !r || r.version > 2147483647 || r.attempts >= 2147483647 ||
      ![r.version, r.attempts, r.correct, r.streak, r.last, r.due].every(
        (i) => Number.isSafeInteger(i) && i >= 0,
      ) ||
      (r.last_variant !== undefined && typeof r.last_variant !== "string") ||
      !r.version ||
      !r.attempts ||
      r.correct > r.attempts ||
      r.streak > r.correct ||
      r.due > 8640000000000000 ||
      r.due < r.last
    )
      throw Error();
    let prefix;
    if (r.prefix !== undefined) {
      if (nested || r.prefix?.version !== r.version || r.prefix.attempts >= r.attempts ||
          r.prefix.correct > r.correct || r.prefix.last > r.last) throw Error();
      prefix = cleanRecord(id,r.prefix,true);
    }
    return {
      ...(prefix ? {prefix} : {}),
      version: r.version,
      attempts: r.attempts,
      correct: r.correct,
      streak: r.streak,
      last: r.last,
      due: r.due,
      ...(r.last_variant ? {last_variant: r.last_variant} : {}),
    };
  }
  const copy = Object.create(null);
  for (const [id, r] of Object.entries(data.records)) copy[id] = cleanRecord(id, r);
  if (data.schema === 1) return { records: copy, events: [], archived: [] };
  if (!Array.isArray(data.events) || !Array.isArray(data.archived))
    throw Error();
  const archived = data.archived.map(r => {
    return {id:r.id, ...cleanRecord(r.id, r)};
  });
  const events = data.events.map(a => {
    if (
      !a || !validHistoryID(a.id) ||
      a.version > 2147483647 || a.at > 8640000000000000 ||
      (a.exercise !== undefined && typeof a.exercise !== "string") ||
      (a.event_id !== undefined && typeof a.event_id !== "string") ||
      ![a.concept_id, a.format, a.layout, a.decoration].every(
        (v) => typeof v === "string",
      ) ||
      ![a.correct, a.first, a.related, a.retrieval].every(
        (v) => typeof v === "boolean",
      ) ||
      (a.variant_id !== undefined && typeof a.variant_id !== "string") ||
      (a.shuffled !== undefined && typeof a.shuffled !== "boolean") ||
      (a.flipped !== undefined && typeof a.flipped !== "boolean") ||
      (a.selected_ids !== undefined && (!Array.isArray(a.selected_ids) ||
        !a.selected_ids.every(id => typeof id === "string"))) ||
      (a.pair_marks !== undefined && (!Array.isArray(a.pair_marks) ||
        !a.pair_marks.every(mark => typeof mark === "boolean"))) ||
      !a.version ||
      ![a.version, a.at, a.duration_ms, a.elapsed_ms ?? 0].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      ) ||
      !Array.isArray(a.order) ||
      !a.order.every((id) => typeof id === "string")
    )
      throw Error();
    const event = {};
    for (const field of attemptFields)
      if (Object.hasOwn(a, field)) event[field] = a[field];
    return event;
  });
  return { records: copy, events, archived };
}
function restore(data) {
  historyData = data.records;
  events = data.events;
  // Backups made before rotation tracked variant IDs in events only.
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i], r = historyData[e.id];
    if (r?.version === e.version && r.last === e.at && r.last_variant === undefined)
      r.last_variant = e.variant_id || "";
  }
  archived = data.archived;
}
function backup() {
  return JSON.stringify({ schema: 2, records: historyData, events, archived });
}
function save() {
  if (temporary) return;
  if (!writable) return;
  try {
    if (sync?.active) sync.save();
    else localStorage.setItem(key, backup());
  } catch {
    if (sync?.active) writable = false;
    notice("履歴を保存できません。設定から JSON を保存してください。");
  }
}
function update(q, answers) {
  const { record: next, event } = call("grade", {
    id: q.id,
    answers,
    records: historyData,
    attempt: {
      at: Date.now(),
      duration_ms: Math.round(performance.now() - started),
      layout: window.matchMedia("(max-width: 680px)").matches
        ? "vertical"
        : q.layout,
      decoration: q.decoration,
      retrieval: q.retrieval,
      flipped: q.flipped,
      order: q.choices.map((c) => c.id),
    },
  });
  const old = historyData[q.id];
  if (old && old.version !== q.version) archived.push({ id: q.id, ...old });
  if (old?.version === q.version) {
    if (old.prefix) next.prefix = old.prefix;
    else if (!events.some(e => e.id === q.id && e.version === q.version)) next.prefix = old;
  }
  historyData[q.id] = next;
  if (!event.correct || q.type === "matching" || q.type === "single" || q.choices.some(c=>c.confused_with)) event.selected_ids = [...answers];
  if (sync && crypto.randomUUID) event.event_id = crypto.randomUUID();
  events.push(event);
  save();
  return event.correct;
}
function display(id, title, subtitle) {
  for (const name of ["library", "book", "setup", "quiz", "history", "settings"])
    $(name).hidden = name !== id;
  $("intro").hidden = id === "quiz";
  $("today").hidden = true;
  if (id === "library" || (id === "setup" && !sets.length)) {
    showToday();
    $("today").hidden=!!normalizeSearch($("find").value) || hasSearchFilters();
    showBookmarks($(id));
    showCheckpoint($(id));
  }
  $("heading").textContent = title || "";
  $("subtitle").textContent = subtitle || "";
  $("home").classList.toggle("active", id !== "history" && id !== "settings");
  $("preferences").classList.toggle("active", id === "settings");
  $("records").classList.toggle("active", id === "history");
  window.scrollTo(0, 0);
  if (id !== "quiz") navigate(id);
}
function pauseTimer() {
  if (playing && pos === session.grades.length && started !== undefined) {
    session.elapsed = performance.now() - started;
    started = undefined;
    saveSessions();
  }
}
function leave() {
  if (
    playing &&
    !confirm("演習を終了しますか？ 採点済みの回答は履歴に残ります。")
  )
    return false;
  pauseTimer();
  if (playing) sync?.flush();
  playing = false;
  return true;
}
// Track at most one observation per source concept per attempt. A different
// task may reuse the same choice IDs, so never project it onto the base.
function confusions() {
  const windows = new Map(), result = new Map();
  if (!defaults.concept_review) return result;
  for (let i=events.length-1; i>=0; i--) {
    const e=events[i], p=byId.get(e.id);
    if (!p || p.version!==e.version || !record(p)) continue;
    const v=e.variant_id && p.variants?.find(v=>v.id===e.variant_id);
    if (e.variant_id && !v) continue;
    const q=v?.task || p;
    const rows=new Map();
    if (q.type==="matching" && q.choices.some(c=>c.concept_id)) {
      if (e.selected_ids?.length!==q.answers.length) continue;
      for (const [j,id] of q.answers.entries()) {
        const a=choiceFor(q,id), b=q.choices.find(c=>c.id===e.selected_ids[j]);
        if (!a.concept_id || !b) continue;
        const other=b.concept_id;
        if (id===b.id) {
          if (!rows.has(a.concept_id)) rows.set(a.concept_id,true);
        } else if (!rows.get(a.concept_id)?.other) {
          // Prefer the first cross-concept error over any same-concept
          // misses, regardless of their order within this attempt.
          rows.set(a.concept_id,other && other!==a.concept_id ?
            {other, source:p.id, term:q.items[j], contrast:q.items[q.answers.indexOf(b.id)], a,b} : false);
        }
      }
    } else if (p.concept_id) {
      const b=!v?.choices?.length && q.choices.find(c=>c.id===e.selected_ids?.[0]);
      const a=q.choices.find(c=>c.id===q.answers[0]);
      rows.set(p.concept_id,e.correct || (b?.confused_with ? {other:b.confused_with,source:p.id,a,b} : false));
    }
    for (const [id,value] of rows) {
      if (!windows.has(id)) windows.set(id,[]);
      const recent=windows.get(id);
      if (recent.length<5) recent.push(value);
    }
  }
  for (const [id,recent] of windows) {
    for (const [i,x] of recent.entries()) {
      if (x===true && recent[i+1]===true) break;
      if (x?.other && recent.slice(0,i).some(y=>y?.other===x.other)) {
        result.set(id,recent.find(y=>y?.other===x.other));
        break;
      }
    }
  }
  return result;
}

function compareConcepts(box,q) {
  const pairs=confusions(), ids=new Set([q.concept_id,...q.choices.map(c=>c.concept_id)]);
  const found=[...ids].find(id=>pairs.has(id));
  if (!found) return;
  const {a,b,term,contrast,source}=pairs.get(found);
  if(byId.get(source)?.chunk) {
    hydrate([source]).then(()=>{
      if(box.isConnected) compareConcepts(box,q);
    }).catch(()=>{}); // A related book may not be saved for offline use.
    return;
  }
  const section=el("section",undefined,"worked-example");
  section.append(el("h3","混同しやすい組み合わせ"));
  for (const [choice,label] of [[a,term],[b,contrast]]) {
    if (label) section.append(el("strong",label));
    section.append(markdown(choice.text));
    if (!label) section.append(markdown(choice.explanation));
  }
  box.append(section);
}

function appendRelated(box,q) {
  const origin = byId.get(q.id);
  const concepts = p=>new Set([p.concept_id,...p.choices.map(c=>c.concept_id)].filter(Boolean));
  const keys = concepts(origin);
  const direct = [], itemMatches = [], alternatives = [];
  for (const p of bank) {
    if (p.id === q.id) continue;
    if (origin.concept_id && p.concept_id === origin.concept_id) direct.push(p);
    else if ([...concepts(p)].some(k=>keys.has(k))) itemMatches.push(p);
    else if (p.tags?.some(t=>origin.tags?.includes(t))) alternatives.push(p);
  }
  const order = study.compare(study.profile());
  const links = [direct, itemMatches, alternatives].flatMap(group => group.sort(order));
  if (!links.length) return;
  const list = el("nav",undefined,"related-links");
  list.setAttribute("aria-label","関連問題");
  list.append(el("h3","関連問題"));
  const add = (list,p) => {
    const title = "#"+p.number+"　"+p.title;
    if (siteURL) {
      const link = el("a",title);
      link.href = questionPath(p);
      link.target = "_blank";
      link.rel = "noopener";
      link.append(el("small","（別タブ）"));
      list.append(link);
    } else list.append(button(title,()=>start({filter:{ids:[p.id]},shuffle:false}),"link"));
  }
  links.slice(0,3).forEach(p=>add(list,p));
  if (links.length>3) {
    const more = el("details");
    more.append(el("summary","ほかの関連問題 "+(links.length-3)+"問"));
    more.ontoggle = () => {
      if (more.open && more.childElementCount===1)
        links.slice(3).forEach(p=>add(more,p));
    };
    list.append(more);
  }
  box.append(list);
}

function shareQuestion(q, current = false) {
  const wrap = el("div", undefined, "share-question");
  const url = siteURL + questionPath(q);
  wrap.append(copyControl("リンクをコピー", url, "問題の共有リンク"));
  if (current) {
    const params = new URLSearchParams({version:String(q.version), variant:q.variant_id || ""});
    const exact = url + "?" + params;
    wrap.append(copyControl("このパターンのリンクをコピー", exact, "パターンの共有リンク"));
    const report = el("details");
    report.append(el("summary", "誤りを報告"),
      el("p", "報告用の情報をコピーし、気づいた点を添えてサイト運営者にお知らせください。解答や履歴は含みません。自動送信はしません。"));
    const text = ["問題 #" + q.number, "版 " + q.version, "パターン " + (q.variant_id || "通常"),
      "形式 " + q.type, exact, "気づいた点　"].join("\n");
    report.append(copyControl("報告用の情報をコピー", text, "報告用の情報", true));
    wrap.append(report);
  }
  return wrap;
}
function copyControl(label, url, description, multiline = false) {
  const wrap = el("div", undefined, "share-question");
  const status = el("span", "", "muted");
  status.setAttribute("role", "status");
  const field = el(multiline ? "textarea" : "input");
  field.readOnly = true;
  field.hidden = true;
  field.value = url;
  field.setAttribute("aria-label", description);
  field.onfocus = () => field.select();
  let timer;
  const copy = button(label, async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(url);
      field.hidden = true;
      status.textContent = "コピーしました";
      timer = setTimeout(() => { status.textContent = ""; }, 3000);
    } catch {
      status.textContent = "下の内容を選択してコピーしてください";
      field.hidden = false;
      field.focus();
      field.select();
    }
  }, "link");
  copy.type = "button";
  wrap.append(copy, status, field);
  return wrap;
}
function subjectKey(q) {
  return subjectLabels[q.categories[0]];
}

// Up to eight different questions per subject. Repeating a single item
// cannot by itself promote the learner to the next level.
function subjectLevels(answers) {
  const seen = new Set(), subjects = new Map();
  for (const {q, correct} of answers) {
    if (seen.has(q.id)) continue;
    seen.add(q.id);
    const subject = subjectKey(q);
    if (!subjects.has(subject)) subjects.set(subject, []);
    const sample = subjects.get(subject);
    if (sample.length < 8) sample.push({ correct, rank: difficultyRank[q.difficulty] });
  }
  const levels = new Map();
  for (const [subject, sample] of subjects) {
    if (sample.length < 3) continue;
    const right = sample.filter(a => a.correct);
    const strong = right.length / sample.length >= 0.75;
    const harder = right.filter(a => a.rank >= 1).length;
    levels.set(subject, strong ? (harder >= 3 ? 2 : 1) : 0);
  }
  return levels;
}

function distance(q, targets, model) {
  const target = targets.get(subjectKey(q)) ?? 0;
  return Math.abs(target - (model ? study.rank(q,model) : difficultyRank[q.difficulty]));
}

// For ordinary single-book samples keep the existing random draw, but
// narrow its pool when there is enough evidence. Never narrow explicit
// filters, a full run, a category mix or a requested presentation mode.
function bookPool(ids, count) {
  if (!count || count >= ids.length || $("mode").value !== "standard") return ids;
  const answers = recentAnswers();
  const targets = subjectLevels(answers);
  const model = study.profile(answers);
  const pool = ids.map(id => byId.get(id));
  if (!pool.every(q => targets.has(subjectKey(q)))) return ids;
  const now = Date.now();
  const score = q => {
    const r = record(q);
    if (r && study.deadline(q,r,model) <= now) return -1;
    return distance(q, targets, model) + (r ? 3 : 0);
  };
  return pool.map(q => ({ id: q.id, rank: score(q), draw: Math.random() }))
    .sort((a, b) => a.rank - b.rank || a.draw - b.draw)
    .slice(0, count)
    .map(x => x.id);
}

function todayPlan(now) {
  const due = [], missed = [], peers = [], fresh = [];
  const answers = recentAnswers();
  const targets = subjectLevels(answers);
  const model = study.profile(answers);
  const progress = model.progress;
  // A single recent error warrants a first transfer exercise. Reserve a
  // separate slot for repeated difficulty, even after a correct retry.
  const candidates = new Map();
  for (const q of bank) {
    const r = record(q);
    const topic = progress.get(q.concept_id);
    if (r && study.deadline(q,r,model) <= now) due.push(q);
    else if (r && !r.streak) missed.push(q);
    else if (topic?.practice && !r && q.type !== "matching") {
      const old = candidates.get(q.concept_id);
      if (!old || distance(q,targets) < distance(old,targets)) candidates.set(q.concept_id,q);
    }
    else if (!(q.type === "matching" && q.choices.some(c => c.concept_id)) && topic && (topic.weak || topic.recentMiss) &&
      topic.example.id !== q.id && (!r || (topic.weak && r.last < topic.missedAt))) {
      const old = candidates.get(q.concept_id);
      const rank = item => topic.weak ? study.rank(item,model) : distance(item, targets,model);
      const prior = old && record(old);
      if (!old || (prior && !r) || (!!r === !!prior &&
          (rank(q) < rank(old) || (rank(q) === rank(old) && r && r.last < prior.last))))
        candidates.set(q.concept_id, q);
    }
    if (!r) fresh.push(q);
  }
  const pairs=confusions();
  const priority = q => pairs.has(q.concept_id) ? 2 : progress.get(q.concept_id)?.weak ? 1 : 0;
  peers.push(...candidates.values());
  peers.sort((a, b) => priority(b) - priority(a) || Number(!!record(a)) - Number(!!record(b)));
  const earliest = (a, b) => study.deadline(a,record(a),model) - study.deadline(b,record(b),model);
  due.sort(earliest);
  missed.sort((a, b) => priority(b) - priority(a) || earliest(a, b));
  // After review slots, prefer an appropriate next step in a practised
  // subject. A cold start begins with the fundamentals.
  fresh.sort((a, b) => distance(a, targets) - distance(b, targets)
    || Number(targets.has(subjectKey(b))) - Number(targets.has(subjectKey(a))));
  // Reserve at most one additional place for a foundation. If it is
  // already in a review queue, keep its original label and count it once.
  const basics = [];
  const first = [due[0], missed[0], peers[0]].filter(Boolean);
  const used = new Set([...due,...missed,...peers]);
  const pool = model.basics[0]?.pool;
  if (pool && !pool.some(item => first.includes(item))) {
    const q = study.easiest(pool, model)[0];
    if (!used.has(q)) basics.push(q);
    first.push(q);
  }
  const plans=study.nextExercises(model,now,pairs);
  const selectedPlans=plans.slice(0,2);
  for(const {q} of selectedPlans){
    if(!used.has(q) && !basics.includes(q)) peers.push(q);
    first.push(q);
  }
  const items = [...new Set([...first, ...due, ...missed, ...peers, ...fresh])].slice(0, 10);
  return { due, missed, peers, basics, items, selectedPlans };
}
function showToday() {
  const panel = $("today");
  const { due, missed, peers, basics, items, selectedPlans } = todayPlan(Date.now());
  // Count only the questions in this round, not the entire review queue.
  const selected = new Set(items);
  const count = group => group.filter(q => selected.has(q)).length;
  const counts = [["期限到来", count(due)], ["期限前の誤答", count(missed)], ["類題", count(peers)], ["基礎", count(basics)]];
  const reviewCount = counts.reduce((sum, [, n]) => sum + n, 0);
  panel.replaceChildren();
  panel.hidden = false;
  const summary = el("div");
  panel.classList.toggle("no-review", !reviewCount);
  summary.append(el("h2", reviewCount ? "今日の復習" : items.length ? "新しい問題" : "今日の復習は完了しました"));
  if (reviewCount) {
    counts.push(["新問", items.length - reviewCount]);
    const breakdown = el("p", undefined, "muted today-counts");
    for (const [name, n] of counts) {
      if (n) breakdown.append(el("span", name + " " + n + "問"));
    }
    summary.append(breakdown);
  }
  panel.append(summary);
  if (!items.length) return;
  const reasons=Object.fromEntries(items.map(q=>[q.id,
    due.includes(q)?"復習予定日を迎えた問題です。":
    missed.includes(q)?"直近で間違えた問題を、予定日より前に確認します。":
    peers.includes(q)?"苦手な概念を別の問題で確認します。":
    basics.includes(q)?"つまずいた問題の前提知識を確認します。":
    "まだ解いていない問題です。"]));
  const overrides=Object.create(null);
  for(const {q,reason,variant} of selectedPlans){
    reasons[q.id]=reason;
    if(variant!==undefined) overrides[q.id]=variant;
  }
  const label = reviewCount ? "今日の復習" : "新しい問題";
  panel.append(button(items.length + "問を始める →", () => {
    const ids = items.map(q => q.id);
    start({ filter: {ids}, shuffle: false, reasons, overrides }, label, ids);
  }, "primary"));
}
function home() {
  if (!leave()) return;
  if (!sets.length) return showFilters();
  display("library", "問題集");
  $("explore").querySelector("#custom").after($("learning"));
  showSearch();
}
function showFilters() {
  $("sampleNote").after($("learning"));
  if (!sets.length) showSearch();
  display(
    "setup",
    sets.length ? "条件で絞り込む" : "今日の演習",
    sets.length
      ? "「演習」で問題集の一覧に戻れます。"
      : "条件を選んで、自分だけの問題セットをつくろう。",
  );
  if (sets.length)
    $("filters")
      .querySelector(".counts :checked")
      .focus({ preventScroll: true });
  preview();
}
function analysisPanel(stats, model = study.profile()) {
  const panel = el("section", undefined, "breakdown");
  panel.append(
    el("h3", "回答の内訳"),
    el(
      "p",
      "新しい記録のみ・全バージョン。初見の類題は初見にも含まれます。",
      "muted",
    ),
  );
  if (!events.length) {
    panel.append(el("p", "判定保留　個別の回答記録がありません。"));
    return panel;
  }
  const groups = [
    ["初見と復習", stats.groups, ["初見", "復習", "初見の類題"]],
    [
      "出題形式",
      stats.formats,
      ["通常", "言い換え", "誤答の入れ替え", "類題優先", "応用", "逆方向",
        ...Object.keys(stats.formats).filter(k => k.includes("（")).sort()],
    ],
    ["表示の比較", stats.design, ["標準表示", "配置・装飾の変化あり"]],
    ["想起練習", stats.retrieval, ["すぐに表示", "想起あり"]],
    ["選択肢の配置", stats.layouts, ["縦並び", "2 列", "横並び"]],
    ["同一設問の選択肢順", stats.order, ["前回と同じ順", "前回と異なる順"]],
    [
      "前回の回答からの間隔",
      stats.intervals,
      ["1 日未満", "1–2 日", "3–6 日", "7–13 日", "14–29 日", "30 日以上"],
    ],
    ["概念別", stats.concepts, Object.keys(stats.concepts).sort()],
  ];
  panel.append(
    el(
      "p",
      "正答数 / 回答数を表示。1 件以下は判定保留です。正答率だけでは定着や表示の効果を判断できません。",
      "muted",
    ),
  );
  const cards = el("div", undefined, "metrics");
  for (const [name, values, labels] of groups) {
    const card = el("section", undefined, "metric");
    card.append(el("h4", name));
    const available = labels.filter((k) => Object.hasOwn(values, k));
    if (!available.length) continue;
    for (const label of available) {
      const score = values[label];
      const row = el("div", undefined, "metric-row");
      const rate = Math.round((100 * score.correct) / score.total);
      row.append(
        el("span", values === stats.concepts ? (model.topics.get(label)?.name || "その他の概念") : label),
        el("span", score.correct + " / " + score.total + "　" + rate + "%"),
      );
      const bar = el("meter");
      bar.max = 100;
      bar.value = rate;
      bar.setAttribute("aria-hidden", "true");
      row.append(bar);
      if (score.total < 2) row.append(el("small", "判定保留", "muted"));
      card.append(row);
    }
    cards.append(card);
  }
  panel.append(cards);
  return panel;
}
function dropAnswers(data,ids) {
  for (const id of ids) delete data.records[id];
  data.events = data.events.filter(e=>!ids.has(e.id));
  data.archived = data.archived.filter(r=>!ids.has(r.id));
}
function forgetRounds(ids) {
  const state = resetState();
  const revision = state.revision+1;
  const questions = new Set(ids);
  for (const id of ids) state.questions[id] = revision;
  writeStudy("round-resets",{revision,questions:state.questions});
  discardRounds(data=>data?.saved?.some?.(q=>questions.has(q?.id)));
}
function discardRounds(affected) {
  const owners = roundOwners();
  const discard = data=>{
    if (!data || !affected(data)) return false;
    owners.delete(data.id);
    return true;
  };
  if (discard(readStudy("round"))) writeStudy("round",null);
  if (!temporary) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(roundsKey) || "[]");
      sessionStorage.setItem(roundsKey,JSON.stringify(saved.filter(([,s])=>!discard(s))));
    } catch {}
  }
  for (const [id,s] of sessions) if (discard(s)) sessions.delete(id);
  writeStudy("owners",[...owners]);
  if (session && affected(session)) {
    playing = false;
    started = undefined;
    session = null;
    if (!$("quiz").hidden) {
      $("quiz").replaceChildren();
      $("quiz").onkeydown = null;
      home();
      notice("履歴がリセットされたため演習を終了しました。");
    }
  }
}
function resetButton(ids,title,refresh,book=false) {
  const label = book ? "問題集全体の回答履歴をリセット" : "回答履歴をリセット";
  const control = button(label,async()=>{
    const count = ids.filter(id=>historyData[id]).length;
    const before = backup();
    const scope = sync?.active ? "同期中の全端末" : "この端末";
    if (!count || !confirm(title+"\n"+scope+"で回答済みの"+count+"問の履歴（過去の版を含む）と該当する演習の再開情報を消します。他の問題集と共通の問題にも反映されます。メモとブックマークは残ります。元に戻せません。続けますか？")) return;
    control.disabled = true;
    try {
      if (!writable) throw Error();
      if (sync?.active) await sync.resetAnswers(ids,before);
      else {
        const data = JSON.parse(before);
        dropAnswers(data,new Set(ids));
        if (!temporary) {
          const disk = localStorage.getItem(key);
          if (!disk || JSON.stringify(parseBackup(disk))!==JSON.stringify(parseBackup(before))) throw Error();
          localStorage.setItem(key,JSON.stringify({schema:2,...data}));
        }
        restore(parseBackup(JSON.stringify(data)));
        forgetRounds(ids);
      }
      if (control.isConnected && !control.closest("[hidden]")) refresh();
      notice("対象の回答履歴をリセットしました。");
    } catch {
      control.disabled = false;
      notice("リセットを確認できませんでした。同期を有効にして履歴を再読み込みし、もう一度お試しください。");
    }
  },"link reset-answers");
  control.setAttribute("aria-label",title+" の"+label);
  return control;
}
function scoreBar(label,right,total) {
  const row = el("div",undefined,"score-bar");
  const bar = el("progress");
  bar.max = total;
  bar.value = right;
  bar.setAttribute("aria-label",label+"の正答率");
  row.append(el("span",label),bar,el("b",right+"/"+total+"（"+Math.round(100*right/total)+"%）"));
  return row;
}
function historyCharts(panel,rows) {
  const days = new Map(), topics = new Map();
  for (const e of events) {
    const q = byId.get(e.id);
    if (!q || e.version!==q.version || !record(q)) continue;
    const date = new Date(e.at).toLocaleDateString("ja-JP");
    const day = days.get(date) || {right:0,total:0,at:e.at};
    day.right += Number(e.correct);
    day.total++;
    days.set(date,day);
  }
  for (const q of rows) {
    const name = subjectKey(q) || q.categories[0] || "その他";
    const group = topics.get(name) || {right:0,total:0};
    group.right += record(q).correct;
    group.total += record(q).attempts;
    topics.set(name,group);
  }
  const chart = el("details",undefined,"insights history-chart");
  chart.append(el("summary","正答率の推移と分野別の成績"));
  if (days.size) {
    chart.append(el("h3","直近の学習日（現行版の回答ログ・最大7日）"));
    for (const [name,d] of [...days].sort((a,b)=>a[1].at-b[1].at).slice(-7))
      chart.append(scoreBar(name,d.right,d.total));
  }
  chart.append(el("h3","分野別（現行版の全回答）"));
  for (const [name,g] of [...topics].sort((a,b)=>b[1].total-a[1].total))
    if (g.total) chart.append(scoreBar(name,g.right,g.total));
  panel.append(chart);
}
function showHistory() {
  if (!leave()) return;
  const rows = bank.filter(record);
  const sum = (prop) => rows.reduce((n, q) => n + record(q)[prop], 0);
  const count = sum("attempts"),
    right = sum("correct");
  display(
    "history",
    "学習履歴",
    temporary ? "共有端末モード ・ 再読み込みすると今回の記録は消えます。" : sync?.active ? "ログイン中のアカウントの記録です。" : "このブラウザに保存された記録です。",
  );
  const panel = $("history");
  panel.replaceChildren(
    el("h2", rows.length + " / " + bank.length + " 問に回答"),
    el("p", count ? "回答 " + count + " 回　正解 " + right + " 回　正答率 " +
      Math.round((right / count) * 100) + "%" : "問題を解くと、ここで成績を確認できます。"),
  );
  const model = study.profile();
  if (count) historyCharts(panel,rows);
  if (rows.length || events.length) {
    const trends = el("details", undefined, "insights history-trends");
    trends.append(el("summary", "学習の傾向と回答の内訳"));
    appendWeakTopics(trends, model);
    study.report(trends, model);
    appendPairHistory(trends);
    appendPatterns(trends, rows);
    if (events.length) trends.append(analysisPanel(call("stats", { events }), model));
    panel.append(trends);
  }
  panel.append(mistakeNotebook());
  if (!temporary) panel.append(noteIndex());
  if (!rows.length) return;
  panel.append(el("h3", "問題別の履歴"));
  const more=button("さらに20問表示",appendRows,"link");
  const recent=rows.sort((a,b)=>record(b).last-record(a).last);
  let shown=0;
  function appendRows(){
    more.remove();
    for (const q of recent.slice(shown,shown+20)) {
    const r = record(q),
      row = el("div", undefined, "item");
    const title = el("b", q.title);
    const estimate = model.items.get(q.id)?.difficulty;
    if (estimate != null)
      title.append(el("small","教材 " + levels[q.difficulty] + " ・ 体感 " + ["初級","中級","上級"][estimate],"personal-level"));
    row.append(
      title,
      el("span", r.correct + " / " + r.attempts + " 正解"),
      el(
        "span",
        "次回 " + new Date(study.deadline(q,r,model)).toLocaleDateString("ja-JP"),
        "muted",
      ),
    );
      const variant=q.variants?.find(v=>v.id===r.last_variant);
      const actions=el("div",undefined,"study-tools history-actions");
      const read=el("details",undefined,"past-answer");
      read.append(el("summary","解説を見る"));
      read.ontoggle=async()=>{
        if (!read.open || read.childElementCount>1) return;
        try {
          if (q.chunk) await hydrate([q.id]);
          if (!read.open || read.childElementCount>1) return;
          const task=presentation(q,q.variants?.find(v=>v.id===r.last_variant));
          const prompt=markdown(task.question,"prompt");
          codeTools(prompt,task);
          if (task.situation) prompt.append(markdown(task.situation));
          if (task.diagram?.rows) prompt.append(el("pre",task.diagram.rows.join("\n")));
          if (task.source) prompt.append(sourceView(task));
          read.append(el("small",patternName(q,variant),"muted"),prompt,
            explanation(variant?.explanation || task.explanation,"answer-detail"));
        } catch { read.open=false;notice("解説を読み込めません。"); }
      };
      if (r.last_variant && !variant) actions.append(el("small","旧形式のため通常問題を表示","muted"));
      actions.append(button("解き直す",()=>openResult(q,variant,"回答履歴"),"link retry-record"));
      if (!temporary) actions.append(bookmarkButton({id:q.id,variant_id:variant?.id}));
      const menu=el("details",undefined,"history-menu");
      menu.append(el("summary","その他"),resetButton([q.id],"#"+q.number+" "+q.title,showHistory));
      actions.append(menu);
      row.append(actions,read);
      panel.append(row);
      shown++;
    }
    if(shown<recent.length){
      more.textContent="さらに表示（残り"+(recent.length-shown)+"問）";
      panel.append(more);
    }
  }
  appendRows();
}
function showSettings() {
  if (!leave()) return;
  display("settings", "設定", temporary ? "共有端末モード ・ 再読み込みすると今回の記録は消えます。" : "");
  const panel = $("settings"), actions = el("div", undefined, "actions");
  panel.replaceChildren(el("h2", "データ管理"), actions);
  if (!temporary) sync?.render(panel);
  if (!sync?.active) actions.append(button(temporary ? "共有端末モードを終了" : "共有端末モードで開始", () => {
    if (temporary) sessionStorage.removeItem("toideck:temporary");
    else sessionStorage.setItem("toideck:temporary","1");
    location.reload();
  }));
  const file = el("input");
  file.type = "file";
  file.accept = ".json";
  file.hidden = true;
  file.onchange = async () => {
    if (!file.files.length) return;
    if (file.files[0].size > 16 * 1024 * 1024) {
      file.value = "";
      alert("履歴ファイルは 16 MiB 以下にしてください。");
      return;
    }
    try {
      const data = parseBackup(await file.files[0].text());
      if (sync?.active) {
        if (confirm("このファイルの回答をアカウントの履歴に追加しますか？")) {
          await sync.save(data);
          await sync.flush();
          showSettings();
        }
      } else if (confirm("現在の履歴をファイルの内容で置き換えますか？ このブラウザのゲスト用メモとブックマークも消去されます。")) {
        clearSessions();
        restore(data);
        writable = true;
        notice("");
        save();
        showSettings();
      }
    } catch {
      alert("ToiDeck の履歴ファイルを選んでください。");
    }
    file.value = "";
  };
  actions.append(
    file,
    button("JSON を保存", () => {
      const a = el("a");
      a.href = URL.createObjectURL(
        new Blob([backup()], { type: "application/json" }),
      );
      a.download = "toideck-history.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }),
    button(sync?.active ? "JSON を統合" : "読み込む", () => file.click()),
  );
  if (!temporary && !sync?.active) panel.append(
    button(
      "履歴を全削除",
      () => {
        if (!confirm("このブラウザの ToiDeck の履歴、メモ、ブックマークをすべて削除しますか？"))
          return;
        try {
          localStorage.removeItem(key);
          writable = true;
          notice("");
        } catch {
          notice("ブラウザの保存領域を変更できません。");
        }
        clearSessions();
        restore({ records: Object.create(null), events: [], archived: [] });
        showSettings();
      },
      "wrong",
    ),
  );
}
function options(id, values, prefix = "") {
  for (const v of new Set(values)) $(id).add(new Option(prefix + v, v));
}
function current() {
  const filter = {};
  for (const key of ["category", "tag", "article", "difficulty"])
    filter[key] = $(key).value;
  for (const key of ["from", "to"]) {
    if (!$(key).validity.valid)
      throw Error("問題番号は 1 以上の整数で指定してください。");
    filter[key] = Number($(key).value);
  }
  const status = $("review").value;
  const model = status && status!=="new" ? study.profile() : null;
  if (status)
    filter.ids = bank
      .filter((q) => {
        const r = record(q);
        return status === "new"
          ? !r
          : status === "missed"
            ? r?.streak === 0
            : r && study.deadline(q,r,model) <= Date.now();
      })
      .map((q) => q.id);
  $("stageNote").hidden = $("mode").value !== "adaptive";
  return { filter, shuffle: $("shuffle").checked };
}
function preview() {
  const requested = readCount($("filters"));
  $("sampleNote").hidden = true;
  const list = $("list");
  list.replaceChildren();
  $("total").textContent = "0 問";
  $("progress").textContent = "";
  $("start").disabled = true;
  $("message").hidden = true;
  try {
    const params = current();
    const ids = call("match", { filter: params.filter });
    $("total").textContent = ids.length + " 問";
    $("progress").textContent =
      ids.filter((id) => record(byId.get(id))).length + " 問回答済み";
    if (!ids.length)
      throw Error("該当する問題がありません。条件を変更してください。");
    for (const id of ids) {
      const q = byId.get(id),
        row = el("div", undefined, "item"),
        r = record(q);
      const mark = el(
        "span",
        !r ? "–" : r.streak ? "✓" : "×",
        "mark " + (!r ? "" : r.streak ? "right" : "wrong"),
      );
      mark.title = !r ? "未回答" : r.streak ? "前回正解" : "前回不正解";
      row.append(
        el("span", "#" + String(q.number).padStart(2, "0"), "num"),
        el("b", q.title),
        el(
          "span",
          q.categories[0],
          "pill c" + (categories.indexOf(q.categories[0]) % 3),
        ),
        mark,
      );
      list.append(row);
    }
    const n = countFor(requested, ids.length);
    if (n === null)
      throw Error("1〜" + ids.length + " 問の範囲で出題数を選んでください。");
    $("sampleNote").hidden = requested.n === 0;
    $("sampleNote").textContent =
      requested.n > ids.length
        ? "対象の全" + ids.length + "問を出題します。"
        : "重複なしで抽選します。";
    $("start").textContent = (n || ids.length) + " 問の演習を始める";
    $("start").disabled = false;
    return { ...params, n };
  } catch (e) {
    if (!list.childElementCount)
      list.append(el("p", "条件に合う問題はありません。", "item muted"));
    $("start").textContent = "演習を始める";
    $("message").textContent = e.message;
    $("message").hidden = false;
  }
}
function roundRequest(params) {
  const settings = {
    ...defaults,
    shuffle_choices: $("choiceShuffle").checked,
    shuffle_layout: $("varyLayout").checked,
    shuffle_decoration: $("varyDecoration").checked,
    retrieval_practice: $("retrieval").checked,
  };
  const {focus, reasons, overrides, ...request} = params;
  const mode = params.mode ?? $("mode").value;
  const now = Date.now();
  const model = study.profile();
  const records = {...historyData};
  for(const q of bank){
    const r=record(q), due=study.deadline(q,r,model);
    if(r && due!==r.due) records[q.id]={...r,due};
  }
  const preferred = (focus || defaults.rotate_variants) && ["standard","adaptive"].includes(mode)
    ? study.suggestions(params.filter?.ids || Object.keys(historyData), model, now, focus)
    : undefined;
  return {
    ...request, preferred:params.preferred ?? (overrides ? {...preferred,...overrides} : preferred), mode, now,
    settings,
    records,
  };
}
function deal(params, request=roundRequest(params)) {
  const items = call("start",request);
  // Freeze wording when dealing the round, even when revisiting graded questions.
  for (const q of items) {
    if (q.type !== "matching" || !q.choices.some(c => c.formal) ||
        byId.get(q.id)?.variants?.some(v => v.id === q.variant_id && v.task)) continue;
    q.formal_ids = pairProgress(q)
      .filter(r => r.streak >= 2)
      .map(r => q.answers[r.index])
      .filter(id => choiceFor(q,id).formal);
  }
  return items;
}
function start(params, title = "", order = null, exam = false) {
  const request = roundRequest(params);
  if (document.body.dataset.catalog) {
    request.selected = call("prepare",request);
    if (pendingStudy(request.selected,()=>beginRound(params,title,order,exam,request))) return;
  }
  beginRound(params,title,order,exam,request);
}
function beginRound(params,title,order,exam,request) {
  const book = sets.find(s=>s.title===title);
  if (book) rememberBook(book);
  round = deal(params, request);
  if (order) round.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if(params.reasons || (!order && (params.shuffle || exam))) study.interleave(round);
  setTitle = title;
  pos = 0;
  newSession(exam,params.reasons);
  navigate("quiz");
  display("quiz");
  question();
}
const dictionary = Object.entries(JSON.parse(document.body.dataset.glossary || "null") || {});
function termsFor(q, box) {
  const text = [q.question,q.situation,q.explanation,
    ...q.choices.flatMap(c=>[c.text,c.explanation])].filter(Boolean).map(s=>markdown(s).textContent).concat(q.source||"",q.full_code||"",q.environment||"",...(q.diagram?.rows||[]),...(q.diagram?.actors||[]),q.diagram?.title||"",...(q.panels||[]).map(p=>p.body),...(q.items||[]),...(q.stages||[])).join("\n");
  const panel = el("section",undefined,"glossary");
  for (const [word, meaning] of dictionary) {
    let hit = text.indexOf(word);
    if (/^[a-zA-Z0-9]/.test(word)) {
      while (hit >= 0 && (/[a-zA-Z0-9_]/.test(text[hit-1] || "") || /[a-zA-Z0-9_]/.test(text[hit+word.length] || "")))
        hit = text.indexOf(word,hit+1);
    }
    if (hit < 0) continue;
    const d = el("details");
    d.append(el("summary",word),el("p",meaning));
    termPractice(word,q,d);
    panel.append(d);
  }
  if (panel.childElementCount) {
    panel.prepend(el("h3","この問題の用語"));
    box.append(panel);
  }
}

// Work on a copy so the original source, highlights and clipboard stay intact.
function magnify(target, label) {
  const dialog = el("dialog",undefined,"reader-dialog");
  dialog.setAttribute("aria-label",label);
  const tools = el("div",undefined,"reader-tools");
  const view = el("div",undefined,"reader-view");
  let scale = 1.4;
  const size = el("output");
  const adjust = delta => {
    scale = Math.min(3,Math.max(1,scale+delta));
    view.style.zoom = scale;
    size.textContent = Math.round(scale*100)+"%";
  };
  tools.append(button("縮小",()=>adjust(-.2)),size,button("拡大",()=>adjust(.2)),button("閉じる",()=>dialog.close()));
  const copy = target.cloneNode(true);
  for(const code of copy.querySelectorAll("[data-gutter]"))delete code.dataset.gutter;
  for (const node of [copy,...copy.querySelectorAll("*")]) {
    node.removeAttribute("id");
    node.removeAttribute("tabindex");
    if (node.matches("button,input,select")) node.disabled=true;
  }
  if(copy.querySelector(".lesson-controls")) {
    copy.querySelector(".lesson-controls").remove();
    lessonControls(copy);
  }
  if (copy.querySelector(".sequence-controls")) {
    copy.querySelector(".sequence-controls").remove();
    sequenceControls(copy);
  }
  view.tabIndex=0;
  view.setAttribute("aria-label","拡大表示。矢印キーで移動できます");
  const toggle=(name,enabled,apply)=>{
    const control=button(name,()=>{
      enabled=!enabled;
      control.setAttribute("aria-pressed",String(enabled));
      apply(enabled);
    });
    control.setAttribute("aria-pressed",String(enabled));
    tools.insertBefore(control,tools.lastElementChild);
    apply(enabled);
  };
  toggle("全画面",true,on=>dialog.classList.toggle("reader-full",on));
  if(copy.matches("figure")) {
    view.classList.add("pan-view");
    let drag;
    view.onpointerdown=e=>{
      if(e.button!==0 || e.target.closest("button,select,a,summary")) return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop};
      view.setPointerCapture(e.pointerId);
    };
    view.onpointermove=e=>{
      if(drag?.id!==e.pointerId) return;
      view.scrollTo(drag.left+(drag.x-e.clientX)/scale,drag.top+(drag.y-e.clientY)/scale);
    };
    view.onlostpointercapture=()=>{drag=null;};
  } else {
    const pre=copy.matches("pre");
    if(pre) {
      const walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT);
      const nodes=[];
      while(walker.nextNode()) nodes.push(walker.currentNode);
      let i=0;
      const gutter=()=>{
        const span=el("span",undefined,"reader-line");
        span.dataset.index=String(++i);
        span.setAttribute("aria-hidden","true");
        return span;
      };
      nodes[0]?.before(gutter());
      for(const node of nodes) {
        if(!node.data.includes("\n")) continue;
        const parts=node.data.split("\n");
        const out=document.createDocumentFragment();
        out.append(parts.shift());
        for(const line of parts) out.append("\n",gutter(),line);
        node.replaceWith(out);
      }
    }
    toggle("行番号",true,on=>view.classList.toggle("line-numbers",on));
    toggle("折り返し",false,on=>view.classList.toggle("reader-wrap",on));
  }
  view.append(copy);
  dialog.append(tools,view);
  document.body.append(dialog);
  adjust(0);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  dialog.showModal();
}
// Keep code and state in the same figure so enlarged copies stay self-contained.
function lessonControls(figure) {
  const rows=[...figure.querySelectorAll(".lesson-rows > li:not(.lane-head)")];
  if(rows.length<2 || figure.querySelector(".lesson-controls")) return;
  const linked=figure.classList.contains("visual-codesteps");
  const tools=el("div",undefined,"lesson-controls");
  const status=el("output");
  status.setAttribute("aria-live","polite");
  const first=button("最初から",()=>show(1)), previous=button("前へ",()=>show(at-1));
  const next=button("次へ",()=>show(at+1)), all=button("全体を表示",()=>show(0));
  let at=0;
  function show(n) {
    at=n;
    rows.forEach((row,i)=>{
      row.hidden=!linked && !!n && i>=n;
      if(n===i+1) row.setAttribute("aria-current","step");
      else row.removeAttribute("aria-current");
      if(linked){
        row.querySelector("button").setAttribute("aria-pressed",String(n===i+1));
        row.querySelector(".effect").hidden=!!n && i+1!==n;
      }
    });
    for(const row of rows){
      if(linked) row.querySelector(".effect").classList.toggle("active-effect",row.hasAttribute("aria-current"));
    }
    figure.dataset.step=String(n);
    previous.disabled=n<=1;
    first.disabled=n===1;
    next.disabled=n===rows.length;
    next.textContent=n?"次へ":"順に見る";
    all.disabled=!n;
    status.textContent=n?n+" / "+rows.length+"　"+rows[n-1].textContent:"全"+rows.length+"件";
  }
  if(linked) rows.forEach((row,i)=>{
    const b=row.querySelector("button");
    b.disabled=false;
    b.onclick=()=>show(i+1);
  });
  tools.append(first,previous,next,all,status);
  replay(figure,tools,rows.length,()=>at,show);
  figure.append(tools);
  figure.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const key={ArrowLeft:previous,ArrowRight:next,Home:first,End:all}[e.key];
    if(!key.disabled) key.click();
    if(e.target.disabled) (next.disabled?previous:next).focus();
  };
  const saved=Number(figure.dataset.step);
  show(saved>=1 && saved<=rows.length ? saved : 0);
}

function consoleLines(code,focus=[]) {
  const lines=code.textContent.split("\n");
  code.replaceChildren();
  code.parentElement.classList.add("console-log");
  for(const [i,text] of lines.entries()) {
    if(i) code.append("\n");
    const role=text.startsWith("$ ")?"console-command":"console-result";
    code.append(el(focus.includes(i+1)?"mark":"span",text,role));
  }
}

function sequenceControls(figure) {
  const steps=[...figure.querySelectorAll("ol:not(.linked-steps) > li")];
  if (steps.length<2 || figure.querySelector("button,input,select")) return;
  let at=steps.findIndex(step=>step.hidden);
  const tools=el("div",undefined,"sequence-controls");
  const status=el("output");
  status.setAttribute("aria-live","polite");
  const back=button("前の手順",()=>show(at-1));
  const first=button("最初から",()=>show(1));
  const next=button("",()=>show(at<0 ? 1 : at+1));
  const all=button("全体を表示",()=>show(-1));
  function show(n) {
    at=n;
    steps.forEach((step,i)=>{
      step.hidden=n>=0 && i>=n;
      if (i===n-1) step.setAttribute("aria-current","step");
      else step.removeAttribute("aria-current");
    });
    first.disabled=n===1;
    back.disabled=n<=1;
    next.textContent=n<0 ? "1手順ずつ見る" : "次の手順";
    next.disabled=n===steps.length;
    all.disabled=n<0;
    status.textContent=n<0 ? "全"+steps.length+"手順" : n+" / "+steps.length+"　"+steps[n-1].textContent;
    const notes = figure.querySelector(".linked-steps") || figure.nextElementSibling;
    if (notes?.matches("ol") && notes.children.length === steps.length)
      [...notes.children].forEach((li,i)=>li.classList.toggle("linked-note",i===n-1));
  }
  tools.append(back,next,all,first,status);
  replay(figure,tools,steps.length,()=>at,show);
  tools.addEventListener("keydown",e=>{
    if (!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
    e.preventDefault();
    const control = {ArrowLeft:back,ArrowRight:next,Home:first,End:all}[e.key];
    if (!control.disabled) control.click();
    if (e.target.disabled) (next.disabled ? back : next).focus();
  });
  figure.append(tools);
  show(at);
}
function readingTools(root) {
  for (const target of root.querySelectorAll("figure,pre,.source-view")) {
    if (target.closest("button,figure figure") || target.parentElement.closest("figure") || target.dataset.reader) continue;
    target.dataset.reader = "ready";
    if (target.matches(".sequence")) {
      const notes = target.nextElementSibling;
      sequenceControls(target);
      if (notes?.matches("ol") && notes.children.length === target.querySelectorAll("ol > li").length) {
        target.append(notes);
        notes.classList.add("linked-steps");
      }
    }
    const label = target.matches("figure") ? "図を拡大" : "コード・ログを拡大";
    const tool=button(label,()=>magnify(target,label),"link expand-material");
    if (target.previousElementSibling?.matches(".code-tools")) target.previousElementSibling.append(tool);
    else target.after(tool);
  }
}

function workedExample(q, summary) {
  const sample = [...summary.children].find(c=>c.matches("figure,pre,blockquote,table"));
  if (sample) {
    sample.before(el("h3","実例"));
    if (!q.panels?.some(p=>p.focus?.length) && !q.evidence && q.type!=="line_select") return;
  }
  const material = el("div",undefined,"worked-example");
  if (q.panels) {
    for (const p of q.panels) {
      const pre=el("pre"), code=el("code");
      const lines=p.body.split("\n");
      for (const [i,line] of lines.entries()) {
        if (i) code.append("\n");
        code.append(el(p.focus?.includes(i+1) ? "mark":"span",line));
      }
      pre.append(code);
      material.append(el("small",p.title),pre);
    }
  } else if (q.source) {
    const view=sourceView(q);
    for(const n of q.evidence || q.choices.filter(c=>q.answers.includes(c.id)).map(c=>c.line))
      view.children[n-1]?.classList.add("evidence");
    material.append(view);
  } else {
    const example = markdown(q.situation || q.question);
    const code = example.querySelectorAll("pre");
    if (code.length) material.append(...code);
    else if (q.items) material.append(pairs(q));
    else if (q.stages) material.append(pathSummary(q,q.answers));
    else if (inOrder(q)) material.append(answerFigure(q,q.answers));
    else {
      material.append(example);
      for (const id of q.answers) material.append(choiceBody(q,choiceFor(q,id)));
    }
  }
  const details=el("details",undefined,"worked");
  details.open=!!(q.panels?.some(p=>p.focus?.length) || q.evidence || q.type==="line_select");
  details.append(el("summary",sample ? "根拠の行" : "実例"),material);
  summary.append(details);
}

function answerSummary(q) {
  const summary = explanation(q.explanation, "answer-summary");
  const lead = summary.firstElementChild;
  // Use the author's first paragraph, preserving inline code, links and emphasis.
  if (lead?.matches("p")) {
    const point = el("section", undefined, "takeaway");
    lead.before(point);
    point.append(el("h3", "覚えるポイント"), lead);
  }
  if (!summary.querySelector(".takeaway")) summary.prepend(el("h3","理由"));
  workedExample(q,summary);
  return summary;
}

function highlightRecord(code) {
  const raw = code.textContent;
  const tokens = /"(?:\\.|[^"\\\n])*"|'[^'\n]*'|\b(?:FATAL|ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|NOTICE|FAILED|OK|timeout|denied)\b|\b(?:GET|POST|HEAD|PATCH|PUT|DELETE|HTTP|RUN|FROM|CMD|COPY|ENV|ENTRYPOINT|WORKDIR|true|false|null)\b|\b[\w.-]+(?=[ \t]*[:=])|\b\d+(?:[.:/-]\d+)*\b/g;
  code.replaceChildren();
  let i=0;
  for (const m of raw.matchAll(tokens)) {
    const value=m[0];
    const cls=/^(ERROR|FATAL|WARN|FAILED|timeout|denied)/.test(value) ? "alert-token" :
      /^["'\d]/.test(value) ? "literal" : "keyword";
    code.append(raw.slice(i,m.index),el("span",value,cls));
    i=m.index+value.length;
  }
  code.append(raw.slice(i));
}
function sourceView(q, buttons) {
  const view = el("div", undefined, "source-view");
  const lines = q.source.replace(/\n$/, "").split("\n");
  const byLine = new Map(q.choices.map((c,i) => [c.line, i]));
  lines.forEach((text,i) => {
    const index = byLine.get(i+1);
    const selectable = buttons && index !== undefined;
    const row = selectable ? buttons[index] : el("div");
    row.classList.add("source-row");
    const number = el("span", String(i+1));
    if (selectable) row.setAttribute("aria-label", (i+1) + "行目 " + text);
    const code = el("code", text);
    highlightRecord(code);
    row.replaceChildren(number, code);
    view.append(row);
  });
  return view;
}

function onDiagram(q) {
  return (q.type === "spot_error" || q.type === "hotspot" || q.type === "impact" || q.type === "multi_hotspot") && q.diagram;
}

const casePrompts = new Map([
  ["config_set","設定の組み合わせ ・ 複数ファイルの要件を満たす設定をすべて選択"],
  ["delete_lines","不要行の削除 ・ 取り除く行をすべて選択"],
  ["edit_scope","最小修正範囲 ・ 要件を満たすために変更が必要な行だけを選択"],
  ["command_delta","操作前後の比較 ・ コマンド実行後の状態を各項目について選択"],
  ["log_gap","欠損ログ補完 ・ 空欄の記録を前後の情報から選択"],
  ["impact","影響範囲 ・ 影響を受ける箇所を図からすべて選択"],
  ["precedence","設定の優先順位 ・ 優先度が高い順に選択"],
  ["lifecycle","リソースのライフサイクル ・ 各リソースに行われる操作を選択"],
  ["counterexample","反例の選択 ・ 主張が成立しない例を1つ選択"],
  ["solutions","複数解法の比較 ・ 条件を満たす方法をすべて選択"],
  ["step_run","ステップ実行 ・ 1行ずつ実行した直後の値を選択"],
  ["first_fault","最初の異常 ・ 最初に条件を破った行を1つ選択"],
  ["log_extract","ログ抽出 ・ 条件に合う記録をすべて選択"],
  ["config_fill","設定ファイルの完成 ・ 空欄ごとに値を選択して設定を確認"],
  ["option_build","オプション組み立て ・ 必要なオプションだけをすべて選択。順序は問いません"],
  ["output_command","出力から逆算 ・ 表示結果に合うコマンドを1つ選択"],
  ["tradeoff","設計のトレードオフ ・ 利点と引き換えに受け入れる点を1つ選択"],
  ["constraint","制約付き問題解決 ・ すべての条件を満たす案を1つ選択"],
  ["reason_pair","根拠付き回答 ・ 結論とそれを裏付ける記録をそれぞれ選択"],
  ["correct_text","説明の部分訂正 ・ 指定された部分の置き換えを1つ選択"],
  ["chart","グラフ読解 ・ 値の変化を確認して1つ選択"],
  ["files","複数ファイルの照合 ・ ファイルを切り替えて1つ選択"],
  ["config_log","設定とログ ・ 2つの資料を照らし合わせて1つ選択"],
  ["incident","時系列調査 ・ 新たな情報をもとに判断を進めます"],
  ["terminal_session","端末操作の履歴 ・ 操作と模擬出力をたどります。実際の実行はありません"],
  ["branch_case","分岐演習 ・ 選んだ行動に応じて次の問いが変わります"],
  ["multi_hotspot","図の複数選択 ・ 該当する箇所をすべて選択"],
  ["change_reason","修正と理由 ・ 変更箇所と根拠をそれぞれ選択"],
  ["code_trace","コード実行トレース ・ 各時点の変数の値を選択。同じ値も使えます。"],
  ["diff_review","差分レビュー ・ 不具合を生む変更を1つ選択"],
  ["packet_path","パケット経路 ・ 経路図を読み、通過する地点を順に選択"],
  ["pipeline","パイプライン組み立て ・ データを渡す順にコマンドを選択。実行はしません。"],
  ["dependency","依存関係の構築 ・ 各処理の直接の依存先を選んで接続"],
  ["placement","リソース配置 ・ 構成図の各位置に置くものを選択"],
  ["timeline","ログの時系列復元 ・ 出来事を発生順に選択"],
  ["test_case","テストケース選択 ・ 設問の条件を満たす入力を1つ選択"],
  ["shared_fill","共有候補の穴埋め ・ 空欄ごとに共通の候補から選択。同じ値も使えます。"],
  ["triage","症状・原因・対処 ・ 症状ごとに原因と対処を対応させます。"],
  ["multi_error","複数の誤り ・ 資料にある誤りをすべて選択"],
  ["command_build","コマンド組み立て ・ 必要な断片を入力順に選択。選んだコマンドは実行しません。"],
  ["state_compare","前後比較 ・ 変化を項目ごとに判定。同じ値も使えます。"],
  ["terminal","仮想ターミナル ・ コマンドを選ぶと模擬出力が表示されます。実際の操作は行いません。"],
  ["design_choice","設計比較 ・ 各案を要件と照らし合わせて1つ選択"],
  ["investigation","障害調査 ・ 調査の操作を選び、得られた情報から次の行動を決めます。"],
  ["diagram_map","図とコードの対応 ・ 図の各部分と対応するコードや記録を1つずつ選択"],
  ["minimal_config","最小構成 ・ 要件に必要な項目だけをすべて選択"],
  ["case_series","共通資料の連問 ・ 同じ資料を見て順に回答。最後にまとめて採点します。"],
  ["diff","差分判定 ・ 変更による影響を1つ選択"],
  ["log_correlation","複数ログの照合 ・ 記録を突き合わせて1つ選択"],
  ["state_trace","状態追跡 ・ 各時点の値を選択。同じ値も使えます。"],
  ["what_if","条件変更 ・ 条件を変えた場合の結果を1つ選択"],
  ["insufficient_info","不足情報の判定 ・ 提示された情報から判断して1つ選択"],
  ["minimal_fix","最小修正 ・ 要件を満たす最小の修正を1つ選択"],
]);
function trendChart(part) {
  const fig=el("figure",undefined,"trend");
  const points=part.body.trim().split("\n").map(s=>s.split(" | "));
  const values=points.map(([,v])=>Number(v));
  const low=Math.min(0,...values), high=Math.max(0,...values);
  const y=v=>136-120*(v-low)/(high-low || 1);
  const x=i=>16+288*i/(points.length-1);
  const svg=(tag,attrs)=>{
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  };
  const plot=svg("svg",{viewBox:"0 0 320 152","aria-hidden":"true"});
  plot.append(svg("line",{x1:16,x2:304,y1:y(0),y2:y(0),stroke:"currentColor",opacity:.45}),
    svg("polyline",{points:values.map((v,i)=>x(i)+","+y(v)).join(" "),fill:"none",stroke:"currentColor","stroke-width":2}));
  const table=el("table"),row=el("tr"),data=el("tr");
  points.forEach(([label,value],i)=>{
    const point=svg("circle",{cx:x(i),cy:y(values[i]),r:3,fill:"currentColor"});
    const title=svg("title",{}); title.textContent=label+" · "+value;
    point.append(title);plot.append(point);
    row.append(el("th",label));data.append(el("td",value));
  });
  table.append(row,data);
  const scroll=el("div");scroll.append(table);
  fig.append(el("figcaption",part.title),plot,scroll);
  return fig;
}
function casePanels(q) {
  const group = el("div", undefined, "case-panels " + q.type);
  if(q.type==="chart") { group.append(trendChart(q.panels[0]));return group; }
  const tabs=el("div",undefined,"file-switch");
  if(q.type==="files") group.append(tabs);
  for (const part of q.panels) {
    const card = el("section"), pre = el("pre");
    if(q.type==="files") {
      card.hidden=tabs.childElementCount>0;
      const pick=button(part.title,()=>{
        for(const node of group.children) if(node!==tabs) node.hidden=node!==card;
        for(const node of tabs.children) node.setAttribute("aria-pressed",String(node===pick));
      },"link");
      pick.setAttribute("aria-pressed",String(!card.hidden));
      tabs.append(pick);
    }
    const code=el("code",part.body,"language-"+(part.language||"text"));
    pre.append(code);
    if(part.language==="terminal") consoleLines(code);
    card.append(el("h3", part.title), pre);
    group.append(card);
  }
  return group;
}
function singleChoice(q) {
  if (casePrompts.has(q.type)) return ["counterexample","first_fault","output_command","tradeoff","constraint","correct_text","chart","files","config_log","design_choice","diff_review","test_case","diff","what_if","log_correlation","insufficient_info","minimal_fix"].includes(q.type);
  return ["log_diagnosis","line_select","single","spot_error","next_step","repair","hotspot"].includes(q.type);
}

function targets(q, buttons) {
  const fig = fillFigure(q, q.choices.map(c => c.id));
  if (!buttons) return fig;
  // Graph edges also have a hidden text copy. Expose the actual nodes instead.
  for (const link of fig.querySelectorAll(".visual-link")) {
    link.removeAttribute("aria-hidden");
    link.nextElementSibling?.remove();
  }
  fig.querySelectorAll(".slot").forEach(slot => {
    const i = Number(slot.dataset.position) - 1;
    const b = buttons[i];
    b.className = "target";
    b.textContent = String.fromCharCode(65 + i) + " · " + markdown(q.choices[i].text).textContent.trim();
    slot.replaceWith(b);
    const row = b.closest(".sequence li");
    if (row) {
      b.setAttribute("aria-label", row.querySelector(".direction").textContent + b.textContent);
      row.querySelector(".arrow").addEventListener("click", () => b.click());
    }
  });
  return fig;
}

function inOrder(q) {
  return ["precedence","command_build","pipeline","packet_path","timeline","ordering","fill"].includes(q.type);
}

function choiceFor(q, id) {
  return q.choices.find(c => c.id === id);
}

function choiceBody(q, c) {
  const body = markdown(c.text, "answer-value");
  if (hasWhitespace(q)) markSpaces(body);
  if (c.from) {
    const to = q.diagram.actors.find(actor => actor !== c.from);
    body.prepend(el("small", c.from + " → " + to, "message-route"));
  }
  return body;
}

function fillFigure(q, ids) {
  const d = q.diagram;
  let number = 0;
  const rows = d.rows.map(row => row.replaceAll("□", () => "□" + ++number));
  let fig;
  if (d.kind === "sequence") {
    fig = sequenceFigure(...d.actors, rows.map(row =>
      /^([^:]+?) -> ([^:]+?): (.+)$/.exec(row)));
  } else {
    fig = el("figure", undefined, "visual visual-" + d.kind);
    const body = visualRenderers[d.kind](rows.map(row => row.split(" | ")));
    fig.append(el("figcaption", d.title), body);
  }
  // Substitute only after parsing. A choice cannot change a route or inject markup.
  const walker = document.createTreeWalker(fig, NodeFilter.SHOW_TEXT);
  const blanks = [];
  while (walker.nextNode()) {
    if (walker.currentNode.data.includes("□")) blanks.push(walker.currentNode);
  }
  for (const node of blanks) {
    node.replaceWith(...node.data.split(/(□[0-9]+)/).map((text, i) => {
      if (!(i % 2)) return text;
      const n = Number(text.slice(1));
      const choice = choiceFor(q, ids[n - 1]);
      const label = choice ? markdown(choice.text).textContent.trim() : "未選択";
      const slot = el("span", n + " · " + label, choice ? "slot filled" : "slot");
      slot.dataset.position = n;
      return slot;
    }));
  }
  return fig;
}

function answerFigure(q, ids) {
  if (["command_build","pipeline","packet_path"].includes(q.type)) {
    const join = q.type === "pipeline" ? " | " : q.type === "packet_path" ? " → " : " ";
    const pre = el("pre");
    pre.append(el("code", ids.map(id => markdown(choiceFor(q,id).text).textContent.trim()).join(join) || "未選択"));
    return pre;
  }
  if (q.type === "fill") return fillFigure(q, ids);
  if (q.diagram?.kind === "sequence") {
    const [left, right] = q.diagram.actors;
    const rows = ids.map(id => {
      const c = choiceFor(q, id);
      return [null, c.from, c.from === left ? right : left, markdown(c.text).textContent.trim()];
    });
    return sequenceFigure(left, right, rows);
  }
  const flow = stepsFor(q, ids);
  flow.classList.add("procedure");
  return flow;
}

function stepsFor(q, ids) {
  const list = el("ol", undefined, "answer-steps");
  for (const id of ids) {
    const step = el("li");
    step.append(choiceBody(q, choiceFor(q, id)));
    list.append(step);
  }
  return list;
}

function answerPlan(q, selected, choices, grade, saveSelection) {
  const panel = el("section", undefined, "answer-plan");
  const count = el("b");
  count.setAttribute("role", "status");
  const preview = el("div");
  const undo = button("1つ戻す", () => change([...selected].slice(0, -1)));
  const reset = button("やり直す", () => change([]));
  const tools = el("div", undefined, "plan-tools");
  tools.append(count, undo, reset);
  panel.append(tools, preview);

  function change(ids) {
    if (!grade.isConnected || choices[0].disabled) return;
    selected.clear();
    for (const id of ids) selected.add(id);
    saveSelection();
  }
  function move(from, to) {
    const ids = [...selected];
    if (Math.min(from, to) < 0 || Math.max(from, to) >= ids.length || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    change(ids);
  }
  let dragged;
  choices.forEach((node, i) => {
    const index = () => [...selected].indexOf(q.choices[i].id);
    node.addEventListener("keydown", e => {
      if (index() < 0 || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      move(index(), index() + (e.key === "ArrowUp" ? -1 : 1));
    });
    node.ondragstart = e => {
      if (index() < 0) return e.preventDefault();
      dragged = index();
      e.dataTransfer.setData("text/plain", String(dragged));
    };
    node.ondragend = () => { dragged = undefined; };
    node.ondragover = e => {
      if (dragged !== undefined && index() >= 0) e.preventDefault();
    };
    node.ondrop = e => {
      if (dragged === undefined) return;
      e.preventDefault();
      move(dragged, index());
      dragged = undefined;
    };
  });

  function render() {
    const ids = [...selected];
    count.textContent = (q.type === "fill" ? "空欄 " : "選択順 ") + ids.length + " / " + q.answers.length;
    grade.disabled = ids.length !== q.answers.length;
    undo.disabled = reset.disabled = !ids.length;
    choices.forEach((node, i) => {
      const rank = ids.indexOf(q.choices[i].id) + 1;
      node.draggable = rank > 0;
      node.querySelector(".rank").textContent = rank ? rank + "番" : "";
    });
    preview.replaceChildren(answerFigure(q, ids));
    readingTools(preview);
    preview.setAttribute("aria-live", "polite");
  }
  function full() {
    count.textContent = "選択は " + q.answers.length + " 個まで。入れ替える項目を解除してください。";
  }
  return { panel, render, full };
}

function compareOrder(q, selected) {
  const ids = [...selected];
  const box = el("section", undefined, "order-comparison");
  const first = q.answers.findIndex((id, i) => id !== ids[i]);
  if (first >= 0) {
    box.append(el("h3", "最初の違いは " + (first + 1) + " 番目", "wrong"));
    if (q.pick) {
      const chosen = ids[first];
      const needed = q.answers.indexOf(chosen);
      box.append(el("p", needed < 0 ? "この手順は不要です。" :
        "この手順は " + (needed + 1) + " 番目です。"));
      box.append(choiceBody(q, choiceFor(q, chosen)));
      if (needed < 0) box.append(explanation(choiceFor(q, chosen).explanation));
      box.append(el("h4", "ここに必要な手順"), choiceBody(q, choiceFor(q, q.answers[first])));
    }
    box.append(explanation(choiceFor(q, q.answers[first]).explanation));
  }
  const columns = el("div", undefined, "comparison");
  for (const [title, order, cls] of [
    ["あなたの回答", ids, "mine"], ["正しい順番", q.answers, "expected"],
  ]) {
    if (first < 0 && cls === "mine") continue;
    const column = el("div", undefined, cls);
    const list = stepsFor(q, order);
    order.forEach((id, i) => {
      if (ids[i] !== q.answers[i]) {
        const mark = cls === "mine"
          ? q.answers.includes(id) ? "位置違い" : "対象外"
          : selected.has(id) ? "正しい位置" : "未選択";
        list.children[i].classList.add("answer-difference");
        list.children[i].prepend(el("b", mark, cls === "mine" ? "wrong" : "right"));
      }
    });
    column.append(el("h3", title), list);
    columns.append(column);
  }
  if (q.diagram || q.type==="packet_path") {
    if(first>=0 && ids.length)box.append(el("h3","選んだ経路"),answerFigure(q,ids));
    box.append(el("h3", "完成図"), answerFigure(q, q.answers));
  }
  if (first >= 0 || !q.diagram) box.append(columns);
  return box;
}

function compareAnswers(q, selected) {
  const comparison = el("section", undefined, "comparison");
  const mine = el("div", undefined, "mine");
  const expected = el("div", undefined, "expected");
  mine.append(el("h3", "あなたの回答"));
  expected.append(el("h3", "正解"));
  q.choices.forEach((c, i) => {
    const picked = selected.has(c.id);
    const good = q.answers.includes(c.id);
    const letter = c.line ? c.line + "行目" : String.fromCharCode(65 + i);
    function add(column, state, cls) {
      const row = el("div");
      if(picked!==good) row.classList.add("answer-difference");
      row.append(el("b", letter + " ・ " + state, cls), markdown(c.text));
      column.append(row);
    }
    if (picked) add(mine, good ? "正解" : "誤り", good ? "right" : "wrong");
    if (good) add(expected, picked ? "選択済み" : "未選択", "right");
  });
  const missing=q.answers.filter(id=>!selected.has(id)).length;
  const extra=[...selected].filter(id=>!q.answers.includes(id)).length;
  comparison.append(el("p","不足 "+missing+" 件 ・ 余分 "+extra+" 件","difference-count"),mine, expected);
  if(selected.size===1 && q.answers.length===1){
    const left=mine.lastElementChild?.lastElementChild,right=expected.lastElementChild?.lastElementChild;
    if(left && right && ![left,right].some(n=>n.querySelector("a,img,pre,figure,br,table"))){
      const a=Array.from(left.textContent),b=Array.from(right.textContent);
      let i=0,j=0;
      while(i<a.length && a[i]===b[i])i++;
      while(j<Math.min(a.length,b.length)-i && a.at(-1-j)===b.at(-1-j))j++;
      if(i+j>0 && i+j<Math.max(a.length,b.length)){
        for(const [node,letters] of [[left,a],[right,b]]){
          const end=letters.length-j;
          const diff=el("p",undefined,"changed-range");
          diff.append(letters.slice(0,i).join(""),el("mark",letters.slice(i,end).join("")||"（なし）"),letters.slice(end).join(""));
          node.after(diff);
        }
      }
    }
  }
  return comparison;
}

// Use text nodes for both authored examples and highlighted tokens.
function focusMaterial(node) {
  for(let p=node.parentElement;p;p=p.parentElement) if(p.tagName==="DETAILS")p.open=true;
  const file=node.closest(".case-panels.files > section");
  if(file?.hidden){
    const group=file.parentElement;
    group.querySelectorAll(".file-switch button")[[...group.querySelectorAll(":scope > section")].indexOf(file)]?.click();
  }
  node.tabIndex=-1;
  node.focus({preventScroll:true});
  node.scrollIntoView({block:"center"});
}
function materialTools(prompt,options){
  const files=prompt.querySelectorAll("pre > code");
  for(const code of files){
    const count=code.textContent.trimEnd().split("\n").length;
    codeGuide(code);
    if(count<2)continue;
    const pre=code.parentElement;
    const toggle=button("行番号",()=>{
      const on=toggle.getAttribute("aria-pressed")!=="true";
      toggle.setAttribute("aria-pressed",String(on));
      if(on) code.dataset.gutter=Array.from({length:count},(_,i)=>i+1).join("\n");
      else delete code.dataset.gutter;
    },"link");
    toggle.setAttribute("aria-pressed","false");
    if(pre.previousElementSibling?.matches(".code-tools")){
      pre.previousElementSibling.append(toggle);
      toggle.click();
    }
  }
  const jump=()=>{const dest=options.isConnected&&!options.hidden?options:$("quiz").querySelector(".feedback,.primary");if(dest)focusMaterial(dest)};
  for(const pre of prompt.querySelectorAll("pre")){
    if(pre.closest("details,figure") || pre.textContent.split("\n").length<9)continue;
    const d=el("details",undefined,"material-fold");
    d.open=true;
    pre.before(d);
    if(d.previousElementSibling?.matches(".code-tools"))d.append(d.previousElementSibling);
    d.prepend(el("summary","資料を開閉"));
    d.append(pre);
  }
  const sections=[...prompt.querySelectorAll("p > strong:only-child")].filter(s=>/^設問[ⅠⅡ]$/.test(s.textContent));
  if (sections.length===2 && options.isConnected) {
    const links=el("div",undefined,"pair-nav");
    for (const section of sections) {
      const heading=section.parentElement;
      heading.classList.add("pair-heading");
      const next=heading.nextElementSibling;
      if (next?.matches("blockquote")) next.classList.add("pair-source");
      links.append(button(section.textContent+"へ",()=>focusMaterial(heading),"link"));
      heading.append(button("回答へ",jump,"link"));
    }
    options.before(links);
    return;
  }
  if (prompt.offsetHeight < innerHeight * .65 && !prompt.querySelector(".material-fold")) return;
  const nav=el("div",undefined,"material-nav");
  nav.append(button("回答へ",jump,"link"));
  prompt.prepend(nav);
  const back=button("資料へ",()=>focusMaterial(prompt),"link");
  if(options.isConnected)options.before(back);
}
function reviewLinks(box,prompt){
  const target=prompt.querySelector(".case-panels mark,.source-row.evidence,.source-row.good");
  const point=box.querySelector(".takeaway");
  if(point)box.querySelector("h2")?.after(point);
  if(target){
    const go=button("根拠の行を見る",()=>focusMaterial(target),"link");
    (point||box.querySelector("h2")).after(go);
  }
}
function termPractice(word, current, d){
  const related=button("この用語の問題を探す",async()=>{
    related.disabled=true;
    try{
      const content=searchFile?await publicJSON(searchFile):null;
      const key=normalizeSearch(word);
      const pool=[];
      for(const [i,p] of bank.entries()){
        if(p.id===current.id)continue;
        const forms=content?.[i]||[searchText(p,p),...(p.variants||[]).map(v=>searchText(p,presentation(p,v)))];
        const index=forms.findIndex(text=>normalizeSearch(p.title+" "+text).includes(key));
        if(index>=0)pool.push([p,index?p.variants[index-1]:null]);
        if(pool.length===4)break;
      }
      if(!pool.length){related.textContent="ほかの問題はありません";return;}
      for(const [p,v] of pool)d.append(button("#"+p.number+" "+p.title,()=>{
        if(leave())openResult(p,v);
      },"link"));
      related.remove();
    }catch{related.disabled=false;related.textContent="もう一度検索";}
  },"link");
  d.append(related);
}

function codeTools(prompt, q) {
  renderLessons(prompt);
  if (q.panels) prompt.append(casePanels(q));
  const details = (label, node) => {
    const d = el("details", undefined, "context");
    d.append(el("summary", label), node);
    prompt.append(d);
  };
  if (q.environment)
    details("実行環境・前提条件", el("p", q.environment));
  if (q.full_code) {
    const pre = el("pre");
    pre.append(el("code", q.full_code, prompt.querySelector("pre code")?.className));
    details("コード全体を表示", pre);
  }
  for (const code of prompt.querySelectorAll("pre > code")) {
    const raw = code.textContent;
    const copy = button("コピー", async () => {
      try {
        await navigator.clipboard.writeText(raw);
        copy.textContent = "コピーしました";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        copy.textContent = "選択したコードを手動でコピーしてください";
      }
    }, "link");
    copy.setAttribute("aria-live", "polite");
    const bar = el("div", undefined, "code-tools");
    const language = code.className.match(/\blanguage-([\w+-]+)/)?.[1] || "";
    bar.append(el("span", language), copy);
    code.parentElement.before(bar);
    if (language === "terminal") {
      consoleLines(code);
      continue;
    }
    if (language === "diff" || (q.type === "diff_review" && /^[-+]/m.test(raw))) {
      code.replaceChildren();
      raw.split("\n").forEach((line,i) => {
        if (i) code.append("\n");
        const cls = /^(@@|\+\+\+|---)/.test(line) ? "hunk" : line[0] === "+" ? "addition" : line[0] === "-" ? "deletion" : "context-line";
        code.append(el("span",line,"patch-line "+cls));
      });
      continue;
    }
    if (!/^(go|rust|sql|bash|sh|hcl|terraform|lean|python|typescript)$/i.test(language)) {
      if (/^(|text|log|logs|yaml|yml|json|http|ini|toml|dockerfile|console|diff)$/i.test(language)) highlightRecord(code);
      continue;
    }
    const tokens = language.toLowerCase() === "lean"
      ? /#(?:eval|check|print)\b|\b(?:example|theorem|def|fun|match|with|let|if|then|else|by|intro|apply|exact|rw|rfl|true|false|Prop|Nat|Bool|Option|some|none|\d+)\b/g
      : /"(?:\\.|[^"\\])*"|'[^'\n]*'|\b(?:const|def|try|except|class|typeof|number|string|let|mut|fn|func|package|import|var|const|for|range|if|else|return|match|struct|type|defer|true|false|nil|select|from|where|join|order|by|group|as|insert|into|update|set|null|resource|moved|to|export|unset|do|done|then|fi|\d+)\b/gi;
    let i = 0;
    code.replaceChildren();
    for (const match of raw.matchAll(tokens)) {
      const token = match[0];
      code.append(raw.slice(i, match.index),
        el("span", token, /^["']/.test(token) ? "literal" : "keyword"));
      i = match.index + token.length;
    }
    code.append(raw.slice(i));
  }
}
function validPath(q, ids, grade) {
  let stage = 1;
  for (const id of ids) {
    const c = choiceFor(q,id);
    if (!stage || !c || c.stage !== stage) return false;
    stage = c.next;
  }
  return !grade || !stage;
}

function pathSummary(q, ids, compare) {
  const list = el("ol", undefined, "answer-steps");
  for (const id of ids) {
    const c = choiceFor(q,id);
    const item = el("li");
    if(compare && compare[list.children.length]!==id) item.classList.add("answer-difference");
    const details=q.stages[c.stage-1].split("\n");
    const prompt=details.pop();
    if(details.length) item.append(el("pre",details.join("\n")));
    item.append(el("small",prompt),choiceBody(q,c));
    list.append(item);
  }
  return list;
}

function stageView(q, selected, choices, grade, box, save) {
  box.className = "stage-view " + q.type;
  return function render(focus) {
    const ids = [...selected];
    const stage = ids.length ? choiceFor(q, ids.at(-1)).next : 1;
    box.replaceChildren();
    if (ids.length) {
      box.append(pathSummary(q, ids), button("1つ戻す", () => {
        selected.delete(ids.at(-1));
        save();
      }, "link"));
    }
    const title = el("h3", stage ? q.stages[stage-1] : "選んだ手順を確認してください", "situation");
    if (stage && (q.type === "case_series" || q.type === "step_run")) title.prepend((stage) + " / " + q.stages.length + "　");
    if (stage && ["investigation","terminal","incident","terminal_session","branch_case"].includes(q.type) && title.textContent.includes("\n")) {
      const lines = title.textContent.split("\n");
      const pre = el("pre");
      if (["terminal","terminal_session"].includes(q.type) && ids.length) {
        pre.className = "console-output";
        pre.append(el("samp","$ " + plainText(choiceFor(q,ids.at(-1)).text).trim() + "\n"));
        pre.setAttribute("aria-label","模擬端末の出力");
      }
      pre.append(el("code", lines.slice(0,-1).join("\n")));
      box.append(pre);
      title.textContent = lines.at(-1);
    }
    title.tabIndex = -1;
    box.append(title);
    const options = el("div",undefined,"choices vertical");
    for (const [i,c] of q.choices.entries()) {
      if (c.stage !== stage) continue;
      const b = choices[i];
      b.firstElementChild.textContent = String.fromCharCode(65 + options.childElementCount);
      options.append(b);
    }
    box.append(options);
    readingTools(box);
    grade.disabled = !!stage;
    if (focus) title.focus();
  };
}

function uniquePairs(q) {
  return q.type === "matching" || q.type === "diagram_map";
}
function allowedSlot(q, i, id) {
  if(q.type==="reason_pair" || q.type==="change_reason") return id.startsWith(i===0?"edit_":"why_");
  return q.type !== "triage" || id.startsWith(i % 2 ? "fix_" : "cause_");
}
function validPairs(q, ids, grade) {
  if (!grade && !ids.length) return true;
  const filled = ids.filter(Boolean);
  return ids.every((id,i)=>!id || allowedSlot(q,i,id)) && ids.length === q.items.length && (!grade || filled.length === ids.length) &&
    (!uniquePairs(q) || new Set(filled).size === filled.length);
}

function labPreview(q,box,fields) {
  if (q.type === "triage") {
    for (let i=0;i<fields.length;i+=2) {
      const row=el("div",undefined,"triage-row");
      row.append(el("b",q.items[i].split(" / ")[0]));
      for (const field of fields.slice(i,i+2)) {
        const label=field.parentNode;
        field.setAttribute("aria-label",q.items[fields.indexOf(field)]);
        label.firstChild.textContent=field===fields[i]?"原因":"対処";
        row.append(label);
      }
      box.append(row);
    }
    return;
  }
  if (!["dependency","placement","log_gap","config_fill","shared_fill","code_trace"].includes(q.type)) return;
  const preview=el("section",undefined,"lab-preview");
  preview.setAttribute("aria-live","polite");
  box.append(preview);
  return ()=>{
    const values=fields.map(f=>f.value ? f.selectedOptions[0].textContent : "…");
    preview.replaceChildren();
    if (q.type==="placement" || q.type==="log_gap" || q.type==="config_fill" || q.type==="shared_fill") {
      const pre=el("pre");
      pre.append(el("code",q.panels[0].body.replace(/\{\{(\d+)\}\}/g,(_,n)=>values[Number(n)-1])));
      preview.append(pre);
      readingTools(preview);
    } else {
      q.items.forEach((item,i)=>{
        const row=el("div",undefined,"lab-edge");
        const dep=q.type==="dependency";
        row.append(el("span",dep?values[i]:item),el("b",dep?"→":"="),el("span",dep?item:values[i]));
        preview.append(row);
      });
    }
  };
}

function pairFields(q, ids, grade, box) {
  box.replaceChildren();
  box.className = "pair-fields";
  const fields = q.items.map((item, i) => {
    const row = el("label");
    const select = el("select");
    select.append(new Option("選んでください", ""));
    q.choices.filter(c=>allowedSlot(q,i,c.id)).forEach(c => select.append(new Option(markdown(c.text).textContent.trim(), c.id)));
    select.value = ids[i] || "";
    select.onchange = () => {
      refresh();
      session.selected = fields.map(f => f.value);
      saveSessions();
    };
    row.append(el("span",item), select);
    box.append(row);
    return select;
  });
  const preview = labPreview(q,box,fields);
  function refresh() {
    preview?.();
    const taken = new Set(fields.map(f => f.value));
    for (const field of fields) {
      for (const o of field.options)
        o.disabled = uniquePairs(q) && !!o.value && o.value !== field.value && taken.has(o.value);
    }
    grade.disabled = taken.has("");
  }
  refresh();
  return fields;
}

// Extra practice never records a full success for a subset of the question.
function missedPairs(q, response) {
  const box=el("details",undefined,"retry-pairs");
  box.append(el("summary","間違えた組だけもう一度"),el("p","この練習は正答率と復習日に影響しません。","muted"));
  const rows=[];
  for(const [i,key] of q.answers.entries()) {
    if(response[i]===key) continue;
    const row=el("label"), field=el("select"), status=el("small");
    field.append(new Option("選んでください",""));
    for(const c of q.choices) field.append(new Option(markdown(c.text).textContent.trim(),c.id));
    row.append(el("span",q.items[i]),field,status);
    rows.push({key,field,status});
    box.append(row);
  }
  const note=el("p");note.setAttribute("role","status");
  const grade=button("組を確認",()=>{
    for(const {field,key,status} of rows) {
      const ok=field.value===key;
      status.textContent=ok?"正解":"もう一度";
      status.className=ok?"right":"wrong";
      field.disabled=ok;
    }
    const hits=rows.filter(r=>r.field.disabled).length;
    note.textContent=hits+" / "+rows.length+" 組正解";
    grade.disabled=hits===rows.length;
  });
  grade.disabled=true;
  for(const {field} of rows) field.onchange=()=>{grade.disabled=rows.some(r=>!r.field.value);};
  box.append(grade,note);
  return box;
}

function pairs(q, ids) {
  const list = el("dl", undefined, "pair-fields");
  q.items.forEach((name, i) => {
    const row = el("div");
    row.append(el("dt",name));
    if (ids) {
      const correct = ids[i] === q.answers[i];
      if(!correct) row.classList.add("answer-difference");
      const value = el("dd",correct ? "正解" : "誤答",correct ? "right" : "wrong");
      value.append(markdown(choiceFor(q,ids[i]).text));
      row.append(value);
    }
    if (!ids || ids[i] !== q.answers[i]) {
      const answer = el("dd","正しい対応","right");
      answer.append(markdown(choiceFor(q,q.answers[i]).text));
      row.append(answer);
    }
    if (q.type === "matching") {
      const expected = choiceFor(q, q.answers[i]);
      const note = el("dd", undefined, "pair-note");
      if (ids && ids[i] !== expected.id) {
        const other = q.answers.indexOf(ids[i]);
        note.append(el("b", "選んだ答えが対応するのは「" + q.items[other] + "」です。"));
      }
      note.append(explanation(expected.explanation));
      row.append(note);
    }
    list.append(row);
  });
  return list;
}

// Keep the same IDs and item indexes in either direction. Only the visible
// labels change. In particular, never parse a plain item as author HTML.
function matchingView(q) {
  if (q.formal_ids?.length) {
    const choices = q.choices.map(c => q.formal_ids.includes(c.id)
      ? {...c, text:el("p",c.formal).outerHTML} : c);
    q = {...q, choices};
  }
  if (!q.flipped) return q;
  const items = q.answers.map(id => markdown(choiceFor(q,id).text).textContent.trim());
  const choices = q.choices.map(c => ({
    ...c, text:el("p", q.items[q.answers.indexOf(c.id)]).outerHTML
  }));
  return {...q, items, choices};
}

function question() {
  playing = true;
  const panel = $("quiz"),
    q = {...matchingView(round[pos])},
    previous = session.grades[pos],
    selected = new Set(previous ? previous.selected : session.selected);
  const top = el("div", undefined, "row"),
    track = el("div", undefined, "track");
  const bar = el("div");
  bar.style.width = ((pos + 1) / round.length) * 100 + "%";
  track.append(bar);
  top.append(
    el("b", "問題 " + (pos + 1) + " / " + round.length),
    button("終了", home, "link"),
  );
  if (!temporary) top.lastElementChild.before(bookmarkButton(q));
  const instruction = el(
    "p",
    q.variant_id==="find_input" ? "入力値の逆算 ・ 指定の結果になる入力を1つ選択" :
    casePrompts.has(q.type) ? casePrompts.get(q.type) :
    q.type === "grouping" ? "各項目のグループを選択。同じグループを何度でも使えます。" :
    q.flipped ? "説明に合う用語を選択。変更時は「選んでください」で解除できます。" :
    q.items ? "各項目に1つずつ対応させます。変更時は「選んでください」で解除できます。" :
    q.stages ? "選んだ行動で次の状況が変わります。最後にまとめて採点します。" :
    q.type === "log_diagnosis" ? "ログを根拠に原因を1つ選択" :
    q.type === "line_select" ? "枠のある行から1行を直接選択" :
    q.type === "repair" ? "修正後の内容を1つ選択" :
    q.type === "next_step" ? "次に取る行動を1つ選択" :
    q.type === "hotspot" ? "図の中から該当する箇所を1つ選択" :
    q.type === "spot_error" ? "最初に誤っている箇所を1つ選択" :
    q.pick ? q.choices.length + " 個から必要な " + q.pick +
      " 個だけを順に選択。再タップで解除、上下キーやドラッグで移動できます。" :
    q.type === "fill" ? "空欄の番号順に1回ずつ選択。再タップで解除、上下キーで移動できます。" :
    inOrder(q) ? "順に選択。再タップで解除、選択済みの項目は上下キーやドラッグで移動できます。" :
    q.type === "multiple" ? "当てはまるものをすべて選択" : "1 つ選択",
    "muted",
  );
  const info = el("details", undefined, "question-info");
  const meta = el("div", undefined, "question-meta");
  meta.append(el("span", q.categories.join(" / ") + " ・ " + levels[q.difficulty] + " ・ #" + q.number, "muted"));
  if (siteURL) meta.append(shareQuestion(q, true));
  info.append(el("summary", siteURL ? "問題情報・共有" : "問題情報"), meta);
  if (setTitle) info.append(el("p", setTitle, "set-title"));
  const reason=session.reasons?.[q.id];
  if(typeof reason==="string") info.append(el("p","今回の出題理由　"+reason,"study-reason"));
  const tools = el("div",undefined,"quiz-tools");
  tools.append(info);
  function deferredList() {
    tools.querySelector(".deferred-list")?.remove();
    const waiting=round.slice(session.grades.length).filter(item=>session.deferred?.includes(item.id));
    if (!waiting.length) return;
    const list=el("details",undefined,"deferred-list");
    list.append(el("summary","保留中 "+waiting.length+"問"));
    for (const item of waiting) {
      const label="#"+item.number+(session.exam?"":"　"+byId.get(item.id).title);
      if (previous || item===q) {
        list.append(el("div",label+(item===q?"（現在）":"")));
        continue;
      }
      list.append(button(label,()=>{
        if (pos!==session.grades.length || !ownsRound(session)) return notice("再開したタブで操作してください。");
        const index=round.indexOf(item);
        if (index<=pos) return;
        if (session.selected.some(Boolean) && !confirm("選択を取り消し、現在の問題を保留にしますか？")) return;
        session.deferred=[...new Set([...(session.deferred || []),q.id])];
        for (const items of [round,session.saved]) items.splice(pos,0,items.splice(index,1)[0]);
        session.selected=[];
        session.elapsed=0;
        session.revealed=false;
        saveSessions();
        navigate("quiz",true);
        question();
      },"link jump-deferred"));
    }
    tools.append(list);
  }
  deferredList();
  if (!previous && pos+1 < round.length) {
    tools.append(button("後回し",()=>{
      if (pos!==session.grades.length || !ownsRound(session))
        return notice("再開したタブで操作してください。");
      if (session.selected.some(Boolean) && !confirm("選択を取り消し、採点せず最後に回しますか？")) return;
      session.deferred=[...new Set([...(session.deferred || []),q.id])];
      for (const items of [round,session.saved]) items.push(items.splice(pos,1)[0]);
      session.selected = [];
      session.elapsed = 0;
      session.revealed = false;
      saveSessions();
      navigate("quiz",true);
      question();
    },"link defer"));
  }
  if (!temporary && !session.exam) tools.append(problemNote(q));
  panel.replaceChildren(top, track, tools);
  const target=sets.find(s=>s.card.dataset.target && s.ids.includes(q.id))?.card.dataset.target;
  if (target) panel.append(el("p", "対象　" + target, "muted question-target"));
  panel.append(markdown(q.question, "prompt"), instruction);
  if (window.matchMedia("(max-width: 680px)").matches) q.layout = "vertical";
  panel.dataset.decoration = q.decoration;
  const optionsBox = el("div", undefined, "choices " + q.layout);
  const grade = button(session.exam ? (pos+1 === round.length ? "回答して結果を見る" : "回答して次へ") : "答え合わせ", evaluate, "primary");
  const ordered = inOrder(q);
  function saveSelection() {
    choices.forEach((node, j) =>
      node.setAttribute("aria-pressed", String(selected.has(q.choices[j].id))));
    grade.disabled = !selected.size;
    plan?.render();
    renderStage?.(true);
    if (q.type === "repair" || q.type === "minimal_fix") previewRepair();
    session.selected = [...selected];
    saveSessions();
  }
  grade.disabled = !selected.size;
  const choices = q.choices.map((c, i) => {
    const b = button(
      "",
      () => {
        if (q.stages && !validPath(q, [...selected, c.id])) return;
        if (selected.has(c.id)) selected.delete(c.id);
        else {
          if (singleChoice(q) || (ordered && q.answers.length === 1)) selected.clear();
          if (ordered && selected.size >= q.answers.length) {
            plan.full();
            return;
          }
          selected.add(c.id);
        }
        saveSelection();
      },
      "option",
    );
    b.setAttribute("aria-pressed", String(selected.has(c.id)));
    b.append(el("span", String.fromCharCode(65 + i)), choiceBody(q, c));
    if (ordered) b.append(el("small", "", "rank"));
    optionsBox.append(b);
    return b;
  });
  if (onDiagram(q)) {
    optionsBox.className = "targets";
    optionsBox.replaceChildren(targets(q, choices));
  } else if (q.type === "line_select") {
    optionsBox.replaceChildren(sourceView(q, choices));
  } else if (q.type === "spot_error") optionsBox.className = "choices vertical";
  const plan = ordered ? answerPlan(q, selected, choices, grade, saveSelection) : null;
  if (plan) {
    optionsBox.classList.add("ordered");
    plan.render();
  }
  const ids = previous ? previous.selected : session.selected;
  const fields = q.items ? pairFields(q, ids, grade, optionsBox) : null;
  spaceTools(q,tools,optionsBox);
  grade.classList.add("quiz-submit");
  const renderStage = q.stages ? stageView(q, selected, choices, grade, optionsBox, saveSelection) : null;
  renderStage?.(false);
  const controls = q.type === "fill" ? [plan.panel, optionsBox, grade] :
    plan ? [optionsBox, plan.panel, grade] : [optionsBox, grade];
  const prompt = panel.querySelector(".prompt");
  if(["diagram_map","packet_path","placement","dependency"].includes(q.type)) renderVisuals(prompt);
  function previewRepair() {
    const draft = prompt.querySelector(".revision");
    draft.replaceChildren();
    const choice = choiceFor(q, [...selected][0]);
    draft.hidden = !choice;
    if (choice) draft.append(el("h3", "選択中の修正案"), choiceBody(q, choice));
  }
  if (q.situation) {
    const scene = explanation(q.situation, "situation");
    const repair = q.type === "repair";
    scene.prepend(el("h3", repair ? "修正前" : "現在の状況"));
    prompt.prepend(scene, el("h3", repair ? "修正の要件" : "目的"));
  }
  codeTools(prompt, q);
  if(!session.exam && !previous) {
    const terms=el("details",undefined,"term-hints");
    terms.append(el("summary","初めての用語を確認する（ヒント）"));
    const topic=prompt.textContent;
    for(const [term,description] of dictionary) {
      if(!topic.includes(term) || q.choices.some(c=>plainText(c.text).trim()===term)) continue;
      if (/^[a-z0-9]+$/i.test(term) && !new RegExp("(^|[^a-zA-Z0-9_])"+term+"($|[^a-zA-Z0-9_])").test(topic)) continue;
      const note=el("details");
      note.append(el("summary",term),el("p",description));
      terms.append(note);
    }
    if(terms.children.length>1) prompt.append(terms);
  }
  // Keep the log in the prompt during retrieval. Highlight only after grading.
  const log = q.type === "log_diagnosis" ? sourceView(q) : null;
  if (log) prompt.append(log);
  function evidence(show) {
    if (!log) return;
    for (const line of q.evidence)
      log.children[line-1].classList.toggle("evidence", show);
  }
  if (q.type === "repair" || q.type === "minimal_fix") {
    const draft = el("section", undefined, "situation revision");
    draft.setAttribute("aria-live","polite");
    prompt.append(draft);
    previewRepair();
  }
  prompt.tabIndex = -1;
  if (q.retrieval && !previous && !session.revealed && q.type !== "spot_error" && !onDiagram(q)) {
    const reveal = button(
      "選択肢を表示する",
      () => {
        session.revealed = true;
        saveSessions();
        reveal.replaceWith(...controls);
        (fields?.[0] || optionsBox.querySelector("button")).focus({ preventScroll: true });
      },
      "primary",
    );
    if (q.stages) {
      const first = el("p",q.stages[0],"situation");
      panel.append(first);
      reveal.addEventListener("click", () => first.remove(), {once:true});
    }
    if (fields) {
      const labels = el("ul");
      q.items.forEach(name => labels.append(el("li",name)));
      panel.append(labels);
      reveal.addEventListener("click", () => labels.remove(), {once:true});
    }
    if (q.type === "fill") {
      // The diagram is part of the prompt. Only gate the candidates.
      const empty = fillFigure(q, []);
      panel.append(empty);
      reveal.addEventListener("click", () => empty.remove(), { once: true });
    }
    panel.append(reveal);
  } else panel.append(...controls);
  materialTools(prompt,optionsBox);
  prompt.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  readingTools(prompt);
  if (q.type==="line_select" || onDiagram(q)) {
    // Keep expansion outside the selectable row or hotspot.
    readingTools(optionsBox);
  }
  panel.onkeydown = e => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.target.closest("dialog,input,textarea,select")) return;
    if (e.ctrlKey && e.key === "Enter" && !grade.disabled && grade.isConnected) {
      e.preventDefault();
      grade.click();
    }
    if (!e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(e.key) && !e.repeat && !session.grades[pos]) {
      const options = choices.filter(node => node.isConnected && !node.disabled && node.getClientRects().length);
      const option = options[Number(e.key)-1];
      if (option) { e.preventDefault(); option.focus(); option.click(); }
    }
  };
  if (previous) feedback(previous.correct);
  else started = performance.now() - session.elapsed;
  function evaluate() {
    if (grade.disabled || !grade.isConnected || pos !== session.grades.length)
      return;
    if (!ownsRound(session)) {
      notice("別のタブで再開した演習です。そちらのタブで続けてください。");
      return;
    }
    grade.disabled = true;
    const response = fields ? fields.map(f => f.value) : [...selected];
    const correct = update(q, response);
    session.grades.push({ correct, selected: response });
    if (session.deferred) session.deferred=session.deferred.filter(id=>id!==q.id);
    deferredList();
    session.selected = [];
    session.revealed = false;
    session.elapsed = 0;
    saveSessions();
    if (session.exam) {
      pos++;
      navigate("quiz", true);
      if (pos < round.length) question();
      else finish();
      return;
    }
    feedback(correct);
  }
  function feedback(correct) {
    address("quiz");
    grade.remove();
    tools.querySelector(".defer")?.remove();
    const responseKey=session.grades[pos].selected;
    const keys=[q.answers,...(q.alternatives || [])];
    if (correct && q.alternatives?.length) {
      const key=keys.find(k=>k.length===responseKey.length && k.every((v,i)=>responseKey[i]===v));
      if(key) q.answers=key;
    }
    prompt.querySelector(".revision")?.remove();
    const box = el("div", undefined, "feedback");
    const result = el(
      "h2",
      correct ? "正解！" : "不正解",
      correct ? "right" : "wrong",
    );
    const simple = singleChoice(q) && q.answers.length === 1 && responseKey.length === 1;
    box.append(result);
    if (correct && !simple && !ordered && !fields && !q.stages) {
      for (const id of q.answers) box.append(choiceBody(q,choiceFor(q,id)));
    }
    if (log) {
      evidence(true);
      box.append(el("h3", "判断の根拠"), el("p", q.evidence.map(n => n + "行目").join("、")));
      for (const n of q.evidence)
        box.append(log.children[n-1].cloneNode(true));
    }
    if (plan) {
      plan.panel.remove();
      box.append(compareOrder(q, selected));
    } else if (q.stages) {
      optionsBox.remove();
      if (!correct) box.append(el("h3","あなたの手順"),pathSummary(q,selected,q.answers));
      box.append(el("h3","正しい手順"),pathSummary(q,q.answers,[...selected]));
    } else if (fields) {
      optionsBox.remove();
      box.append(pairs(q, session.grades[pos].selected));
    } else if (!correct && !simple) box.append(compareAnswers(q, selected));
    if(q.type==="matching") {
      const correctList=el("details",undefined,"correct-mapping");
      const mappings=el("dl");
      q.items.forEach((label,i)=>{
        const dd=el("dd");
        dd.append(markdown(choiceFor(q,q.answers[i]).text));
        mappings.append(el("dt",label),dd);
      });
      correctList.append(el("summary","正しい対応だけを見る"),mappings);
      box.append(correctList);
      const hits=q.answers.filter((id,i)=>responseKey[i]===id).length;
      if(hits<q.answers.length) result.after(missedPairs(q,responseKey));
      result.after(el("p","項目別得点 "+hits+" / "+q.answers.length+" 点（全項目正解で1問正解）","pair-score"));
    }
    if(keys.length>1) {
      const also=el("details");
      also.append(el("summary","ほかの正解手順"));
      for(const path of keys) if(path!==q.answers) also.append(q.stages?pathSummary(q,path):answerFigure(q,path));
      box.append(also);
    }
    box.append(answerSummary(q));
    for (const [i,code] of prompt.querySelectorAll(".case-panels pre>code").entries()) {
      const focus = q.panels?.[i]?.focus;
      if (!focus?.length) continue;
      if(q.panels[i].language==="terminal") {
        consoleLines(code,focus);
        continue;
      }
      const raw = code.textContent;
      code.replaceChildren();
      raw.split("\n").forEach((line,j) => {
        if (j) code.append("\n");
        const marked = focus.includes(j+1);
        code.append(el(marked ? "mark":"span", line, "patch-line "+(line.startsWith("+")?"addition":line.startsWith("-")?"deletion":"context-line")));
      });
    }
    const review = el("details",undefined,"pinned-review");
    review.append(el("summary","問題と回答を固定表示"));
    const material = el("div");
    material.append(markdown(q.question,"prompt"));
    renderLessons(material);
    if (q.panels) material.append(casePanels(q));
    if (q.source) material.append(sourceView(q));
    if (q.situation) material.append(markdown(q.situation));
    for (const code of material.querySelectorAll("pre code.language-terminal")) consoleLines(code);
    const response = session.grades[pos].selected;
    material.append(el("h3","あなたの回答"));
    for (const [i,id] of response.entries()) {
      const choice = choiceFor(q,id);
      if (!choice) continue;
      const line = el("div",undefined,"answer-line");
      if (q.items) line.append(el("b",q.items[i]));
      line.append(choiceBody(q,choice));
      material.append(line);
    }
    review.append(material);
    const other = el("details", undefined, "choice-notes");
    other.append(el("summary", correct ? "選択肢ごとの解説" : "その他の選択肢"));
    const mainAnswers = el("section", undefined, "key-answers");
    if (!simple && q.type !== "matching")
      box.append(el("h3", q.type === "next_step" ? "それぞれの行動の結果" : "選択肢ごとの解説"));
    choices.forEach((b, i) => {
      if (q.type === "matching") return;
      const c = q.choices[i],
        good = q.answers.includes(c.id);
      b.disabled = true;
      if (ordered) {
        b.draggable = false;
        b.classList.toggle("bad", [...selected].indexOf(c.id) !== q.answers.indexOf(c.id));
      } else if (good || selected.has(c.id)) b.classList.add(good ? "good" : "bad");
      const label = q.stages ? q.stages[c.stage - 1] + (good ? " ・ 正解の手順" : keys.some(k=>k.includes(c.id)) ? " ・ 別の正解手順で使用" : " ・ 別の選択") :
        fields ? q.items.filter((_, j) => q.answers[j] === c.id).join("、") || "該当なし" :
        ordered ? String.fromCharCode(65 + i) +
        (good ? " ・ 正しい位置 " + (q.answers.indexOf(c.id) + 1) + " 番目" : " ・ 対象外") :
        (c.line ? c.line + "行目" : String.fromCharCode(65 + i)) +
        (good ? "　正解" : "　不正解") +
        (selected.has(c.id) ? " ・ 選択済み" : "");
      const detail = el(
        "div",
        undefined,
        good ? "correct-detail" : "other-detail",
      );
      const mistaken = !good && selected.has(c.id);
      if (mistaken) detail.classList.add("mistaken");
      detail.append(
        el("b", label, good ? "right" : mistaken ? "wrong" : "muted"),
      );
      const body = choiceBody(q, c);
      body.classList.add(good ? "answer-text" : "choice-text");
      detail.append(body);
      const why = explanation(c.explanation);
      const repeated = good && (c.explanation?.trim() === q.explanation?.trim() ||
        (!why.querySelector("figure,pre,img,table,a,svg") && why.textContent.trim() &&
          [...box.querySelectorAll(".takeaway p,.answer-summary p")].some(p=>p.textContent.trim()===why.textContent.trim())));
      if (!simple) {
        if (!repeated) detail.append(why);
        box.append(detail);
      } else if (good || mistaken) {
        detail.firstElementChild.textContent = (mistaken ? "あなたの回答" : "正解") +
          " ・ " + (c.line ? c.line + "行目" : String.fromCharCode(65 + i));
        if (correct && !repeated) {
          const note = el("div", undefined, "correct-detail");
          note.append(el("b", label), why);
          other.append(note);
        } else if (!repeated && (why.querySelector("a,figure,pre,img,table") ||
                   why.textContent.trim() !== box.querySelector(".takeaway p")?.textContent.trim())) {
          detail.append(why);
        }
        if (mistaken) mainAnswers.prepend(detail);
        else mainAnswers.append(detail);
      } else {
        detail.append(why);
        other.append(detail);
      }
    });
    if (simple) {
      result.after(mainAnswers);
      if (!correct) mainAnswers.after(answerDifference(choiceFor(q,responseKey[0]),choiceFor(q,q.answers[0])));
      if (other.childElementCount > 1) box.append(other);
    }
    result.before(review);
    function link(text, url) {
      const a = el("a", text + " ↗");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      box.append(a);
    }
    if (q.articles?.length || q.references?.length)
      box.append(el("h3", "補足・参考資料", "supplement"));
    for (const a of q.articles || [])
      link(
        "記事で復習する",
        new URL(
          "/posts/" + encodeURIComponent(a.slug) + "/",
          document.body.dataset.blog,
        ),
      );
    for (const ref of q.references || []) link(ref.title, ref.url);
    if(!correct) {
      const ids=session.grades[pos].selected;
      const mixed=q.choices.filter(c=>ids.includes(c.id) && !q.answers.includes(c.id));
      if (!simple && mixed.length && q.answers.length===1) {
        const help=el("details",undefined,"why-missed");
        help.append(el("summary","迷いやすい違い"));
        for(const c of [...mixed,choiceFor(q,q.answers[0])]) {
          help.append(choiceBody(q,c),markdown(c.explanation));
        }
        box.append(help);
      }
      explainRepeat(q,box);
    }
    reviewLinks(box,prompt);
    const summary = box.querySelector(".answer-summary");
    if (summary && !summary.childNodes.length) summary.remove();
    for(const detail of box.querySelectorAll(".correct-detail,.other-detail,.pair-fields dd")){
      for(const p of detail.querySelectorAll("p"))if(!p.closest(".answer-text,.choice-text,figure,button"))inlineWords(p);
    }
    termsFor(q,box);
    compareConcepts(box,q);
    readingTools(box);
    appendRelated(box,q);
    const gradeState = session.grades[pos];
    const nextLabel = pos + 1 === round.length ? "結果を見る" : "次の問題へ";
    function next() {
      delete gradeState.recall;
      saveSessions();
      pos++;
      navigate("quiz");
      if (pos < round.length) question();
      else finish();
    }
    // Never move a graded item or replace an in-progress answer on back navigation.
    if (!session.exam && defaults.concept_review && pos + 1 === session.grades.length && !session.selected.length && !session.revealed && !session.elapsed) {
      let topics = [q.concept_id].filter(Boolean);
      const perItem = q.type === "matching" && q.choices.some(c => c.concept_id);
      if (perItem) {
        const picked = gradeState.selected;
        topics = q.answers.filter((id,i) => correct || picked[i] !== id)
          .map(id => choiceFor(q,id).concept_id).filter(Boolean);
      }
      const pairs=confusions();
      for (const id of [...topics]) if (pairs.has(id)) topics.push(pairs.get(id).other);
      // Prefer a direct peer, including a matching question's composite topic.
      const direct = p => q.concept_id && p.concept_id === q.concept_id && p.id !== q.id;
      const related = p => direct(p) || (topics.includes(p.concept_id) && p.id !== q.id &&
        (!perItem || p.type !== "matching"));
      const peers = bank.filter(related);
      const scheduled = round.findIndex((p, i) => i > pos && direct(p));
      const pending = scheduled >= 0 ? scheduled : round.findIndex((p,i)=>i>pos && related(p));
      const extra = peers.filter(p => !round.some(item => item.id === p.id));
      const candidate = extra.find(p => direct(p) && !record(p)) || extra.find(direct) ||
        extra.find(p => !record(p)) || extra[0];
      if (pending >= 0 || candidate) {
        const existing = pending >= 0;
        const label = existing ? "関連問題を次に解く" : "関連問題を追加して解く（＋1問）";
        const peer = existing ? round[pending] : candidate;
        const suggestion = el("aside",undefined,"peer-practice");
        suggestion.append(el("b",direct(peer) ? "同じテーマで確認" : "関連するテーマで確認"),
          el("div","#"+peer.number+"　"+byId.get(peer.id).title));
        const links = box.querySelector(".related-links");
        if (links) links.before(suggestion);
        else box.append(suggestion);
        suggestion.append(button(label, function insertRelated() {
          if (!existing && pendingStudy([candidate.id],()=>{if(box.isConnected) insertRelated();})) return;
          if (existing) {
            round.splice(pos + 1, 0, round.splice(pending, 1)[0]);
            session.saved.splice(pos + 1, 0, session.saved.splice(pending, 1)[0]);
          } else {
            const [item] = deal({filter: {ids: [candidate.id]}, shuffle: false});
            const saved = session.saved.slice();
            saved.splice(pos + 1, 0, saveItem(item));
            round = resumeItems(saved);
            session.saved = saved;
          }
          next();
        }, "related-next"));
      }
    }
    const actions = el("div", undefined, "study-actions quiz-submit");
    actions.append(
      button("解説を隠して思い出す", () => show("prompt"), "link"),
      ...(session.grades.length === round.length && pos+1 < round.length ? [button("結果に戻る", () => { pos=round.length; navigate("quiz"); finish(); })] : []),
      button(nextLabel, next, "primary"),
    );
    const recall = el("section", undefined, "recall");
    box.append(button("↑ 問題の先頭へ",()=>window.scrollTo(0,0),"link inline-top"));
    panel.append(box, actions, recall);

    // Only the view is saved with the round. Self-checks never call grade.
    function show(stage) {
      gradeState.recall = stage;
      saveSessions();
      render(stage);
    }
    function render(stage) {
      const active = stage === "prompt" || stage === "answer";
      evidence(stage !== "prompt");
      for (const node of [instruction, optionsBox, box, actions])
        node.hidden = active;
      recall.hidden = !active;
      recall.replaceChildren();
      if (!active) {
        result.tabIndex = -1;
        result.focus({ preventScroll: true });
        box.scrollIntoView({ block: "start" });
        return;
      }
      if (stage === "prompt") {
        if (q.type === "fill") recall.append(fillFigure(q, []));
        if (fields) q.items.forEach(name => recall.append(el("p", name)));
        if (q.stages) recall.append(el("p",q.stages[0]));
        if (q.type === "line_select") recall.append(sourceView(q));
        if (onDiagram(q)) recall.append(targets(q));
        else if (q.type === "spot_error") recall.append(stepsFor(q, q.choices.map(c => c.id)));
        recall.append(
          el("h2", "答えと理由を思い出してみよう"),
          el("p", "この確認は成績や復習日に影響しません。", "muted"),
          button("答えを確認する", () => show("answer"), "primary"),
        );
        prompt.focus({ preventScroll: true });
        prompt.scrollIntoView({ block: "start" });
        return;
      }
      const heading = el("h2", "正解", "right");
      if (q.type === "spot_error" || q.type === "hotspot") {
        const index = q.choices.findIndex(c => c.id === q.answers[0]);
        heading.textContent += " · " + (index + 1) + " 番目の候補";
      }
      if (q.type === "line_select") heading.textContent += " · " + choiceFor(q, q.answers[0]).line + "行目";
      recall.append(heading);
      if (q.stages) recall.append(pathSummary(q,q.answers));
      else if (fields) recall.append(pairs(q));
      else if (ordered) recall.append(answerFigure(q, q.answers));
      else for (const c of q.choices) {
        if (q.answers.includes(c.id))
          recall.append(markdown(c.text, "recalled-answer"));
      }
      const point = box.querySelector(".takeaway");
      if (point) recall.append(point.cloneNode(true));
      readingTools(recall);
      const check = el("div", undefined, "study-actions");
      check.append(
        button("もう一度読む", () => show(null)),
        button("思い出せた · " + nextLabel, next, "primary"),
      );
      recall.append(check);
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      recall.scrollIntoView({ block: "start" });
    }
    render(gradeState.recall);
  }
}
function finish() {
  playing = false;
  sync?.flush();
  const panel = $("quiz");
  const missed = round
    .filter((_, i) => !session.grades[i].correct)
    .map((q) => q.id);
  const hits = round.length - missed.length;
  delete panel.dataset.decoration;
  panel.replaceChildren(
    el("h2", round.length + " 問中 " + hits + " 問正解"),
    scoreBar("正答率",hits,round.length),
  );
  if (setTitle) panel.prepend(el("h1", setTitle, "set-title"));
  if (session.exam && setTitle==="苦手の卒業テスト")
    panel.append(el("h3",missed.length?"再確認　間違えた内容を復習しましょう":"合格　苦手を克服できました"));
  const actions = el("div",undefined,"result-actions");
  const retry = round.filter(q=>missed.includes(q.id) && byId.get(q.id)?.variants?.length);
  if (retry.length) {
    const preferred = Object.fromEntries(retry.map(q=>{
      const variants = ["",...byId.get(q.id).variants.map(v=>v.id)];
      return [q.id,variants[(variants.indexOf(q.variant_id || "")+1)%variants.length]];
    }));
    actions.append(button("別パターンで再挑戦（"+retry.length+"問）",()=>
      start({filter:{ids:retry.map(q=>q.id)},mode:"standard",preferred,shuffle:false},"別パターンで復習")));
  }
  if (missed.length)
    actions.prepend(
      button(
        "間違えた " + missed.length + " 問を解き直す",
        () =>
          start(
            {
              filter: { ids: missed }, mode:"standard",
              preferred:Object.fromEntries(round.map(q=>[q.id,q.variant_id || ""])),
              shuffle: setTitle ? false : $("shuffle").checked,
            },
            session.exam ? "実力テストの復習" : setTitle,
          ),
        "primary",
      ),
    );
  actions.append(
    button(
      setTitle ? "問題集に戻る" : "出題条件に戻る",
      setTitle ? home : showFilters,
      missed.length ? "link" : "primary",
    ),
  );
  panel.append(actions);
  testResults(panel);
  window.scrollTo(0, 0);
}
function answerDifference(mine,answer) {
  const chars=c=>Array.from(markdown(c.text).textContent.replace(/\n$/,""));
  const a=chars(mine), b=chars(answer);
  let i=0, j=0;
  const n=Math.min(a.length,b.length);
  while (i<n && a[i]===b[i]) i++;
  while (j<n-i && a[a.length-j-1]===b[b.length-j-1]) j++;
  const diff=el("div",undefined,"answer-diff");
  if (i===n && a.length===b.length) return diff;
  for (const [text,label,tag] of [[a,"自分","del"],[b,"正答","ins"]]) {
    const code=el("code");
    const middle=el(tag,text.slice(i,text.length-j).join(""));
    code.append(text.slice(0,i).join(""),middle,text.slice(text.length-j).join(""));
    const line=el("div");
    line.append(el("small",label),code);
    diff.append(line);
  }
  return diff;
}
function topShortcut() {
  const jump = button("↑ 先頭",()=>{
    const target = document.querySelector("header .brand");
    target.focus({preventScroll:true});
    window.scrollTo(0,0);
  },"back-top");
  const update = () => { jump.hidden = scrollY < Math.max(400,innerHeight*.8); };
  document.body.append(jump);
  window.addEventListener("scroll",update,{passive:true});
  window.addEventListener("resize",update);
  update();
}
async function init() {
  if (!temporary) await sync?.open();
  try {
    const raw = temporary ? null : localStorage.getItem(key);
    if (raw) restore(parseBackup(raw));
  } catch {
    writable = false;
    notice("保存済みの履歴を読み込めません。今回は一時保存のみです。");
  }
  if (sync?.active && writable) await sync.flush();
  performance.mark("forge-start");
  const go = new Go();
  const [data, wasm] = await Promise.all([
    publicJSON(document.body.dataset.catalog || "questions.json"),
    WebAssembly.instantiateStreaming(fetch(assetRoot + "quiz.wasm"), go.importObject),
  ]);
  go.run(wasm.instance);
  performance.mark("forge-wasm");
  performance.measure("Wasm 起動","forge-start","forge-wasm");
  bank = data.bank || data;
  searchFile = data.search;
  call("load", { bank });
  byId = new Map(bank.map((q) => [q.id, q]));
  categories = [...new Set(bank.flatMap((q) => q.categories))];
  subjectLabels = categoryLabels(categories);
  initSets();
  initSearch();
  topShortcut();
  $("custom").onclick = showFilters;
  if (sets.length) $("library").querySelector(".amount").oninput = updateSets;
  options("category", categories);
  options(
    "tag",
    bank.flatMap((q) => q.tags || []),
  );
  options(
    "article",
    bank.flatMap((q) => (q.articles || []).map((a) => a.slug)),
    "記事 #",
  );
  const nums = bank.map((q) => q.number);
  $("from").placeholder = Math.min(...nums);
  $("to").placeholder = Math.max(...nums);
  for (const [id, value] of Object.entries({
    shuffle: defaults.shuffle_questions,
    choiceShuffle: defaults.shuffle_choices,
    varyLayout: defaults.shuffle_layout,
    varyDecoration: defaults.shuffle_decoration,
    retrieval: defaults.retrieval_practice,
  })) {
    $(id).defaultChecked = value;
  }
  if (defaults.adaptive_review)
    $("mode").querySelector('[value="adaptive"]').defaultSelected = true;
  if (!defaults.concept_review)
    $("mode").querySelector('[value="related"]').remove();
  $("filters").oninput = preview;
  $("filters").onreset = () => {
    $("advanced").open = false;
    $("learning").open = false;
    setTimeout(() => {
      preview();
      rememberControls();
    }, 0);
  };
  $("filters").onsubmit = (e) => {
    e.preventDefault();
    const params = preview();
    if (params) start(params);
  };
  $("home").disabled = false;
  $("records").disabled = false;
  $("home").onclick = home;
  $("records").onclick = showHistory;
  $("preferences").disabled = false;
  $("preferences").onclick = showSettings;
  if (!temporary) {
    sync?.bind();
    window.addEventListener("storage",e=>{
      if (e.key!==localStudyKey(key,"round-resets") || !e.newValue) return;
      if (!sync?.active) {
        try { restore(parseBackup(localStorage.getItem(key))); }
        catch { writable = false; }
      }
      discardRounds(staleRound);
    });
  }
  $("loading").hidden = true;
  loadSessions();
  history.scrollRestoration = "manual";
  document.addEventListener("input", rememberControls);
  // A loading dialog also fires toggle. It must not invalidate its own navigation.
  document.addEventListener("toggle", event=>{
    if (event.target.matches("details[id]")) rememberControls();
  },true);
  window.addEventListener("pagehide", pauseTimer);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      if (sync || temporary) return location.reload();
      loadSessions();
      visit(history.state);
    }
  });
  window.addEventListener("popstate", (e) => {
    pauseTimer();
    visit(e.state);
  });
  visit(history.state);
  performance.measure('問題集の準備','forge-start');
  if (searchFile) offlineControls();
}
init().catch((err) => {
  console.error(err);
  $("loading").textContent =
    "読み込みに失敗しました。HTTP サーバーから開いてください。";
});

function explainRepeat(q,box) {
  const last=events.filter(e=>e.id===q.id && e.version===q.version).slice(-2);
  if(last.length<2 || last.some(e=>e.correct)) return;
  const [a,b]=last;
  const same = a.variant_id===b.variant_id && a.selected_ids?.length &&
    a.selected_ids.some((id,i)=>b.selected_ids?.[i]===id && (q.items ? q.answers[i]!==id : !q.answers.includes(id)));
  const panel=el("section",undefined,"foundation");
  panel.append(el("h3",same?"同じ選択で迷ったら":"基礎に戻って確認"));
  const base=byId.get(q.id);
  const alt = base.variants?.find(v=>v.task && v.id!==q.variant_id)?.task;
  const example=q.variant_id?base:alt;
  if (example?.explanation) panel.append(markdown(example.question,"prompt"),markdown(example.explanation));
  else panel.append(markdown(base.explanation));
  box.append(panel);
}
