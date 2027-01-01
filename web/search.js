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
function searchText(q,t,raw=false) {
  const text=[
    "#"+q.number,q.title,...q.categories,...(q.tags || []),plainText(t.question),
    plainText(t.situation),t.source,t.full_code,t.environment,...(t.items || []),
    ...(t.stages || []),...(t.diagram?.rows || []),...(t.panels || []).flatMap(p=>[p.title,p.body]),
    ...(t.choices || []).flatMap(c=>[plainText(c.text),c.formal]),
    casePrompts.get(t.type)?.split(" ・ ")[0],
  ].join(" ");
  return raw?text:normalizeSearch(text);
}
// Only the presentation selected by search changes. Grading still uses the Wasm bank.
function patternName(q,v) {
  const labels = {paraphrase:"言い換え",application:"応用",reverse:"逆方向",distractors:"誤答の変更"};
  const names={paired:"二つの設問の判定",find_input:"入力値の逆算",compare_runs:"実行結果の比較",
    target:"目標値から選ぶ",lookup:"条件に合う項目",focus:"分類の確認",compare_inputs:"条件の比較",
    change:"条件変更",visual:"図で確認",review:"復習",position:"位置の特定",gap:"空欄の補完"};
  const type=v?.task?.type || q.type;
  const title=study.format(type);
  if (!v) return "通常 ・ "+title;
  const primary=names[v.id] || (v.task && type!==q.type ? title : labels[v.kind]);
  const same=(q.variants||[]).filter(x=>(names[x.id] || (x.task && x.task.type!==q.type ? study.format(x.task.type) : labels[x.kind]))===primary);
  const i=same.findIndex(x=>x.id===v.id);
  const label=primary+(same.length>1?" "+(i+1):"");
  return label+(primary===title?"":" ・ "+title);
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
  const level=$("find-level").value;
  return [null,...(q.variants || [])].filter((v,i)=>
    (!level || level===(v?.task?.difficulty || q.difficulty)) &&
    (!type || (type==="input_value" ? v?.id==="find_input" : type === (v?.task?.type || q.type))) && match(v,i));
}
// Keep the matched task when starting a book, mix or assessment.
function startFiltered(params,title,order,exam,local) {
  const type = $("find-type").value;
  if (type || $("find-level").value || shelfMatches?.query || local?.size) {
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
    if ((level || type) && !matchingPatterns(q,type).length) continue;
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
  if (!shelfMatches) return ids;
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
  const saved=entries();
  for (const [index,[label,values]] of saved.entries()) {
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
    },"link"));
    const edit=el("details",undefined,"edit-search");
    const rename=el("input");
    rename.value=label;
    rename.maxLength=40;
    rename.setAttribute("aria-label",label+" の新しい名前");
    const change=fn=>{
      const rows=entries(), at=rows.findIndex(([n])=>n===label);
      if (at<0 || !fn(rows,at)) return;
      if (writeStudy("searches",rows)) searchTags();
    };
    const move=delta=>button(delta<0?"上へ":"下へ",()=>change((rows,i)=>{
      if (!rows[i+delta]) return false;
      [rows[i],rows[i+delta]]=[rows[i+delta],rows[i]];
      return true;
    }));
    const up=move(-1),down=move(1);
    up.disabled=index===0;
    down.disabled=index===saved.length-1;
    edit.append(el("summary","編集"),rename,button("名前を変更",()=>change((rows,i)=>{
      const next=rename.value.trim();
      if (!next || rows.some(([n],j)=>j!==i && n===next)) return notice("重複しない条件名を入力してください。");
      rows[i][0]=next;
      return true;
    })),button("現在の条件で更新",()=>change((rows,i)=>{
      if (!tags.childElementCount) return notice("条件を選択してください。");
      if (!confirm(label+" を現在の検索条件で更新しますか？")) return false;
      rows[i][1]=searchFields.map(id=>id==="find-marked"?$(id).checked:$(id).value);
      return true;
    })),up,down,remove);
    row.append(edit);
    list.append(row);
  }
}

