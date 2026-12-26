// Keep bookmark identity at the problem level. Remember the presentation
// separately so the same exercise can be opened from the shelf.
function bookmarks() {
  const rows = sync?.active ? sync.marks() : readStudy("bookmarks");
  const result = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row)) continue;
    const [id, variant] = row;
    const q = byId.get(id);
    if (q) result.set(id, q.variants?.find(v => v.id === variant)?.id || "");
  }
  return result;
}

async function changeBookmark(id,variant) {
  if (sync?.active) return sync.setMark(id,variant);
  const marks = bookmarks();
  if (variant === null) marks.delete(id);
  else marks.set(id,variant);
  return writeStudy("bookmarks",[...marks]);
}
function bookmarkButton(q) {
  const control = button("", async () => {
    control.disabled = true;
    const value = bookmarks().has(q.id) ? null : (q.variant_id || "");
    await changeBookmark(q.id,value);
    control.disabled = false;
    refresh();
  }, "link bookmark");
  control.refreshMark = refresh;
  function refresh() {
    const saved = bookmarks().has(q.id);
    control.textContent = saved ? "★ 保存済み" : "☆ ブックマーク";
    control.setAttribute("aria-pressed", String(saved));
    control.setAttribute("aria-label", saved ? "ブックマークを解除" : "問題をブックマーク");
  }
  refresh();
  return control;
}

function showBookmarks(root) {
  $("bookmarks")?.remove();
  if (temporary) return;
  const panel = el("details", undefined, "study-list");
  panel.id = "bookmarks";
  function refresh() {
    const marks = [...bookmarks()].reverse();
    if (!marks.length) {
      panel.remove();
      return;
    }
    panel.replaceChildren(el("summary", "★ ブックマーク　" + marks.length + "問"));
    const tools = el("div",undefined,"study-tools");
    tools.append(el("small",sync?.active ? "アカウントの同期対象" : "このブラウザに保存","muted"),
      button("まとめて解く", () => openPractice(marks,"ブックマーク"),"primary"));
    panel.append(tools);
    const more = button("さらに表示", append, "link");
    let shown = 0;
    function append() {
      more.remove();
      for (const [id, variant] of marks.slice(shown,shown+12)) {
        const q = byId.get(id);
        const row = el("div",undefined,"study-tools");
        const remove = button("解除", async () => {
          if (await changeBookmark(id,null)) {
            refresh();
            if ($("find-marked").checked) showSearch();
            panel.querySelector("summary")?.focus();
          }
        }, "link");
        remove.setAttribute("aria-label", "#" + q.number + " のブックマークを解除");
        row.append(button("#" + q.number + "　" + q.title,
          () => openPractice([[id,variant]], "ブックマーク"), "link"), remove);
        panel.append(row);
      }
      shown += 12;
      if (shown < marks.length) panel.append(more);
    }
    append();
  }
  panel.refreshMarks = refresh;
  root.prepend(panel);
  refresh();
}

function refreshBookmarks() {
  document.querySelector(".bookmark")?.refreshMark?.();
  const root = sets.length ? $("library") : $("setup");
  if (!root.hidden) {
    if ($("bookmarks")) $("bookmarks").refreshMarks();
    else showBookmarks(root);
    if ($("find-marked").checked) showSearch();
  }
}

