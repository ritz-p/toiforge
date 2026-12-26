// Zero is the Wasm API's "all" sentinel. Only presets shrink to fit a pool.
function readCount(container) {
  const size = container.querySelector(".counts input:checked").value;
  const input = container.querySelector(".custom-size");
  input.hidden = input.disabled = size !== "custom";
  const custom = size === "custom";
  const n = custom ? input.valueAsNumber : size === "all" ? 0 : Number(size);
  return { n, custom };
}
function countFor({ n, custom }, available) {
  if (custom && (!Number.isSafeInteger(n) || n < 1 || n > available))
    return null;
  return n >= available ? 0 : n;
}
function categoryOptions(field, group, names) {
  const options = field.querySelector(".category-options");
  for (const name of ["", ...names]) {
    const label = el("label");
    const input = el("input");
    input.type = "radio";
    input.name = group;
    input.value = name;
    input.defaultChecked = !name;
    label.append(input, el("span", name || "すべて"));
    options.append(label);
  }
}
function initCategories() {
  const parents = new Map();
  for (const set of sets) {
    for (const [parent, { children }] of set.categories) {
      if (parents.has(parent)) canMix = true;
      else parents.set(parent, new Set());
      for (const child of children) parents.get(parent).add(child);
    }
  }
  if (!parents.size) return;
  const field = $("category-picks");
  // Keep a separate radio group per parent so that back/forward and reload
  // can restore a child even if another parent has the same child name.
  for (const [parent, children] of parents) {
    if (!children.size) continue;
    const sub = el("fieldset", undefined, "category-field");
    sub.hidden = true;
    sub.append(
      el("legend", "子カテゴリ"),
      el("div", undefined, "category-options"),
    );
    categoryOptions(sub, "library-child-" + JSON.stringify(parent), children);
    sub.oninput = () => {
      updateSets();
      if (siteURL) navigate("library");
    };
    $("child-picks").append(sub);
    childPicks.set(parent, sub);
  }
  if (childPicks.size) field.querySelector("legend").textContent = "親カテゴリ";
  else if (!siteURL && sets.length < 2 && parents.size === 1) return;
  categoryOptions(field, "library-category", parents.keys());
  field.oninput = () => {
    const sub = childPicks.get(field.querySelector(":checked").value);
    if (sub) sub.querySelector("input").checked = true;
    updateSets();
    if (siteURL) navigate("library");
  };
  field.hidden = false;
}
// Cycle across concepts from the same book. A weak item starts its bucket.
function conceptOrder(ids, count) {
  const buckets = new Map();
  for (const id of ids) {
    const q = byId.get(id);
    const key = q.concept_id || id;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(id);
  }
  const weight = id => {
    const rec = record(byId.get(id));
    return !rec ? 1 : rec.streak === 0 ? 2 : 0;
  };
  const groups = [...buckets.values()];
  for (const g of [groups,...groups]) {
    for (let i=g.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [g[i],g[j]]=[g[j],g[i]];
    }
  }
  for (const g of groups) g.sort((a,b) => weight(b)-weight(a));
  groups.sort((a,b) => weight(b[0])-weight(a[0]));
  const order = [];
  let last;
  while (groups.length && order.length < count) {
    // Save the small buckets as separators for the most frequent concept.
    groups.sort((a,b) => b.length - a.length);
    if (groups.length > 1 && groups[0] === last) groups.push(groups.shift());
    last = groups.shift();
    order.push(last.shift());
    if (last.length) groups.push(last);
  }
  return order;
}
function assessment(groups, scope, choice) {
  const panel = $("assessment");
  const ids = [...new Set(groups.flat())];
  panel.hidden = groups.length < 2 || ids.length < 2;
  if (panel.hidden) return;
  const count = countFor(choice, ids.length);
  const n = count === 0 ? ids.length : count;
  const begin = $("assess-start");
  begin.disabled = !n || n < 2;
  begin.textContent = begin.disabled ? "出題数を変更" : n + "問で開始";
  if (!begin.disabled) {
    const arrow = el("span", " →");
    arrow.setAttribute("aria-hidden", "true");
    begin.append(arrow);
  }
  $("assess-summary").textContent = (scope || "すべて") + "・" + groups.length + "冊";
  $("assess-note").textContent = begin.disabled ? "2〜"+ids.length+"問で指定してください。" :
    "複数の問題集からバランスよく出題します。採点結果と解説は最後にまとめて表示します。";
  begin.onclick = () => startFiltered({filter:{ids},groups,n,shuffle:true,mode:"standard"}, "実力テスト", null, true);
}
function testResults(panel) {
  const results = new Map();
  const review = el("details", undefined, "test-review");
  review.open = !session.exam;
  review.append(el("summary","各問の正解と解説を見る"));
  for (const [i,q] of round.entries()) {
    const label = subjectKey(q) || q.categories[0];
    const row = results.get(label) || {hits:0,total:0};
    row.total++;
    const correct = session.grades[i].correct;
    if (correct) row.hits++;
    results.set(label,row);
    review.append(button((correct ? "正解" : "誤答")+"　#"+q.number+" "+q.title, () => {
      pos = i;
      navigate("quiz");
      question();
    }, "link "+(correct?"right":"wrong")));
  }
  const list = el("ul");
  for (const [label,row] of results) list.append(el("li",label+"　"+row.hits+" / "+row.total+"問正解"));
  if (session.exam) panel.append(el("h3","分野別の成績"),list);
  panel.append(review);
}


