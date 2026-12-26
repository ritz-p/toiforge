// History entries point into one shared round. Revisiting an earlier entry
// must see grades recorded later, never a stale, answerable copy.
let roundsKey = "toideck:rounds:v1";
let sessions = new Map(),
  session,
  restoring = false;
function loadSessions() {
  if (temporary) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(roundsKey));
    sessions = new Map(Array.isArray(saved) ? saved.slice(-8) : []);
  } catch {
    // Session storage is optional. Back/forward still work in this document.
  }
}
function saveSessions() {
  saveCheckpoint();
  if (temporary) return;
  try {
    sessionStorage.setItem(roundsKey, JSON.stringify([...sessions]));
  } catch {
    // Do not reload a stale (ungraded) snapshot after a failed write.
    try {
      sessionStorage.removeItem(roundsKey);
    } catch {}
    notice("このタブでは再読み込み後に演習を復元できません。");
  }
}
function clearSessions() {
  clearStudy(key);
  try {sessionStorage.removeItem(key+":books");} catch {}
  sessions.clear();
  session = null;
  saveSessions();
}
function controls(values) {
  const fields = document.querySelectorAll(
    "input[id], select[id], input[type=radio], details[id]",
  );
  const result = {};
  for (const field of fields) {
    const name = field.id || field.name + "-" + field.value;
    const prop =
      field.tagName === "DETAILS"
        ? "open"
        : ["checkbox", "radio"].includes(field.type)
          ? "checked"
          : "value";
    if (values && Object.hasOwn(values, name)) field[prop] = values[name];
    result[name] = field[prop];
  }
  if (values) $("found").hidden = values.shelfOnly === true;
  result.shelfOnly = $("found").hidden;
  return result;
}
const categoryPaths = JSON.parse(document.body.dataset.categories || "[]") || [];
function questionPath(q) {
  return "/questions/" + q.number;
}
function route(view) {
  if (view === "quiz" && round[pos]) {
    const q = round[pos];
    const graded = session.grades[pos] && (!session.exam || session.grades.length === round.length);
    const title = graded ? "#" + q.number + " " + byId.get(q.id).title : "問題 #" + q.number;
    return [questionPath(q), title];
  }
  if (view === "book") {
    const set = sets.find(s => s.title === $("book").dataset.title);
    return ["/sets/" + set.card.dataset.slug, set.title];
  }
  if (view === "library") {
    const parent = $("category-picks").querySelector(":checked")?.value;
    const child = childPicks.get(parent)?.querySelector(":checked")?.value || "";
    const match = categoryPaths.find(([p,c]) => p === parent && c === child);
    if (match) return [match[2], [parent, child].filter(Boolean).join(" › ")];
  }
  if (view === "settings") return ["/history?settings", "設定"];
  if (view === "history") return ["/history", "学習履歴"];
  if (view === "setup" && sets.length) return ["/setup", "出題条件"];
  return ["/", ""];
}
function address(view) {
  if (!siteURL) return;
  const [path, title] = route(view);
  const name = document.querySelector(".brand").textContent;
  document.title = title ? title + " | " + name : name + " | 技術の問題集";
  document.querySelector('link[rel="canonical"]').href = siteURL + path.split("?")[0];
  return path;
}
// Public links carry only a stable resource key. A new history entry has
// no pointer to another tab's private session, even if localStorage is shared.
function openPath(path) {
  if (path === "/history") {
    if (location.search === "?settings") {
      showSettings();
      return "settings";
    }
    showHistory();
    return "history";
  }
  if (path === "/setup") {
    showFilters();
    return "setup";
  }
  const category = categoryPaths.find(([, , url]) => url === path);
  const pick = (field, name) => {
    if (!field) return;
    for (const input of field.querySelectorAll("input"))
      input.checked = input.value === name;
  };
  pick($("category-picks"), category?.[0] || "");
  if (category) {
    pick(childPicks.get(category[0]), category[1]);
    home();
    return "library";
  }
  const set = sets.find(s => "/sets/" + s.card.dataset.slug === path);
  if (set) {
    browseBook(set);
    return "book";
  }
  const q = bank.find(q => questionPath(q) === path);
  if (q) {
    const params = new URLSearchParams(location.search);
    const variant = params.get("variant");
    if (variant !== null) {
      const v = q.variants?.find(item => item.id === variant);
      if ((!variant || v) && params.get("version") === String(q.version)) {
        openResult(q, v, "共有された問題");
        return "quiz";
      }
      notice("この版またはパターンはありません。現在の問題を表示します。");
    }
    start({ filter: { ids: [q.id] }, shuffle: false, mode: "standard" });
    return "quiz";
  }
  if (path !== "/") notice("リンク先が見つかりません。");
  home();
  return sets.length ? "library" : "setup";
}
function navigate(view, replace = false, expanded = null) {
  advanceNavigation();
  if (restoring) return;
  const state = { view, fields: controls() };
  if (view === "book") Object.assign(state, { title: $("book").dataset.title, expanded, bookFilter:$("book").bookFilter });
  if (view === "quiz") Object.assign(state, { id: session.id, pos });
  try {
    const path = address(view);
    const same = history.state?.view === view && (!path || location.pathname + location.search === path);
    if (replace || (view !== "quiz" && same))
      history.replaceState(state, "", path);
    else history.pushState(state, "", path);
  } catch {
    notice("ブラウザの画面履歴を更新できませんでした。");
  }
}
function rememberControls() {
  const view = history.state?.view;
  if (view === "setup" || view === "library") navigate(view, true);
}
function saveItem(q) {
  return {
    id: q.id,
    version: q.version,
    variant_id: q.variant_id,
    format: q.format,
    order: q.choices.map((c) => c.id),
    shuffled: q.shuffled,
    layout: q.layout,
    decoration: q.decoration,
    retrieval: q.retrieval,
    flipped: q.flipped,
    formal_ids: q.formal_ids,
  };
}
function resumeItems(saved) {
  const items = call("resume", {saved, settings: defaults});
  items.forEach((q,i) => {
    const ids = saved[i].formal_ids;
    if (ids === undefined) return;
    if (!Array.isArray(ids) || !ids.every(id => choiceFor(q,id)?.formal)) throw Error();
    q.formal_ids = ids;
  });
  return items;
}
function newSession(exam = false, reasons) {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  const saved = round.map(saveItem);
  session = {
    id,
    setTitle,
    revision:resetState().revision,
    reasons,
    exam,
    saved,
    grades: [],
    selected: [],
    revealed: false,
    elapsed: 0,
  };
  sessions.set(id, session);
  if (sessions.size > 8) sessions.delete(sessions.keys().next().value);
  saveSessions();
}
function resume(state) {
  const data = sessions.get(state.id);
  if (
    !data ||
    staleRound(data) || data.id !== state.id ||
    typeof data.setTitle !== "string" ||
    !Array.isArray(data.saved) ||
    !Array.isArray(data.grades) ||
    data.grades.length > data.saved.length ||
    !Number.isInteger(state.pos) ||
    state.pos < 0 ||
    state.pos > data.grades.length ||
    typeof data.revealed !== "boolean" ||
    !Number.isFinite(data.elapsed) ||
    data.elapsed < 0
  )
    throw Error();
  const items = resumeItems(data.saved);
  for (const [i, q] of items.entries()) {
    if (i > data.grades.length) break;
    const grade = data.grades[i];
    const ids = i < data.grades.length ? grade.selected : data.selected;
    if (
      !Array.isArray(ids) ||
      (q.items ? !validPairs(q, ids, grade) : new Set(ids).size !== ids.length) ||
      (q.stages && !validPath(q, ids, grade)) ||
      (singleChoice(q) && ids.length > 1) ||
      (inOrder(q) && (ids.length > q.answers.length || (grade && ids.length !== q.answers.length))) ||
      !ids.every((id) => (q.items && id === "") || choiceFor(q, id)) ||
      (grade && (!ids.length || typeof grade.correct !== "boolean"))
    )
      throw Error();
  }
  sessions.delete(data.id);
  sessions.set(data.id, data);
  session = data;
  if (data.checkpointed && !data.owner && ownsRound(data)) saveSessions();
  round = items;
  setTitle = data.setTitle;
  pos = data.exam && data.grades.length < round.length ? data.grades.length : state.pos;
  display("quiz");
  if (pos === round.length) finish();
  else question();
}
function visit(state) {
  const saved = state?.view==="quiz" && sessions.get(state.id)?.saved;
  const direct = bank.find(q=>questionPath(q)===location.pathname.replace(/\/$/,""));
  const ids = Array.isArray(saved)?saved.map(x=>x?.id):[];
  if (direct) ids.push(direct.id);
  if (pendingStudy(ids,()=>visit(state))) return;
  playing = false;
  restoring = true;
  try {
    controls(state?.fields);
    sync?.restoreOptions();
    switch (state?.view) {
      case "settings":
        return showSettings();
      case "history":
        return showHistory();
      case "setup":
        return showFilters();
      case "book":
        return browseBook(sets.find(set => set.title === state.title), state.expanded,state.bookFilter);
      case "library":
        if (sets.length) return home();
        break;
      case "quiz":
        return resume(state);
    }
  } catch {
    state = null;
    notice("保存された演習を復元できませんでした。");
  } finally {
    restoring = false;
    if (siteURL && state?.view && $(state.view)?.hidden === false) {
      const path = address(state.view);
      if (location.pathname + location.search !== path) history.replaceState(state, "", path);
    }
  }
  if (siteURL) {
    restoring = true;
    let view;
    try {
      view = openPath(location.pathname.replace(/\/$/, "") || "/");
    } finally {
      restoring = false;
    }
    navigate(view, true);
  } else {
    navigate(sets.length ? "library" : "setup", true);
    home();
  }
}
