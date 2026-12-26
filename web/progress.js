// Local UI state is separate from the history export and account sync payload.
const localStudyKey = (owner, part) => "toideck:local:" + owner + ":" + part;

function readStudy(part) {
  if (temporary) return null;
  try {
    return JSON.parse(localStorage.getItem(localStudyKey(key, part)));
  } catch { return null; }
}
function writeStudy(part, data) {
  if (temporary) return false;
  try {
    if (sync?.active && !sync.ownsCache()) return false;
    const name = localStudyKey(key, part);
    if (data == null) localStorage.removeItem(name);
    else localStorage.setItem(name, JSON.stringify(data));
    return true;
  } catch {
    notice("端末の空き容量や保存設定を確認してください。学習の続きやお気に入りを保存できません。");
    return false;
  }
}
function clearStudy(owner) {
  if (temporary) return;
  for (const part of ["round", "round-resets", "pins", "owners", "bookmarks", "labels", "notes", "searches", "note-sync", "compact"]) {
    try { localStorage.removeItem(localStudyKey(owner, part)); } catch {}
  }
}

// Every persisted round has an explicit owner, including the original tab.
// Removing a completed/abandoned entry must never authorize an old copy.
function roundOwners() {
  const rows = readStudy("owners");
  return new Map(Array.isArray(rows) ? rows.filter(row =>
    Array.isArray(row) && row.length === 2 && row.every(s => typeof s === "string")) : []);
}
// A tab may hold an older snapshot, including one that has no lease yet.
function resetState() {
  const state = readStudy("round-resets");
  return Number.isSafeInteger(state?.revision) && state.questions ?
    state : {revision:0,questions:Object.create(null)};
}
function staleRound(data) {
  const state = resetState();
  const revision = data.revision || 0;
  return revision < state.revision && Array.isArray(data.saved) &&
    data.saved.some(q=>state.questions[q?.id]>revision);
}
function ownsRound(data) {
  if (!data || staleRound(data)) return false;
  if (temporary) return true;
  if (!data.owner) {
    if (roundOwners().has(data.id)) return false;
    if (!data.checkpointed) return true;
    // Before all writers had tokens the original tab only set checkpointed.
    // Accept it only while the matching ownerless checkpoint is still current.
    // The next save assigns a token. A transferred or completed copy stays stale.
    const checkpoint = readStudy("round");
    return checkpoint?.id === data.id && !checkpoint.owner &&
      checkpoint.grades?.length === data.grades.length;
  }
  return roundOwners().get(data.id) === data.owner;
}
function takeRound(data) {
  if (staleRound(data)) return false;
  const owners = roundOwners();
  // Drop abandoned leases by age, not by the number of other tabs or rounds.
  const cutoff = Date.now() - 30 * 86400000;
  for (const [id, token] of owners) {
    if (Number(token.split(":")[0]) < cutoff) owners.delete(id);
  }
  const token = Date.now() + ":" + Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  owners.set(data.id, token);
  if (!writeStudy("owners", [...owners])) return false;
  data.owner = token;
  return true;
}