function bookFilters(){
  const box=el("div",undefined,"book-filters");
  const progress=el("select"),count=el("output");
  progress.id="shelf-progress";
  progress.setAttribute("aria-label","回答状況で絞り込む");
  for(const [key,title] of Object.entries({all:"すべての進捗",empty:"未着手",reading:"学習中",done:"全問回答済み"}))
    progress.add(new Option(title,key));
  count.id="shelf-count";
  progress.onchange=updateSets;
  const reset = button("解除", () => {
    resetSearchFilters();
    $("find").value="";
    progress.value="all";
    const first=$("category-picks").querySelector("input");
    if(first) first.checked=true;
    collapsedBooks.clear();
    showSearch();
    navigate("library",true);
    $("find").focus();
  }, "link");
  reset.id="clear-shelf";
  reset.setAttribute("aria-label","絞り込みを解除");
  const view = button("",()=>{
    const compact = !$("sets").classList.contains("compact");
    applyView(compact);
    writeStudy("compact",compact);
  },"link");
  view.id = "book-view";
  function applyView(compact) {
    $("sets").classList.toggle("compact",compact);
    view.textContent = compact ? "カード表示" : "リスト表示";
  }
  applyView(readStudy("compact") === true);
  box.append(count,view,progress,reset);
  const options = button("",()=>{
    const open = $("library").classList.toggle("options-open");
    options.setAttribute("aria-expanded",String(open));
  },"link");
  options.id = "shelf-options";
  options.setAttribute("aria-expanded","false");
  options.setAttribute("aria-controls","library-count category-picks child-picks");
  const tools = $("library").querySelector(".library-tools");
  tools.id = "library-count";
  tools.before(options);
  // Small shelves already fit without an extra step.
  $("library").classList.toggle("many-books",sets.length > 6);
  $("sets").before(box);
}

