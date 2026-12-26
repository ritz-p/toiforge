// Keep bookmark identity at the problem level. Remember the presentation
// separately so the same exercise can be opened from the shelf.
function bookmarks() {
  const rows = readStudy("bookmarks");
  const result = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row)) continue;
    const [id, variant] = row;
    const q = byId.get(id);
    if (q) result.set(id, q.variants?.find(v => v.id === variant)?.id || "");
  }
  return result;
}

function bookmarkButton(q) {
  const control = button("", () => {
    const marks = bookmarks();
    if (marks.has(q.id)) marks.delete(q.id);
    else marks.set(q.id, q.variant_id || "");
    if (writeStudy("bookmarks", [...marks])) refresh();
  }, "link bookmark");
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
    tools.append(el("small","このブラウザに保存","muted"),
      button("まとめて解く", () => openPractice(marks,"ブックマーク"),"primary"));
    panel.append(tools);
    const more = button("さらに表示", append, "link");
    let shown = 0;
    function append() {
      more.remove();
      for (const [id, variant] of marks.slice(shown,shown+12)) {
        const q = byId.get(id);
        const row = el("div",undefined,"study-tools");
        const remove = button("解除", () => {
          const current = bookmarks();
          current.delete(id);
          if (writeStudy("bookmarks", [...current])) {
            refresh();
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
  root.prepend(panel);
  refresh();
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
  const mistakes = new Map();
  for (const e of events) {
    const q = byId.get(e.id);
    if (e.correct || !q || q.version !== e.version || !record(q)) continue;
    const variant = q.variants?.find(v=>v.id === e.variant_id);
    if (e.variant_id && !variant) continue;
    const name = JSON.stringify([q.id,e.variant_id || ""]);
    if (!mistakes.has(name) || mistakes.get(name).at <= e.at) mistakes.set(name,e);
  }
  const panel = el("details",undefined,"study-list");
  panel.id = "mistake-notebook";
  panel.append(el("summary","間違いノート　" + mistakes.size + "件"));
  if (!mistakes.size) {
    panel.append(el("p","現在の版で間違えた回答があると、ここに解説が並びます。","muted"));
    return panel;
  }
  panel.append(el("p","出題パターンごとに、直近の誤答を新しい順で表示します。","muted"));
  const rows = [...mistakes.values()].sort((a,b)=>b.at-a.at);
  let shown = 0;
  const more = button("さらに表示",append,"link");
  function append() {
    more.remove();
    for (const attempt of rows.slice(shown,shown+6)) {
      const slot = el("div","教材を読み込んでいます…");
      panel.append(slot);
      async function load() {
        try {
          await hydrate([attempt.id]);
          if (!slot.isConnected) return;
          const q = byId.get(attempt.id);
          const variant = q.variants?.find(v=>v.id===attempt.variant_id);
          slot.replaceWith(mistakeCard(q,attempt,variant));
        } catch {
          slot.replaceChildren(el("span","教材を読み込めません。"),button("再試行",load,"link"));
        }
      }
      load();
    }
    shown += 6;
    if (shown < rows.length) panel.append(more);
  }
  panel.ontoggle = () => { if (panel.open && !shown) append(); };
  return panel;
}