// Keep private notes separate from history, exported answers and shared links.
function problemNote(q) {
  const box = el("details",undefined,"problem-note");
  const title = el("summary");
  const input = el("textarea");
  input.rows = 3;
  input.maxLength = 4000;
  input.placeholder = "覚え方や間違えた理由を記録";
  input.setAttribute("aria-label","問題メモ");
  const note = () => {
    const data = readStudy("notes");
    return new Map((Array.isArray(data) ? data : []).filter(row =>
    Array.isArray(row) && row.length === 2 && typeof row[1] === "string"));
  };
  input.value = note().get(q.id) || "";
  const status = el("small",undefined,"muted");
  status.setAttribute("role","status");
  const remove = button("削除",() => {
    if (confirm("この問題のメモを削除しますか？")) {
      input.value = "";
      persist();
    }
  },"link");
  function label() {
    title.textContent = input.value ? "問題メモ（記入あり）" : "問題メモ";
    remove.hidden = !input.value;
  }
  function persist() {
    const rows = note();
    if (input.value) rows.set(q.id,input.value);
    else rows.delete(q.id);
    const ok = writeStudy("notes",rows.size ? [...rows] : null);
    status.textContent = ok ? (input.value ? "保存済み" : "削除しました") : "保存できませんでした";
    label();
  }
  label();
  input.oninput = persist;
  box.append(title,el("small",sync?.active
    ? "このブラウザだけに自動保存。ログアウトすると削除されます。"
    : "このブラウザだけに自動保存。問題の別形式でも読めます。","muted"),input,status,remove);
  return box;
}