function saveCheckpoint() {
  if (temporary || !session || !writable || !ownsRound(session)) return;
  const saved = readStudy("round");
  const current = saved?.id === session.id;
  if (session.grades.length === session.saved.length) {
    if (current) writeStudy("round", null);
    if (session.owner) {
      const owners = roundOwners();
      if (owners.get(session.id) !== session.owner) return;
      owners.delete(session.id);
      if (!writeStudy("owners", [...owners])) return;
      delete session.owner;
    }
    // A related question can extend the round after its last answer.
    delete session.checkpointed;
    session.completed = true;
    return;
  }
  // Never let an older tab displace a newer exercise on pagehide.
  if (!current && (session.checkpointed || (session.completed && saved))) return;
  if (current || session.saved.length > 1 || session.selected.some(Boolean) || session.revealed) {
    if (!session.owner && !takeRound(session)) return;
    session.checkpointed = true;
    if (!writeStudy("round", session)) {
      delete session.checkpointed;
      if (current) writeStudy("round", null);
    }
  }
}
function showCheckpoint(root) {
  $("resume-round")?.remove();
  const data = readStudy("round");
  if (!data) return;
  const saved = data.saved;
  if (typeof data.id !== "string" || typeof data.setTitle !== "string" ||
      !Array.isArray(saved) || !Array.isArray(data.grades) ||
      staleRound(data) || data.grades.length >= saved.length ||
      saved.some(s => !s || !byId.has(s.id) || byId.get(s.id).version !== s.version)) {
    writeStudy("round", null);
    notice("教材が更新されたか、保存した演習を読み込めません。回答履歴は残っています。");
    return;
  }
  const box = el("div", undefined, "continue-book");
  box.id = "resume-round";
  const done = data.grades.length;
  function open() {
    if (pendingStudy(saved.map(s => s.id), open)) return;
    if (JSON.stringify(readStudy("round")) !== JSON.stringify(data)) {
      showCheckpoint(root);
      notice("別のタブで演習が更新されました。");
      return;
    }
    // The home tab may have loaded before the previous tab's last grade.
    // Sync handles account changes separately. Never overwrite unreadable history.
    if (!sync?.active) {
      try {
        const raw = localStorage.getItem(key);
        restore(raw === null ? {records:Object.create(null), events:[], archived:[]} : parseBackup(raw));
      } catch {
        notice("最新の履歴を読み込めないため、演習を再開できません。");
        return;
      }
    }
    try {
      if (!takeRound(data)) return;
      sessions.set(data.id, data);
      resume({id:data.id, pos:done});
      if (sessions.size > 8) sessions.delete(sessions.keys().next().value);
      saveSessions();
      navigate("quiz");
    } catch {
      sessions.delete(data.id);
      writeStudy("round", null);
      box.remove();
      notice("保存された演習を復元できませんでした。");
    }
  }
  box.append(el("span", (data.setTitle || "前回の演習") + "　" + done + " / " + saved.length + "問"),
    button((done + 1) + "問目から再開", open, "link"),
    button("取り消す", () => {
      if (confirm("端末の再開情報を消しますか？ 採点済みの回答は残ります。")) {
        if (JSON.stringify(readStudy("round")) === JSON.stringify(data)) writeStudy("round", null);
        showCheckpoint(root);
      }
    }, "link"));
  root.prepend(box);
}

function bookKey(set) {
  return set.card.dataset.slug || "title:" + set.title;
}
function pinnedBooks() {
  const pins = readStudy("pins");
  return new Set(Array.isArray(pins) ? pins.filter(p => typeof p === "string") : []);
}
function pinButton(set) {
  const id = bookKey(set);
  function refresh() {
    const pinned = pinnedBooks().has(id);
    control.textContent = pinned ? "★ お気に入りから外す" : "☆ お気に入りに追加";
    control.setAttribute("aria-pressed", String(pinned));
  }
  const control = button("", () => {
    const pins = pinnedBooks();
    if (pins.has(id)) pins.delete(id);
    else pins.add(id);
    writeStudy("pins", [...pins]);
    refresh();
  }, "link pin-book");
  refresh();
  return control;
}
function showStudyShelf(visible) {
  const prior = $("study-shelf");
  const expanded = prior?.querySelector(".courses")?.open;
  const opened = new Set(Array.from(prior?.querySelectorAll("[data-course][open]") || [], d=>d.dataset.course));
  prior?.remove();
  if (!visible) return;
  const shelf = el("div");
  shelf.id = "study-shelf";
  const pins = pinnedBooks();
  const favorites = sets.filter(set => pins.has(bookKey(set)));
  if (favorites.length) {
    const row = el("div", "★ お気に入り", "continue-book favorites");
    for (const set of favorites) row.append(button(set.title, () => browseBook(set), "link"));
    shelf.append(row);
  }
  const courses = el("details", undefined, "courses");
  courses.open = !!expanded;
  courses.append(el("summary", "目的別コース"));
  const index = new Map(sets.map(s => [s.card.dataset.slug, s]));
  for (const course of JSON.parse(document.body.dataset.courses || "null") || []) {
    const steps = course.sets.map(slug => index.get(slug)).filter(Boolean);
    if (!steps.length) continue;
    const ids = new Set(steps.flatMap(s => s.ids));
    const done = [...ids].filter(id => record(byId.get(id))).length;
    const section = el("details");
    section.dataset.course = course.title;
    section.open = opened.has(course.title);
    section.append(el("summary", course.title + "　回答済み " + done + " / " + ids.size + "問"));
    const list = el("ol");
    let next = true;
    for (const set of steps) {
      const count = set.ids.filter(id => record(byId.get(id))).length;
      const current = next && count < set.ids.length;
      if (current) next = false;
      const row = el("li");
      row.append(button((current ? "次へ　" : "") + set.title, () => browseBook(set), "link"),
        el("span", "　" + count + " / " + set.ids.length, "muted"));
      list.append(row);
    }
    section.append(list);
    courses.append(section);
  }
  if (courses.children.length > 1) shelf.append(courses);
  if (shelf.childElementCount) $("library").querySelector(".library-tools").after(shelf);
}
