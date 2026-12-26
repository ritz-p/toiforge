function plainText(s) {
  return (s || "").replace(/<[^>]*>/g," ").replace(/&(?:lt|gt|amp|quot|#39|#34);/g,
    t => ({"&lt;":"<","&gt;":">","&amp;":"&","&quot;":'"',"&#39;":"'","&#34;":'"'})[t]);
}
const normalizeSearch = text => text.normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
function presentation(q,v) {
  if (!v) return q;
  if (v.task) return v.task;
  if (v.kind==="distractors") {
    let i=0;
    return {...q,choices:q.choices.map(c=>q.answers.includes(c.id) ? c : v.choices[i++])};
  }
  return {...q,...v,environment:"",full_code:""};
}
function searchText(q,t) {
  return normalizeSearch([
    "#"+q.number,q.title,...q.categories,...(q.tags || []),plainText(t.question),
    plainText(t.situation),t.source,t.full_code,t.environment,...(t.items || []),
    ...(t.stages || []),...(t.diagram?.rows || []),...(t.panels || []).flatMap(p=>[p.title,p.body]),
    ...(t.choices || []).flatMap(c=>[plainText(c.text),c.formal]),
    casePrompts.get(t.type)?.split(" ・ ")[0],
  ].join(" "));
}
// Only the presentation selected by search changes. Grading still uses the Wasm bank.
function patternName(q,v) {
  const labels = {paraphrase:"言い換え", application:"応用", reverse:"逆方向", distractors:"誤答の変更"};
  const kind = v ? labels[v.kind] : "通常";
  const same = v ? q.variants.filter(x=>x.kind===v.kind) : [];
  const number = same.length > 1 ? " " + (same.findIndex(x=>x.id===v.id)+1) : "";
  const type = v?.task?.type || q.type;
  const format = study.format(type);
  return kind + number + (format ? " ・ " + format : "");
}

function openResult(q,v,title = "検索結果") {
  openPractice([[q.id,v?.id || ""]],title);
}
function openPractice(entries,title) {
  if (pendingStudy(entries.map(([id])=>id),()=>openPractice(entries,title))) return;
  const saved = entries.map(([id,variant])=>{
    const q = byId.get(id);
    const v = q.variants?.find(item=>item.id===variant);
    const choices = presentation(q,v).choices;
    return {id,version:q.version,format:v?.kind || "standard",
      variant_id:v?.id || "",layout:"vertical",decoration:"plain",order:choices.map(c=>c.id),
      shuffled:false};
  });
  round = resumeItems(saved);
  pos = 0;
  setTitle = title;
  newSession();
  navigate("quiz");
  display("quiz");
  question();
}
let searchIndex, shelfMatches;
function showShelfAction(results) {
  if (!sets.length) return;
  results.append(button("絞り込んだ問題集を見る", () => {
    results.hidden = true;
    rememberControls();
    $("shelf-progress").focus();
  }, "show-shelf"));
}
function resetSearchFilters() {
  $("find-status").value = "";
  $("find-level").value = "";
  $("find-type").value = "";
  $("find-subject").value = "";
  $("find-marked").checked = false;
}
// Book titles and question text are two independent ways to match a
// search. A title match still respects the filters on individual problems.
function hasSearchFilters() {
  return !!($("find-level").value || $("find-type").value || $("find-status").value || $("find-subject").value || $("find-marked").checked);
}
function matchingPatterns(q, type, match = () => true) {
  return [null,...(q.variants || [])].filter((v,i)=>
    (!type || type === (v?.task?.type || q.type)) && match(v,i));
}
// Keep the matched task when starting a book, mix or assessment.
function startFiltered(params,title,order,exam,local) {
  const type = $("find-type").value;
  if (type || local?.size) {
    const preferred = Object.create(null);
    for (const id of params.filter.ids) {
      const q = byId.get(id);
      const match = local?.get(id) ?? shelfMatches?.patterns.get(id) ?? matchingPatterns(q,type);
      if (!match.length) return notice("検索条件を確認してください。");
      preferred[id] = match[0]?.id || "";
    }
    params = {...params,mode:"standard",preferred};
  }
  start(params,title,order,exam);
}
function searchScope(query) {
  const level = $("find-level").value, type = $("find-type").value;
  const status = $("find-status").value;
  const subject = $("find-subject").value;
  const marked = $("find-marked").checked ? bookmarks() : null;
  const filtered = hasSearchFilters();
  const eligible = new Set();
  for (const q of bank) {
    if (level && level !== q.difficulty) continue;
    if (type && !matchingPatterns(q,type).length) continue;
    if (subject && !q.categories.includes(subject)) continue;
    if (marked && !marked.has(q.id)) continue;
    const r = record(q);
    if (status === "new" && r || status === "wrong" && (!r || r.streak !== 0) ||
        status === "correct" && !r?.streak) continue;
    eligible.add(q.id);
  }
  return {query, type, filtered, eligible, ids:new Set(), patterns:new Map()};
}
function matchesBook(set,query) {
  return !query || query.split(" ").every(term => normalizeSearch(set.title).includes(term));
}
function bookMatches(set,ids) {
  if (!shelfMatches?.filtered) return ids;
  const matches = matchesBook(set,shelfMatches.query) ? shelfMatches.eligible : shelfMatches.ids;
  return ids.filter(id=>matches.has(id));
}
const searchFields = ["find","find-status","find-level","find-type","find-subject","find-marked"];
function searchTags() {
  const tags = $("filter-tags");
  tags.replaceChildren();
  for (const id of searchFields) {
    const field = $(id), check = field.type==="checkbox";
    if (check ? !field.checked : !field.value.trim()) continue;
    const label = check ? "ブックマーク" : field.selectedOptions?.[0]?.text || field.value;
    const chip = button(label+" ×",()=>{
      if (check) field.checked=false;
      else field.value="";
      $("search-filters").onchange();
      $("find").focus();
    },"search-chip");
    chip.setAttribute("aria-label",label+" を解除");
    tags.append(chip);
  }
  const panel = $("saved-searches");
  panel.hidden = temporary;
  if (temporary) return;
  const list = panel.lastElementChild, name = panel.querySelector("input");
  list.replaceChildren();
  const entries = () => {
    const data = readStudy("searches");
    return Array.isArray(data) ? data.filter(row=>Array.isArray(row) && typeof row[0]==="string" && Array.isArray(row[1])) : [];
  };
  panel.querySelector("button").onclick=()=>{
    const label=name.value.trim(), rows=entries();
    if (!label || !tags.childElementCount) return notice("検索条件と条件名を入力してください。");
    if (rows.some(([n])=>n===label) && !confirm("同じ名前の条件を上書きしますか？")) return;
    const values=searchFields.map(id=>id==="find-marked"?$(id).checked:$(id).value);
    if (writeStudy("searches",[[label,values],...rows.filter(([n])=>n!==label)])) {
      name.value="";
      searchTags();
    }
  };
  for (const [label,values] of entries()) {
    const row=el("div",undefined,"study-tools");
    const remove=button("削除",()=>{
      if (writeStudy("searches",entries().filter(([n])=>n!==label))) searchTags();
    },"link");
    remove.setAttribute("aria-label",label+" を削除");
    row.append(button(label,()=>{
      searchFields.forEach((id,i)=>{
        if (id==="find-marked") $(id).checked=values[i]===true;
        else $(id).value=values[i] || "";
      });
      $("search-filters").onchange();
    },"link"),remove);
    list.append(row);
  }
}

// Search index text is untrusted, even when it looks like markup.
function highlightMatch(root,text,terms) {
  root.replaceChildren();
  let i=0;
  const words=terms.filter(Boolean).sort((a,b)=>b.length-a.length);
  while (i<text.length) {
    const next=words.map(w=>[text.indexOf(w,i),w]).filter(([p])=>p>=0).sort(([a],[b])=>a-b)[0];
    if (!next) {root.append(text.slice(i));break;}
    root.append(text.slice(i,next[0]),el("mark",next[1]));
    i=next[0]+next[1].length;
  }
}
function showSearch(limit=5, chosen=new Map()) {
  const query = normalizeSearch($("find").value);
  const results = $("found");
  results.replaceChildren();
  searchTags();
  if (!(sets.length ? $("library") : $("setup")).hidden) $("today").hidden=!!query || hasSearchFilters();
  const scope = searchScope(query);
  const {filtered,eligible} = scope;
  shelfMatches = scope;
  $("search-filters").querySelector("summary").textContent =
    filtered ? "検索結果を絞り込む（条件あり）" : "検索結果を絞り込む";
  $("clear-find").hidden = !query && !filtered;
  if (!query && !filtered) {
    shelfMatches = null;
    if (sets.length) updateSets();
    return;
  }
  if (query && searchFile && !searchIndex) {
    results.textContent="検索索引を読み込み中…";
    if (sets.length) updateSets();
    searchRequest ??= publicJSON(searchFile).then(rows=>{
      if(rows.length!==bank.length) throw Error("index");
      searchIndex=bank.map((q,i)=>[q,rows[i].map((s,n)=>{
        const type=n?q.variants[n-1].task?.type||q.type:q.type;
        return normalizeSearch(["#"+q.number,q.title,...q.categories,...(q.tags||[]),s,casePrompts.get(type)?.split(" ・ ")[0]].join(" "));
      })]);
      showSearch();
    }).catch(()=>{
      searchRequest=null;
      if (normalizeSearch($("find").value)) {
        results.textContent="検索索引を読み込めません。問題集名で絞り込んでいます。";
        if (sets.length) updateSets();
        showShelfAction(results);
      }
    });
    return;
  }
  const terms = query.split(" ");
  const matches = text => terms.every(term=>text.includes(term));
  let books = sets.filter(s=>matches(normalizeSearch(s.title)));
  if (query) searchIndex ??= bank.map(q => [q,[searchText(q,q),...(q.variants||[]).map(v=>
    searchText(q,presentation(q,v)))]]);
  const hits = [];
  // A filter-only search uses the catalog even when the full text index
  // is not available offline. Status is for the current problem version.
  const index = query ? searchIndex : bank.map(q=>[q, Array(1+(q.variants?.length || 0)).fill("")]);
  for (const [q,versions] of index) {
    if (!eligible.has(q.id)) continue;
    if (terms.some(t=>/^#\d+$/.test(t) && t !== "#"+q.number)) continue;
    const patterns = matchingPatterns(q,scope.type,(_,i)=>matches(versions[i]));
    if (patterns.length) scope.patterns.set(q.id,patterns);
    if (patterns.length) hits.push([q,patterns,versions]);
  }
  if (query) {
    const rank = new Map();
    for (const [q] of hits) {
      const title = normalizeSearch(q.title);
      const subject = normalizeSearch(q.categories.join(" "));
      rank.set(q, title === query ? 0 : matches(title) ? 1 : matches(subject) ? 2 :
        matches(title+" "+subject+" "+normalizeSearch((q.tags || []).join(" "))) ? 3 : 4);
    }
    hits.sort(([a],[b])=>rank.get(a)-rank.get(b));
  }
  if (sets.length) {
    scope.ids = new Set(hits.map(([q])=>q.id));
    if (filtered) books = books.filter(book => book.ids.some(id=>eligible.has(id)));
    updateSets();
  }
  results.append(el("p","全教材から　問題集名 "+books.length+"冊 ・ 問題 "+hits.length+"問","muted"));
  if (hits.length) {
    const begin = n=>openPractice(hits.slice(0,n).map(([q,p])=>[q.id,chosen.get(q.id) ?? (p[0]?.id || "")]),"検索結果");
    if (hits.length>10) results.append(button("先頭10問を解く",()=>begin(10),"primary"));
    results.append(button("該当する全"+hits.length+"問を解く",()=>begin(hits.length),"batch-search "+(hits.length>10?"":"primary")));
  }
  for (const set of books.slice(0,limit)) {
    results.append(button("問題集　"+set.title, () => {
      const all = $("category-picks").querySelector("input");
      if (all) all.checked=true;
      updateSets();
      browseBook(set);
    },"link"));
  }
  for (const [q,patterns,versions] of hits.slice(0,limit)) {
    const row = el("div",undefined,"search-hit");
    const select = el("select");
    const label = "#" + q.number + "　" + q.title;
    const open = button(label,()=>openResult(q,patterns[select.selectedIndex]),"link");
    for (const v of patterns) select.append(new Option(patternName(q,v),v?.id || ""));
    if (patterns.length === 1) {
      open.textContent += "　" + patternName(q,patterns[0]);
      row.append(open);
    } else {
      select.setAttribute("aria-label","#" + q.number + " の出題パターン");
      const picker = el("details",undefined,"pattern-picker");
      picker.append(el("summary","形式を選ぶ（"+patterns.length+"件）"),select);
      const begin = button("解く",()=>open.click(),"start-pattern");
      begin.setAttribute("aria-label","#" + q.number + " を選んだ形式で解く");
      picker.append(begin);
      row.append(open,picker);
    }
    if (chosen.has(q.id)) select.value=chosen.get(q.id);
    const snippet=el("small",undefined,"match-preview");
    function preview() {
      if (!query) return;
      const v=patterns[select.selectedIndex];
      const text=versions[v?q.variants.indexOf(v)+1:0];
      const term=terms.find(t=>!normalizeSearch(label).includes(t)) || terms[0];
      const i=text.indexOf(term), left=Math.max(0,i-32), right=i+term.length+48;
      highlightMatch(snippet,(left?"…":"")+text.slice(left,right)+(right<text.length?"…":""),terms);
    }
    select.onchange=()=>{chosen.set(q.id,select.value);preview();};
    preview();
    if (query) row.append(snippet);
    results.append(row);
  }
  if (!hits.length && !books.length) {
    results.append(el("p","該当する教材がありません。短い単語や #問題番号 でも検索できます。"));
    if (filtered) results.append(button("絞り込みを解除",()=>$("reset-search-filters").click(),"link"));
    if (query) results.append(button("検索語を消す",()=>{
      $("find").value = "";
      showSearch();
      rememberControls();
      $("find").focus();
    },"link"));
  } else showShelfAction(results);
  if (hits.length>limit || books.length>limit)
    results.append(button("さらに表示",()=>showSearch(limit+24,chosen)));
}
function initSearch() {
  const input = $("find");
  if (!sets.length) $("setup").prepend($("search-tools"));
  else {
    const tools = $("search-tools"), results = $("found");
    const expand = () => {
      if (!results.hidden) return;
      results.hidden = false;
      rememberControls();
    };
    input.onclick = expand;
    tools.onkeydown = e => {
      if (e.key === "Enter" && e.target === input) expand();
      if (e.key !== "Escape" || results.hidden || !results.childNodes.length) return;
      e.preventDefault();
      input.focus();
      results.hidden = true;
      rememberControls();
    };
  }
  let timer;
  for (const [value,label] of Object.entries(levels)) $("find-level").add(new Option(label,value));
  const types = new Set(bank.flatMap(q=>[q.type,...(q.variants || []).map(v=>v.task?.type || q.type)]));
  for (const type of [...types].sort((a,b)=>study.format(a).localeCompare(study.format(b),"ja")))
    $("find-type").add(new Option(study.format(type),type));
  for (const category of categories) $("find-subject").add(new Option(category,category));
  function filter() {
    clearTimeout(timer);
    $("found").hidden = false;
    showSearch();
    rememberControls();
  }
  $("search-filters").onchange = filter;
  $("reset-search-filters").onclick = () => { resetSearchFilters(); filter(); };
  input.oninput = () => {
    $("found").hidden = false;
    clearTimeout(timer);
    $("today").hidden=true;
    $("found").replaceChildren(el("small","検索中…"));
    timer = setTimeout(()=>{showSearch();rememberControls();},120);
  };
  $("clear-find").onclick = () => {
    resetSearchFilters();
    input.value = "";
    showSearch();
    rememberControls();
    input.focus();
  };
}