// Generate a visual layer, leaving the original whitespace intact for
// selection, copy, and grading. Never include unrevealed choices here.
function markSpaces(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (/[ \t]/.test(t.data) && !t.parentElement.closest(".space-char,svg")) nodes.push(t);
  }
  for (const t of nodes) {
    const parts = t.data.split(/([ \t])/);
    t.replaceWith(...parts.map(s => s === " " || s === "\t"
      ? el("span",s,s === " " ? "space-char" : "space-char tab-char") : s));
  }
}
function hasWhitespace(q) {
  return q.choices.some(c => /  |\t|&#(?:9|x0*9);/i.test(c.text));
}
function spaceTools(q, top, options) {
  const panel = $("quiz");
  panel.classList.remove("show-whitespace");
  if (!hasWhitespace(q)) return;
  if (q.type === "line_select" || onDiagram(q)) markSpaces(options);
  const toggle = button("空白を表示", () => {
    const show = panel.classList.toggle("show-whitespace");
    toggle.setAttribute("aria-pressed", String(show));
    toggle.textContent = show ? "空白記号を隠す" : "空白を表示";
    caption.hidden = !show;
    for (const option of options.querySelectorAll("option[value]:not([value=''])")) {
      const c = choiceFor(q, option.value);
      if (!c) continue;
      const raw = markdown(c.text).textContent.trim();
      option.textContent = show ? raw.replaceAll(" ","·").replaceAll("\t","→") : raw;
    }
  }, "link spaces-toggle");
  const caption = el("small","· は空白1個、→ はタブ","muted");
  caption.hidden = true;
  toggle.setAttribute("aria-pressed", "false");
  top.append(toggle,caption);
}

function mistakeCard(q, attempt, variant) {
  const presented = presentation(q,variant);
  const task = matchingView({...presented,
    explanation:variant?.explanation || presented.explanation,
    flipped:attempt.flipped && presented.type === "matching"});
  const card = el("article",undefined,"mistake-card");
  const header = el("div",undefined,"study-tools");
  header.append(el("b","#" + q.number + "　" + q.title),
    button("解き直す",()=>openResult(q,variant,"間違いノート"),"link"));
  card.append(header,el("small",new Date(attempt.at).toLocaleString("ja-JP") +
    " ・ " + patternName(q,variant), "muted"));
  const prompt = el("details",undefined,"note-prompt");
  prompt.append(el("summary","問題と資料"), markdown(task.question));
  if (task.environment) prompt.append(el("p",task.environment,"muted"));
  if (task.situation) prompt.append(markdown(task.situation));
  if (task.panels) prompt.append(casePanels(task));
  if (task.source) prompt.append(sourceView(task));
  if (task.full_code) prompt.append(el("pre",task.full_code));
  if (task.diagram?.rows) prompt.append(el("pre",task.diagram.rows.join("\n")));
  card.append(prompt);
  const ids = attempt.selected_ids;
  const known = ids?.length && ids.every(id => choiceFor(task,id)) &&
    (!task.items || ids.length === task.items.length);
  if (task.items && known) {
    card.append(pairs(task,ids));
  } else {
    const comparison = el("div",undefined,"mistake-comparison");
    function column(title,values,cls) {
      const col = el("div");
      col.append(el("b",title,cls));
      if (!values) col.append(el("p","選択内容の記録なし","muted"));
      else for (const [i,id] of values.entries()) {
        const choice = choiceFor(task,id);
        const label = task.items?.[i] || task.stages?.[choice.stage-1];
        if (label) col.append(el("small",label));
        else if (inOrder(task)) col.append(el("small", (i+1)+"番目"));
        col.append(choiceBody(task,choice));
        if (choice.explanation && (cls === "wrong" || !known || !ids.includes(id))) {
          col.append(markdown(choice.explanation,"muted"));
        }
      }
      comparison.append(col);
    }
    column("あなたの回答",known ? ids : null,"wrong");
    column(task.alternatives?.length ? "正答例" : "正答",task.answers,"right");
    card.append(comparison);
  }
  card.append(el("h3","解説"), explanation(task.explanation));
  return card;
}

function mistakeNotebook() {
  // Read directly from history. Never store another copy of a private answer
  // or re-grade an old answer against a newer version.
  const mistakes = new Map(), latest = new Map();
  for (const e of events) {
    const q = byId.get(e.id);
    if (!q || q.version !== e.version || !record(q)) continue;
    const variant = q.variants?.find(v=>v.id === e.variant_id);
    if (e.variant_id && !variant) continue;
    const name = JSON.stringify([q.id,e.variant_id || ""]);
    if (!latest.has(name) || latest.get(name).at <= e.at) latest.set(name,e);
    if (e.correct) continue;
    if (!mistakes.has(name) || mistakes.get(name).at <= e.at) mistakes.set(name,e);
  }
  const panel = el("details",undefined,"study-list");
  panel.id = "mistake-notebook";
  panel.append(el("summary","間違いノート　" + mistakes.size + "件"));
  if (!mistakes.size) {
    panel.append(el("p","現在の版で間違えた回答があると、ここに解説が並びます。","muted"));
    return panel;
  }
  const recovered = new Set();
  for (const [name, mistake] of mistakes) {
    if (latest.get(name).correct) recovered.add(mistake);
  }
  const filter = el("select");
  filter.setAttribute("aria-label","克服状況");
  filter.add(new Option("未克服 " + (mistakes.size-recovered.size) + "件","open"));
  filter.add(new Option("克服済み " + recovered.size + "件","done"));
  filter.add(new Option("すべて " + mistakes.size + "件","all"));
  if (recovered.size === mistakes.size) filter.value = "done";
  panel.append(el("p","同じ出題形式で直近の回答が正解なら克服済みです。最後の誤答と解説を表示します。","muted"));
  const list = el("div");
  panel.append(filter,list);
  let rows, shown;
  const more = button("さらに表示",append,"link");
  function reset() {
    list.replaceChildren();
    rows = [...mistakes.values()].filter(e => filter.value === "all" ||
      recovered.has(e) === (filter.value === "done")).sort((a,b)=>b.at-a.at);
    shown = 0;
    if (!rows.length) list.append(el("p","該当する問題はありません。","muted"));
    append();
  }
  filter.onchange = reset;
  function append() {
    more.remove();
    for (const attempt of rows.slice(shown,shown+6)) {
      const slot = el("div","教材を読み込んでいます…");
      list.append(slot);
      async function load() {
        try {
          await hydrate([attempt.id]);
          if (!slot.isConnected) return;
          const q = byId.get(attempt.id);
          const variant = q.variants?.find(v=>v.id===attempt.variant_id);
          const card = mistakeCard(q,attempt,variant);
          card.prepend(el("small", recovered.has(attempt) ? "克服済み" : "未克服", "muted"));
          slot.replaceWith(card);
        } catch {
          slot.replaceChildren(el("span","教材を読み込めません。"),button("再試行",load,"link"));
        }
      }
      load();
    }
    shown += 6;
    if (shown < rows.length) list.append(more);
  }
  panel.ontoggle = () => { if (panel.open && !rows) reset(); };
  return panel;
}