function updateSets() {
  const query=normalizeSearch($("find").value);
  const progress=$("shelf-progress")?.value||"all";
  const choice = readCount($("library"));
  const { n, custom } = choice;
  let note = "";
  if (custom)
    note =
      Number.isSafeInteger(n) && n > 0
        ? "指定数に足りない問題集は単独では選べません。"
        : "1以上の整数を入力してください。";
  else if (n === 0) note = "個別の問題集は全問を番号順に出題します。";
  $("set-note").textContent = note;
  $("set-note").hidden = !note;
  const picks = $("category-picks");
  if (!picks.hidden && !picks.querySelector(":checked"))
    picks.querySelector("input").checked = true;
  const selected = picks.querySelector(":checked")?.value || "";
  for (const [parent, sub] of childPicks) sub.hidden = parent !== selected;
  const sub = childPicks.get(selected);
  if (sub && !sub.querySelector(":checked"))
    sub.querySelector("input").checked = true;
  const child = sub?.querySelector(":checked")?.value || "";
  const options = $("shelf-options");
  if (options) {
    const amount = custom ? "指定 "+(Number.isFinite(n) ? n : "…")+"問" : n ? n+"問" : "全問";
    options.textContent = "出題条件　"+amount+" ・ "+(child || selected || "全分野");
  }
  const groups = [];
  const model = study.profile();
  for (const set of sets) {
    const { card } = set;
    const entry = set.categories.get(selected);
    card.hidden =
      selected !== "" && (!entry || (child !== "" && !entry.children.has(child)));
    if(!card.hidden){
      const pool=selected?entry.ids:set.ids;
      const matches = shelfMatches ? bookMatches(set,pool).length > 0 :
        matchesBook(set,query) || (shelfMatches?.query === query && pool.some(id => shelfMatches.ids.has(id)));
      const done=pool.filter(id=>record(byId.get(id))).length;
      const state=!done?"empty":done===pool.length?"done":"reading";
      card.hidden=!matches || (progress!=="all" && progress!==state);
    }
    card.parentElement.hidden = card.hidden;
    if (card.hidden) continue;
    set.browse.onclick = () => browseBook(set);
    const scope = selected ? entry.ids : set.ids;
    const ids = bookMatches(set,scope);
    groups.push(ids);
    const count = countFor(choice, ids.length);
    const done = ids.filter((id) => record(byId.get(id))).length;
    card.querySelector(".set-count").textContent = ids.length + " 問";
    card.querySelector(".set-progress").textContent =
      done ? "回答済み " + done + " / " + ids.length + " 問" : "未着手";
    const progressLabel = card.querySelector(".set-progress");
    progressLabel.dataset.state = !done ? "empty" : done === ids.length ? "done" : "reading";
    study.mastery(card, ids, model);
    card.querySelector(".level-counts")?.remove();
    const counts=el("small",undefined,"level-counts");
    const bar=el("span");
    const labels=[];
    for (const [level,label] of Object.entries(levels)) {
      const n=ids.filter(id=>($("find-level").value || byId.get(id).difficulty)===level).length;
      const segment=el("span",undefined,level);
      segment.style.flex=String(n);
      bar.append(segment);
      labels.push(label+" "+n);
    }
    counts.append(bar,labels.join(" ・ "));
    card.querySelector("strong").after(counts);
    card.disabled = count === null;
    card.querySelector(".set-action b").textContent =
      count === null
        ? "最大" + ids.length + "問"
        : (count || ids.length) + "問を解く";
    card.onclick = () => {
      if (count !== null)
        startFiltered({ filter: { ids: bookPool(ids, count) }, n: count, shuffle: false }, set.title);
    };
  }
  const area = $("library");
  area.querySelector(".recommended-books")?.remove();
  if (model.items.size) study.recommendations(area, model, sets.filter(set => !set.card.hidden), selected);
  const rec = area.querySelector(".recommended-books");
  if (rec) $("explore").append(rec);
  $("clear-shelf").hidden = !query && !shelfMatches?.filtered && !selected && progress==="all" && !collapsedBooks.size;
  showStudyShelf(!query && !shelfMatches?.filtered && !selected && progress==="all");
  showContinuation(choice, !query && !shelfMatches?.filtered && !selected && progress==="all");
  if($("shelf-count")) $("shelf-count").textContent=groups.length?groups.length+"冊":"該当する問題集がありません";
  assessment(groups, child || selected, choice);
  libraryGuide(area,selected,model);
  study.roadmap(area,selected,model);
  const roadmap=area.querySelector(".roadmap");
  if(roadmap) $("explore").append(roadmap);
  $("mix-hint").hidden = !!selected || !canMix;
  $("mix").hidden = !selected || groups.length < 2;
  if ($("mix").hidden) return;
  const pool = groups.flat();
  const ids = [...new Set(pool)];
  const count = countFor(choice, ids.length);
  const title = (child ? selected + " › " + child : selected) + "をミックス";
  $("mix-title").textContent = title;
  let detail = "なるべく均等に出題";
  if (count === null) detail = "1〜" + ids.length + "問で指定してください";
  else if (count === 0) detail = "全問を混ぜて出題";
  else if (ids.length === pool.length) {
    const low = Math.floor(count / groups.length);
    const high = Math.ceil(count / groups.length);
    if (!low) detail = count + "冊から1問ずつ";
    else if (groups.every((g) => g.length >= high))
      detail = "各冊から" + (low === high ? low : low + "〜" + high) + "問";
  }
  $("mix-note").textContent =
    groups.length + "冊・全" + ids.length + "問　" + detail;
  const action = $("mix-start");
  action.disabled = count === null;
  action.textContent =
    count === null
      ? "最大" + ids.length + "問"
      : (count || ids.length) + "問を混ぜて解く";
  action.onclick = () => {
    if (count !== null)
      startFiltered({ filter: { ids }, groups, n: count, shuffle: true }, title);
  };
}