// Search index text is untrusted, even when it looks like markup.
function highlightMatch(root,text,terms) {
  // Keep source text intact even for compatibility characters that expand.
  let normalized="";
  for (const ch of text) {
    const part=ch.normalize("NFKC").toLowerCase();
    normalized+=part;
  }
  const map=[0];
  let cursor=0;
  for (const ch of text) {
    const length=ch.normalize("NFKC").toLowerCase().length;
    for (let j=1;j<length;j++) map.push(cursor);
    cursor+=ch.length;map.push(cursor);
  }
  const term=terms.find(t=>normalized.includes(t));
  const center=term?normalized.indexOf(term):0;
  let i=map[Math.max(0,center-32)];
  const end=map[Math.min(normalized.length,center+(term?.length||0)+52)];
  root.replaceChildren();
  if (i) root.append("…");
  const marked=new Set();
  for (const t of terms.filter(Boolean)) {
    for (let j=normalized.indexOf(t);j>=0;j=normalized.indexOf(t,j+t.length)) {
      for (let k=j;k<j+t.length;k++) marked.add(map[k]);
    }
  }
  let node;
  for (const ch of text.slice(i,end)) {
    const hit=marked.has(i);
    if (!node || hit!==(node.nodeName==="MARK")) {
      node=hit?el("mark"):document.createTextNode("");
      root.append(node);
    }
    node.textContent+=ch;
    i+=ch.length;
  }
  if (end<text.length) root.append("…");
}
function randomBatch(hits,balanced) {
  const pool=hits.slice();
  for (let i=pool.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  if (!balanced) return pool.slice(0,10);
  const groups=new Map(),result=[];
  for (const hit of pool) {
    const key=hit[0].categories[0];
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(hit);
  }
  while (result.length<Math.min(10,hits.length)) {
    for (const group of groups.values()) {
      if (group.length) result.push(group.pop());
      if (result.length===10) break;
    }
  }
  return result;
}
let originalIndex;
function showSearch(limit=5, chosen=new Map(), section="all") {
  const query = normalizeSearch($("find").value);
  const results = $("found");
  results.replaceChildren();
  $("see-results")?.remove();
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
      originalIndex=rows;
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
    if (patterns.length) hits.push([q,patterns]);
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
  if (hits.length || books.length) {
    const see=button("結果を見る（"+hits.length+"問・"+books.length+"冊）",()=>{
      $("search-filters").open=false;
      results.hidden=false;
      results.tabIndex=-1;
      results.focus();
      results.scrollIntoView({block:"start"});
      rememberControls();
    },"primary");
    see.id="see-results";
    $("search-filters").append(see);
  }
  if (hits.length && books.length) {
    const tabs=el("div",undefined,"result-switch");
    for (const [key,label] of [["all","すべて"],["questions","問題 "+hits.length],["books","問題集 "+books.length]]) {
      const tab=button(label,()=>{
        showSearch(limit,chosen,key);
        results.querySelector('[aria-pressed="true"]').focus();
      });
      tab.setAttribute("aria-pressed",String(key===section));
      tabs.append(tab);
    }
    results.append(tabs);
  } else section="all";
  if (hits.length && section!=="books") {
    const begin = (n,items=hits)=>openPractice(items.slice(0,n).map(([q,p])=>[q.id,chosen.get(q.id) ?? (p[0]?.id || "")]),"検索結果");
    if (hits.length>10) results.append(button("先頭10問を解く",()=>begin(10),"primary"));
    results.append(button("該当する全"+hits.length+"問を解く",()=>begin(hits.length),"batch-search "+(hits.length>10?"":"primary")));
    if (hits.length>1) {
      const amount=Math.min(10,hits.length);
      const modes=el("div",undefined,"batch-modes");
      modes.append(button("ランダム "+amount+"問",()=>begin(amount,randomBatch(hits,false))),
        button("分野を分散 "+amount+"問",()=>begin(amount,randomBatch(hits,true))));
      results.append(modes);
    }
  }
  if (section!=="questions") for (const set of books.slice(0,limit)) {
    results.append(button("問題集　"+set.title, () => {
      const all = $("category-picks").querySelector("input");
      if (all) all.checked=true;
      updateSets();
      browseBook(set);
    },"link"));
  }
  if (section!=="books") for (const [q,patterns] of hits.slice(0,limit)) {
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
      const i=v?q.variants.findIndex(item=>item.id===v.id)+1:0;
      const detail=originalIndex?.[bank.indexOf(q)]?.[i];
      const metadata=[...new Set([label,...q.categories,...(q.tags||[])])].join(" ");
      const source=detail===undefined ? searchText(q,presentation(q,v),true) : detail;
      const body=source.replace(/\s+/g," ").trim();
      const text=terms.some(t=>normalizeSearch(body).includes(t))?body:metadata;
      highlightMatch(snippet,text,terms);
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
  if ((section!=="books" && hits.length>limit) || (section!=="questions" && books.length>limit))
    results.append(button("さらに表示",()=>showSearch(limit+24,chosen,section)));
}
function initSearch() {
  const input = $("find");
  if (!sets.length) $("setup").prepend($("search-tools"));
  else {
    // Keep the search field stationary when results replace today's practice.
    $("library").querySelector(".library-tools").after($("today"));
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
  if (bank.some(q=>q.variants?.some(v=>v.id==="find_input"))) $("find-type").add(new Option("入力値の逆算","input_value"));
  for (const category of categories) $("find-subject").add(new Option(category,category));
  function filter() {
    clearTimeout(timer);
    $("found").hidden = false;
    showSearch();
    rememberControls();
  }
  $("search-filters").onchange = event=>{
    if (!event || searchFields.includes(event.target.id)) filter();
  };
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