function browseBook(set, expanded, restored) {
  if (!set) throw Error("問題集が見つかりません。");
  const selected = $("category-picks").querySelector(":checked")?.value;
  const scope = set.categories.get(selected)?.ids ?? set.ids;
  // A restored book may be the first view in a new tab. Rebuild from
  // controls and current answers, including when the last match disappeared.
  const searching=hasSearchFilters() || !!normalizeSearch($("find").value);
  if (searching) showSearch();
  const ids = searching ? bookMatches(set,scope) : scope;
  const panel = $("book");
  panel.bookFilter=restored;
  rememberBook(set);
  panel.dataset.title = set.title;
  const done = ids.filter(id => record(byId.get(id))).length;
  display("book", set.title, "全" + ids.length + "問 ・ 回答済み " + done + "問"+(set.card.dataset.target?" ・ 対象　"+set.card.dataset.target:""));
  const back = button("← 問題集に戻る", () => {
    home();
    set.browse.focus();
  }, "link");
  const nav = el("div",undefined,"book-nav");
  nav.append(back);
  panel.replaceChildren(nav);
  if (shelfMatches?.query && searchFile && !searchIndex && !matchesBook(set,shelfMatches.query)) {
    const ticket = navigationTicket;
    const status = el("p","検索索引を読み込み中…");
    panel.append(status);
    searchRequest.then(() => {
      if (ticket !== navigationTicket || !status.isConnected) return;
      if (searchIndex) browseBook(set,expanded,restored);
      else status.replaceChildren(el("span","検索索引を読み込めません。"),
        button("再試行",()=>browseBook(set,expanded,restored),"link"));
    });
    return;
  }
  if (!ids.length) {
    panel.append(el("p","現在の検索条件に該当する問題はありません。"));
    back.focus();
    return;
  }
  if (!temporary) nav.append(pinButton(set));
  const partnerTitle=set.title.endsWith("・実践編")?set.title.slice(0,-4):set.title+"・実践編";
  const paired=sets.find(s=>s.title===partnerTitle);
  if(paired)panel.append(button("対応する問題集　"+paired.title,()=>browseBook(paired),"link partner-book"));
  const amount = countFor(readCount($("library")), ids.length);
  if (amount !== null && (amount || ids.length)>1 &&
      new Set(ids.map(id=>byId.get(id).concept_id || id)).size > 1) {
    const mix = button("関連する概念を混ぜて解く（"+(amount||ids.length)+"問）", () => {
      const order = conceptOrder(pool,Math.min(pool.length,amount || pool.length));
      startFiltered({filter:{ids:order},shuffle:false},set.title,order,false,local);
    }, "interleave");
    panel.append(mix);
  }
  const list = el("div", undefined, "panel panel-rows contents-list");
  const picker = el("select");
  picker.setAttribute("aria-label","学習状況で絞り込む");
  const model = study.profile();
  study.bookGuide(panel,ids,model);
  const filters = [
    ["すべて",()=>true], ["未回答",q=>!record(q)],
    ["要復習",q=>study.needsReview(q,model)], ["習熟済み",q=>model.items.get(q.id)?.stable]
  ];
  for (const [title,test] of filters)
    picker.add(new Option(title+"（"+ids.filter(id=>test(byId.get(id))).length+"問）"));
  const input = el("input");
  input.type = "search";
  input.placeholder = "この問題集を検索";
  input.setAttribute("aria-label","この問題集を検索");
  input.maxLength = 120;
  const local = new Map();
  let pool, revision = 0;
  const mix = panel.querySelector(".interleave");
  const subset = button("",()=>startFiltered({filter:{ids:pool}, shuffle:true},set.title,null,false,local),"subset");
  input.value=restored?.query || "";
  if (filters[restored?.status]) picker.selectedIndex=restored.status;
  input.oninput = picker.onchange = async event => {
    panel.bookFilter={query:input.value,status:picker.selectedIndex};
    if (event) navigate("book",true);
    const ticket = ++revision;
    const query = normalizeSearch(input.value);
    const terms = query.split(" ");
    const type = $("find-type").value;
    if (query && ids.some(id=>byId.get(id).chunk)) {
      subset.disabled = true;
      subset.textContent = "設問を読み込み中…";
      if (mix) mix.disabled = true;
      list.hidden = true;
      try { await hydrate(ids); }
      catch {
        if (ticket===revision) subset.textContent = "読み込めません。検索語を変更して再試行してください";
        return;
      }
      if (ticket!==revision || !list.isConnected) return;
    }
    local.clear();
    list.hidden = false;
    pool = ids.filter((id,i)=>{
      const q = byId.get(id);
      if (query) {
        const global=shelfMatches?.query && !matchesBook(set,shelfMatches.query) ? shelfMatches.patterns.get(id) : null;
        const matches = matchingPatterns(q,type,v=>{
          if (global && !global.some(other=>other?.id===v?.id)) return false;
          const text = searchText(q,presentation(q,v));
          return terms.every(term=>/^#\d+$/.test(term) ? term==="#"+q.number : text.includes(term));
        });
        if (matches.length) local.set(id,matches);
      }
      const hit = (!query || local.has(id)) && !!filters[picker.selectedIndex][1](q);
      const row = list.children[i];
      if (row.open && ticket>1) {
        row.open = false;
        row.replaceChildren(row.firstElementChild);
      }
      row.hidden = !hit;
      return hit;
    });
    subset.disabled = !pool.length;
    if (mix) {
      mix.disabled = false;
      mix.hidden = new Set(pool.map(id=>byId.get(id).concept_id || id)).size < 2;
      mix.textContent = "関連する概念を混ぜて解く（"+Math.min(amount || pool.length,pool.length)+"問）";
    }
    subset.textContent = pool.length ? "表示中の"+pool.length+"問を解く" : "該当する問題なし";
  };
  panel.append(input,picker,subset,list);
  if (set.ids.some(id=>historyData[id])) panel.append(resetButton(set.ids,set.title,()=>browseBook(set),true));
  let focus;
  for (const id of ids) {
    const q = byId.get(id);
    const r = record(q);
    const row = el("details");
    const summary = el("summary");
    summary.append(
      el("span", "#" + q.number, "num"),
      el("b", q.title),
      el("span", levels[$("find-level").value || q.difficulty], "pill"),
      el("span", !r ? "未回答" : study.needsReview(q,model) ? "要復習" : "正解",
        !r ? "muted" : study.needsReview(q,model) ? "wrong" : "right"),
    );
    row.append(summary);
    row.ontoggle = async () => {
      if (!row.open) {
        row.replaceChildren(row.firstElementChild);
        return;
      }
      if (row.childElementCount > 1) return;
      if(q.chunk) {
        try {await hydrate([id]);}
        catch {row.open=false; notice("問題を読み込めません。再度開いてください。");return;}
        if (!row.open || row.childElementCount>1) return;
      }
      const variant = local.has(id) ? local.get(id)[0] : (shelfMatches ?
        (shelfMatches?.patterns.get(id) || matchingPatterns(q,$("find-type").value))[0] : null);
      // Hydration replaces catalog tasks. Match the ID against the full book.
      const view = presentation(q,variant && q.variants.find(v=>v.id===variant.id));
      const prompt = markdown(view.question, "prompt");
      codeTools(prompt, view);
      if (view.source) prompt.append(sourceView(view));
      const solve = button("この問題を解く", () => {
        navigate("book", true, q.id);
        startFiltered({ filter: { ids: [q.id] }, shuffle: false }, set.title,null,false,local);
      }, "primary");
      row.append(prompt, solve);
      if (siteURL) row.append(shareQuestion(q));
    };
    list.append(row);
    if (expanded === id) focus=summary;
  }
  picker.onchange().then(()=>{
    if (!back.isConnected || revision!==1) return;
    if (focus && !focus.parentElement.hidden && !list.hidden) {
      focus.parentElement.open=true;
      focus.focus();
      focus.scrollIntoView({block:"center"});
    } else back.focus();
  });
}
function categoryLabels(names) {
  return call("categoryLabels", { labels: [...new Set(names)] });
}
function initSets() {
  const cards = [...$("sets").querySelectorAll(".set")];
  if (!cards.length) return;
  const paths = [...$("sets").querySelectorAll("[data-parent]")];
  const configured = cards.map((card) => card.dataset.category).filter(Boolean);
  const labels = categoryLabels([
    ...paths.map((p) => p.dataset.parent),
    ...configured,
    ...categories,
  ]);
  // The spelling of a child is local to its parent.
  const childNames = new Map();
  for (const { dataset } of paths) {
    if (!dataset.child) continue;
    const parent = labels[dataset.parent];
    if (!childNames.has(parent)) childNames.set(parent, []);
    childNames.get(parent).push(dataset.child);
  }
  const children = new Map();
  for (const [parent, names] of childNames)
    children.set(parent, categoryLabels(names));
  const colors = new Map();
  for (const card of cards) {
    const { category, article, tag } = card.dataset;
    const ids = call("match", { filter: { category, article, tag } });
    // A partial CLI build may exclude a configured set entirely.
    if (!ids.length) {
      card.parentElement.remove();
      continue;
    }
    const byCategory = new Map();
    const badges = card.querySelectorAll("[data-parent]");
    if (badges.length) {
      // Explicit paths classify the entire set. Each parent gets one entry
      // even if several of its children point at this card.
      for (const badge of badges) {
        const parent = labels[badge.dataset.parent];
        const child = children.get(parent)?.[badge.dataset.child];
        if (!byCategory.has(parent))
          byCategory.set(parent, { ids, children: new Set() });
        if (child) byCategory.get(parent).children.add(child);
        if (!colors.has(parent)) colors.set(parent, colors.size % 4);
        badge.classList.add("c" + colors.get(parent));
        badge.textContent = child ? parent + " › " + child : parent;
      }
    } else {
      // Legacy tag/article sets only include questions from the chosen category.
      const label = card.querySelector(".pill");
      const index = categories.indexOf(label.textContent);
      label.classList.add("c" + (Math.max(0, index) % 4));
      for (const id of ids) {
        const names = category ? [category] : byId.get(id).categories;
        for (const name of new Set(names.map((key) => labels[key]))) {
          if (!byCategory.has(name))
            byCategory.set(name, { ids: [], children: new Set() });
          byCategory.get(name).ids.push(id);
        }
      }
    }
    sets.push({
      card,
      browse: card.nextElementSibling,
      ids,
      title: card.querySelector("strong").textContent,
      categories: byCategory,
    });
  }
  if(sets.length)bookFilters();
  initCategories();
}
const difficultyRank = { beginner: 0, intermediate: 1, advanced: 2 };


const collapsedBooks = new Set();
function recentBooks() {
  if (temporary) return [];
  try {
    const list = JSON.parse(sessionStorage.getItem(key+":books")||"[]");
    return Array.isArray(list) ? list.map(t=>sets.find(s=>s.title===t)).filter(Boolean).slice(0,4) : [];
  } catch { return []; }
}
function rememberBook(set) {
  if (temporary) return;
  try {
    sessionStorage.setItem(key+":books",JSON.stringify([set,...recentBooks().filter(s=>s!==set)].slice(0,4).map(s=>s.title)));
  } catch {}
}
function showContinuation(choice, visible) {
  $("continue-book")?.remove();
  if (!visible || temporary || $("resume-round")) return;
  for (const set of recentBooks()) {
    const remaining=set.ids.filter(id=>!record(byId.get(id)));
    if (!remaining.length || remaining.length===set.ids.length) continue;
    const n=countFor(choice,remaining.length);
    if (n===null) return;
    const row=el("div",undefined,"continue-book");
    row.id="continue-book";
    row.append(el("span","前回の続き　"+set.title),
      button("未回答を"+(n||remaining.length)+"問解く",()=>{
        start({filter:{ids:remaining},n,shuffle:false},set.title);
      },"link"));
    $("search-tools").before(row);
    break;
  }
}
function libraryGuide(area,selected,model) {
  area.querySelector(".guide-content")?.remove();
  const active = sets.filter(s=>!s.card.hidden);
  if (!active.length) return;
  const box = el("section",undefined,"panel guide-content");
  const shelf = el("details");
  shelf.append(el("summary","初級からの学習順・前提知識"));
  const foundations = JSON.parse(document.body.dataset.prerequisites || "null") || {};
  const paths = new Map();
  const topics = q => [q.concept_id, ...(q.type === "matching" ? q.choices.map(c=>c.concept_id) : [])].filter(Boolean);
  for (const q of bank) for (const topic of topics(q)) {
    const first = paths.get(topic);
    if (!first || difficultyRank[first.difficulty]>difficultyRank[q.difficulty]) paths.set(topic,q);
  }
  const recent = recentBooks().filter(s=>active.includes(s));
  if (recent.length) {
    const row = el("div","最近開いた問題集");
    for (const s of recent) row.append(button(s.title,()=>browseBook(s),"link"));
    box.append(row);
  }
  const scope = s => s.categories.get(selected)?.ids ?? s.ids;
  const quick=el("div",undefined,"quick-study");
  const candidates=[...new Set(active.flatMap(scope))].map(id=>byId.get(id));
  quick.append(el("span","すきま時間に"));
  for(const n of [1,3,5]) if(candidates.length>=n) {
    quick.append(button(n+"問",()=>{
      const pool=candidates.slice().sort(study.compare(model));
      const ids=pool.slice(0,n).map(q=>q.id);
      start({filter:{ids},mode:"adaptive",shuffle:false},"短時間学習",ids);
    }));
  }
  box.append(quick);
  const beginner = active.flatMap(scope).filter(id=>byId.get(id).difficulty==="beginner");
  const order = [...new Set(beginner)].filter(id=>!model.items.get(id)?.stable);
  if (order.length) {
    order.sort((a,b)=>Number(!!record(byId.get(a)))-Number(!!record(byId.get(b))));
    const ids=order.slice(0,5);
    shelf.append(button("初級から始める（"+ids.length+"問）",()=>start({filter:{ids},shuffle:false,mode:"standard"},"初級から始める",ids)));
  }
  shelf.ontoggle = () => {
    if (!shelf.open || shelf.querySelector("ol")) return;
    const list=el("ol",undefined,"study-tree");
    const groups=new Map();
    for (const s of active) {
      const line = el("li");
      line.append(button(s.title,()=>browseBook(s),"link"));
      const questions=scope(s).map(id=>byId.get(id));
      const required = questions.flatMap(topics).flatMap(k=>Object.hasOwn(foundations,k)?foundations[k]:[]);
      const prerequisites = [...new Set(required.map(k=>paths.get(k)).filter(Boolean))];
      if (prerequisites.length) {
        const links=el("details");
        links.append(el("summary","先に確認する基礎 "+prerequisites.length+"問"));
        for(const q of prerequisites) links.append(button("#"+q.number+" "+q.title,()=>start({filter:{ids:[q.id]},shuffle:false},"前提知識"),"link"));
        line.append(links);
      }
      const steps=Object.entries(levels).map(([level,label])=>{
        const ids=questions.filter(q=>q.difficulty===level).map(q=>q.id);
        if (!ids.length) return;
        const pending=ids.filter(id=>!model.items.get(id)?.stable);
        const pool = pending.length ? pending : ids;
        return button(label+" "+(ids.length-pending.length)+"/"+ids.length,()=>start({filter:{ids:pool},n:Math.min(5,pool.length),shuffle:true},s.title));
      }).filter(Boolean);
      const branch=el("ol");
      for(const step of steps) {
        const node=el("li");
        node.append(step); branch.append(node);
      }
      line.append(branch);
      const parent=selected || [...s.categories.keys()][0] || "その他";
      if(!groups.has(parent)){
        const section=el("li"),children=el("ol");
        section.append(el("b",parent),children);
        list.append(section);groups.set(parent,children);
      }
      groups.get(parent).append(line);
    }
    shelf.append(list);
  };
  box.append(shelf);
  const parents = new Map();
  for (const s of active) {
    const name=[...s.categories.keys()][0];
    if (!parents.has(name)) parents.set(name,[]);
    parents.get(name).push(s);
  }
  if (!selected && parents.size>1) {
    const ids=[], preferred=Object.create(null);
    for(const group of parents.values()) {
      const pool=group.flatMap(s=>s.ids).filter(id=>!ids.includes(id));
      const applied=pool.filter(id=>byId.get(id).variants?.some(v=>v.kind==="application" || v.task?.panels));
      const picks=applied.length ? applied : pool;
      if (!picks.length) continue;
      const id=picks[Math.floor(Math.random()*picks.length)];
      const v=byId.get(id).variants?.find(v=>v.kind==="application" || v.task?.panels);
      if (v) preferred[id]=v.id;
      ids.push(id);
    }
    if(ids.length>1) box.append(button("カテゴリ横断の模試（"+ids.length+"問）",()=>start({filter:{ids},shuffle:true,mode:"standard",preferred},"カテゴリ横断の模試",null,true)));
    const toolbar=el("details");
    toolbar.append(el("summary","カテゴリ別に本棚を折りたたむ（主カテゴリ）"));
    for(const [name,group] of parents) {
      const toggle=button("",()=>{
        if (!collapsedBooks.delete(name)) collapsedBooks.add(name);
        render();
      });
      const render=()=>{
        const hide=collapsedBooks.has(name);
        toggle.textContent=(hide?"＋ ":"− ")+name+" "+group.length+"冊";
        toggle.setAttribute("aria-expanded",String(!hide));
        for(const s of group) s.card.parentElement.hidden=hide;
        if(hide) $("clear-shelf").hidden=false;
      };
      render();
      toolbar.append(toggle);
    }
    box.append(toolbar);
  }
  $("explore").append(box);
}
