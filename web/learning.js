"use strict";

// Derived views only. No new fields in history exports or cloud storage.
const study = (() => {
  const foundations = JSON.parse(document.body.dataset.prerequisites || "null") || {};
  const labels = {
    single:"単一選択", multiple:"複数選択", ordering:"並べ替え", matching:"マッチング",
    grouping:"グループ分類", fill:"穴埋め", next_step:"次の一手", repair:"間違い修正",
    line_select:"行の直接選択", spot_error:"誤り箇所", hotspot:"図の直接選択",
    staged:"段階式", log_diagnosis:"ログ診断",
  };
  const format = type => labels[type] || casePrompts.get(type)?.split(" ・ ")[0] || type;
  const recent = (rows, size = 5) => rows.slice(0, size);
  const right = rows => rows.filter(a => a.correct).length;
  const rate = rows => rows.length ? right(rows) / rows.length : 0;
  const percent = rows => Math.round(rate(rows) * 100) + "%";
  const score = rows => right(rows) + "/" + rows.length + "（" + percent(rows) + "）";
  const confident = rows => rows.length >= 3 && rate(recent(rows)) >= 0.8;
  const shaky = rows => rows.length >= 2 && rate(recent(rows)) < 0.6 &&
    !(rows[0].correct && rows[1].correct);
  const add = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  const group = (list, getKey) => {
    const result = new Map();
    for (const item of list) add(result, getKey(item), item);
    return result;
  };
  const category = q => subjectKey(q) || q.categories[0];
  const variants = q => [{id:"", type:q.type}, ...(q.variants || []).map(v =>
    ({id:v.id, type:v.task?.type || q.type}))];

  const suffix = "・実践編";
  function partner(q, candidates) {
    const name=q.categories?.[0];
    if (!name || !q.concept_id) return;
    const target=name.endsWith(suffix) ? name.slice(0,-suffix.length) : name+suffix;
    return candidates.find(p=>p.concept_id===q.concept_id && p.categories?.[0]===target);
  }
  function nextExercises(model, now, pairs) {
    const plans=new Map();
    const offer=(q,reason,priority,variant)=>{
      if (q && (!plans.has(q.id)||plans.get(q.id).priority<priority))
        plans.set(q.id,{q,reason,priority,variant});
    };
    if(defaults.concept_review) for(const [id,pair] of pairs){
      for(const key of [id,pair.other]){
        const q=model.questions.get(key)?.find(p=>p.concept_id===key && p.id!==pair.source);
        if(!model.items.get(q?.id)?.rows[0].correct) offer(q,"取り違えた選択肢を別の問題で区別します。",6);
      }
    }
    for(const {q,rows,stable,patterns,gaps} of model.items.values()){
      const last=rows[0], related=model.questions.get(q.concept_id)||[];
      const peer=partner(q,related), seen=model.items.get(peer?.id);
      const outcomes=defaults.concept_review?new Map(topicAnswers(last)):new Map();
      if(outcomes.has(q.concept_id) && peer && (!seen || seen.rows[0].at<last.at)){
        if(q.categories[0].endsWith(suffix)){
          if(!outcomes.get(q.concept_id).correct)offer(peer,"実践で迷ったので、同じ概念の基礎に戻ります。",5);
        }else if(stable)offer(peer,"通常編で定着した知識を実践で使います。",3);
      }
      if(!last.correct && last.type==="matching"){
        for(const [key,item] of outcomes){
          if(item.correct) continue;
          const other=model.questions.get(key)?.find(p=>p.id!==q.id && p.concept_id===key);
          if(other && !(model.items.get(other.id)?.rows[0].at>=last.at))
            offer(other,"間違えた組を別の問題で確かめます。",5);
        }
      }
      if(gaps.length && !last.correct)offer(q,"苦手な形式をもう一度確認します。",4,gaps[0]);
      if(stable && now-last.at>=30*86400000)offer(q,"定着から30日以上たった知識を再確認します。",2);
      if(last.correct && !stable && rows[1]?.correct){
        const unseen=variants(q).find(v=>v.type!==last.type && !patterns.has(v.id));
        if(unseen)offer(q,"別形式でも説明できるか確認します。",1,unseen.id);
      }
    }
    return [...plans.values()].sort((a,b)=>b.priority-a.priority);
  }
  const day=86400000;
  const needsReview=(q,model)=>{
    const item=model.items.get(q.id);
    return item ? !item.stable && (!item.rows[0].correct || !!item.gaps.length) : record(q)?.streak===0;
  };
  function deadline(q,r,model) {
    if(!r?.streak || r.due-r.last<=day) return r?.due;
    const keys=new Set(model.observed.get(q.id));
    if(q.concept_id)keys.add(q.concept_id);
    const forgotten=[...keys].some(id=>{
      const delayed=(model.topics.get(id)?.rows||[]).filter(a=>a.elapsed>=day).slice(0,5);
      return delayed.filter(a=>!a.correct).length>=2 && !delayed.slice(0,2).every(a=>a.correct);
    });
    if(!forgotten)return r.due;
    return r.last+Math.max(day,Math.floor((r.due-r.last)/day/2)*day);
  }

  function interleave(items) {
    // Compare concepts (including matching rows) and distinctive answer strings.
    const keys=new Map(items.map(q=>[q,new Set([q.concept_id,...(q.choices||[]).map(c=>c.concept_id)].filter(Boolean))]));
    const normalize=s=>s.replace(/<\/?[a-zA-Z][^>]*>/g," ").replace(/&(lt|gt|amp|quot|#39|#34);/g,
      (_,name)=>({lt:"<",gt:">",amp:"&",quot:'"',"#39":"'","#34":'"'})[name]).replaceAll("`","").normalize("NFKC").replace(/\s+/g," ").trim();
    const hints=new Map(items.map(q=>[q,(q.choices||[]).filter(c=>q.answers?.includes(c.id))
      .map(c=>normalize(c.text)).filter(s=>s.length>=5)]));
    const prompt=new Map(items.map(q=>[q,normalize([q.question,q.situation,q.source,q.full_code,...(q.items||[]),...(q.panels||[]).map(p=>p.body)].join("\n"))]));
    function cost(p,q){
      if(!p) return 0;
      if([...keys.get(p)].some(k=>keys.get(q).has(k))) return 3;
      if(hints.get(p).some(s=>prompt.get(q).includes(s)) || hints.get(q).some(s=>prompt.get(p).includes(s))) return 2;
      return 0;
    }
    for(let i=1;i<items.length;i++){
      const score=q=>cost(items[i-1],q)*4+cost(items[i-2],q)+
        Number(i>1 && q.type===items[i-1].type && q.type===items[i-2].type);
      let best=i, low=score(items[i]);
      for(let j=i+1;low && j<items.length;j++){
        const value=score(items[j]);
        if(value<low){best=j;low=value;}
      }
      if(best!==i)items.splice(i,0,items.splice(best,1)[0]);
    }
  }

  function covered(q){
    return new Set([q.concept_id,...(q.type==="matching"?q.choices.map(c=>c.concept_id):[])].filter(Boolean));
  }
  function prerequisites(q){
    return new Set([...covered(q)].flatMap(key=>Object.hasOwn(foundations,key)?foundations[key]:[]));
  }
  function route(ids,model) {
    const pool=ids.map(id=>byId.get(id)), path=[], visited=new Set();
    const concepts=new Map();
    for(const q of pool) for(const key of covered(q))add(concepts,key,q);
    function visit(q) {
      if(visited.has(q.id))return;
      visited.add(q.id);
      for(const key of prerequisites(q)) for(const p of concepts.get(key)||[]) visit(p);
      path.push(q);
    }
    const priority=q=>model.items.get(q.id)?.stable?2:needsReview(q,model)?0:1;
    pool.sort((a,b)=>priority(a)-priority(b)||difficultyRank[a.difficulty]-difficultyRank[b.difficulty]||a.number-b.number);
    pool.forEach(visit);
    return path;
  }

  function roadmap(area,selected,model) {
    area.querySelector(".roadmap")?.remove();
    const list=sets.filter(s=>!s.card.hidden);
    if(!list.length)return;
    const box=section(area,"学習ロードマップ","復習が必要な冊子、基礎の多い冊子から順に表示します。通常編と実践編が揃っている場合は通常編を先に案内します。");
    box.classList.add("roadmap");
    $("sets").before(box);
    box.ontoggle=()=>{
      if(!box.open||box.childElementCount>2)return;
      const titles=new Map();
      const plans=list.map(set=>{
        const pool=(set.categories.get(selected)?.ids??set.ids).map(id=>byId.get(id));
        const stable=pool.filter(q=>model.items.get(q.id)?.stable).length;
        const weight=stable===pool.length?4:pool.some(q=>needsReview(q,model))?-1:
          pool.reduce((t,q)=>t+difficultyRank[q.difficulty],0)/pool.length;
        const item={set,stable,total:pool.length,weight};
        titles.set(set.title,item);
        return item;
      });
      const added=new Set();
      function show(item){
        if(!item||added.has(item))return;
        const {set,total,stable}=item;
        if(set.title.endsWith(suffix))show(titles.get(set.title.slice(0,-suffix.length)));
        added.add(item);
        row(box,added.size+"　"+set.title,"定着 "+stable+" / "+total+" 問",button("学習順を見る",()=>browseBook(set)));
      }
      plans.sort((a,b)=>a.weight-b.weight).forEach(show);
    };
  }

  function bookGuide(panel,ids,model) {
    const path=route(ids,model);
    const box=section(panel,"おすすめの学習順と前提知識","冊子内の前提を先に、要復習と初級を優先します。矢印は前提から応用への関係です。");
    box.classList.add("route");
    const order=path.map(q=>q.id);
    box.append(button("この順で解く",()=>start({filter:{ids:order},mode:"standard"},"おすすめ順",order)));
    const list=el("ol");
    for(const q of path){
      const entry=el("li"), graph=el("div",undefined,"route-edge");
      const bases=prerequisites(q);
      for(const key of bases){
        const source=(model.questions.get(key)||[]).find(p=>p.id!==q.id);
        if(source)graph.append(button("前提　"+source.title,()=>study.practice([source],"前提の確認"),"link"),el("span","→"));
      }
      graph.append(button("#"+q.number+" "+q.title,()=>study.practice([q],"おすすめ順"),"link"));
      entry.append(graph);list.append(entry);
    }
    box.append(list);
    const samples=ids.flatMap(id=>model.items.get(id)?.rows||[]);
    if(!samples.length)return;
    const result=rows=>rows.length?score(rows):"記録なし";
    const status=section(panel,"習熟度と正答率","基礎は直近正解、実践は定着条件を満たした問題、総合はさらに24時間以上空けて直近も正解した問題です。直後は前回の回答から10分以内を目安にしています。");
    const data=ids.map(id=>model.items.get(id)).filter(Boolean);
    const stable=data.filter(a=>a.stable);
    status.append(el("p",["基礎 "+data.filter(a=>a.rows[0].correct).length,"実践 "+stable.length,
      "総合 "+stable.filter(a=>a.rows[0].elapsed>=day).length].join(" → ")+"　全"+ids.length+"問"));
    for(const [label,filter] of [["初見",a=>a.first===true],["復習",a=>a.first===false],["直後",a=>a.elapsed!=null&&a.elapsed<=600000],["後日",a=>a.elapsed>=day]])
      status.append(el("p",label+"　"+result(samples.filter(filter))));
    for(const [key,name] of Object.entries(levels)){
      const all=samples.filter(a=>(a.task?.difficulty||a.q.difficulty)===key);
      if(all.length)status.append(el("p","教材 "+name+"　"+score(all)+(all.length>=5 && ((key==="beginner"&&rate(all)<.6)||(key==="advanced"&&rate(all)>=.8))?"　設定と実績に差があります":"")));
    }
  }

  function graduation(panel,model,now) {
    const selected=new Map();
    for(const [id,{rows}] of model.topics){
      if(!rows[0].correct || !rows[1]?.correct || now-rows[0].at<day)continue;
      const miss=rows.findIndex(a=>!a.correct);
      if(miss<2 || !rows.slice(miss+1).some(a=>!a.correct) || rows.slice(0,miss-1).some(a=>a.elapsed>=day))continue;
      // topicAnswers includes concepts covered only by matching rows.
      // Replay a form that actually supplied an observation for this concept.
      const sample=rows.find(a=>!selected.has(a.q.id) && (a.q.concept_id===id ||
        (a.type==="matching" && covered(a.task||a.q).has(id))));
      if(sample)selected.set(sample.q.id,sample.variant||"");
      if(selected.size>=10)break;
    }
    if(!selected.size)return;
    const ids=[...selected.keys()];
    const box=section(panel,"苦手の卒業テスト","2回以上間違えた後で連続正解し、最後の回答から24時間以上空いた概念を最大10問出題します。全問正解で合格です。");
    box.append(button("卒業テストを受ける（"+ids.length+"問）",()=>start({filter:{ids},mode:"standard",shuffle:true,preferred:Object.fromEntries(selected)},"苦手の卒業テスト",null,true)));
  }

  function profile(answers = recentAnswers()) {
    const items = new Map(), topics = new Map(), formats = new Map(), questions = new Map();
    const progress = defaults.concept_review ? conceptProgress(answers) : new Map();
    const byTopic = new Map(), observed=new Map(), transfer=new Map();
    for (const q of bank) {
      if (q.concept_id) add(questions, q.concept_id, q);
      if (q.type === "matching") {
        for (const key of new Set(q.choices.map(c => c.concept_id).filter(Boolean)))
          if (key !== q.concept_id) add(questions, key, q);
      }
    }
    const known = answers.filter(a => a.type);
    for (const a of known) {
      add(formats, a.type, a);
      if (!defaults.concept_review) continue;
      for (const [id, result] of topicAnswers(a)) {
        if (id) {
          add(byTopic, id, result);
          if(!observed.has(a.q.id))observed.set(a.q.id,new Set());
          observed.get(a.q.id).add(id);
        }
      }
    }
    for (const [id, rows] of group(known, a => a.q.id)) {
      const q = rows[0].q, sample = recent(rows);
      const patterns = group(rows, a => a.variant);
      const strong = [...patterns.values()].some(confident);
      const gaps = [...patterns].filter(([, list]) => shaky(list)).map(([key]) => key);
      const confirmed = [...patterns.values()].some(([a])=>{
        const v=q.variants?.find(v=>v.id===a.variant);
        const task=a.task || (v?.choices?.length?v:q);
        const size=a.count || (task.binary?2:task.choices?.length);
        return a.correct && !(size===2 && singleChoice({type:a.type}));
      });
      // A retry immediately after feedback is useful practice, not independent evidence.
      const retry=rows[0].elapsed!=null && rows[0].elapsed<=600000;
      const stable = !retry && confirmed && rows[0].correct && rows[1]?.correct &&
        (!q.variants?.length || [...patterns.values()].filter(list => list[0].correct).length >= 2);
      const difficulty = sample.length < 3 ? null : rate(sample) >= 0.8 ? 0 : rate(sample) >= 0.5 ? 1 : 2;
      items.set(id, {q, rows, patterns, stable, difficulty, gaps, contrast:strong && gaps.length > 0});
    }
    const peerGaps = new Map();
    for (const [id, rows] of byTopic) {
      const types = group(rows, a => a.type);
      const categories = group(rows, a => category(a.q));
      const candidates = questions.get(id) || [];
      const name = rows.find(a => a.term)?.term || candidates[0]?.title || rows[0].q.title;
      const samples = group(rows, a => a.q.id);
      const familiar = [...samples.values()].find(confident);
      const difficult = [...samples.values()].find(shaky);
      if (familiar && difficult)
        peerGaps.set(id, {familiar, difficult});
      const applied=a=>a.q.categories[0].endsWith(suffix) || a.q.variants?.some(v=>v.id===a.variant && v.kind==="application");
      const theory=rows.filter(a=>!applied(a)), field=rows.filter(applied);
      if(confident(theory) && shaky(field))transfer.set(id,{name,theory,field});
      topics.set(id, {id, rows, name, types, categories, candidates});
    }
    const weak = [...progress].filter(([, state]) => state.weak);
    const basics = [];
    for (const [id, state] of weak) {
      const needed = Object.hasOwn(foundations, id) ? foundations[id] : [];
      for (const base of needed) {
        const result = progress.get(base);
        if (result && !result.weak && !result.recentMiss) continue;
        const pool = questions.get(base) || [];
        if (pool.length) basics.push({id:base, pool, cause:state.example, tested:!!result});
      }
    }
    basics.sort((a,b) => Number(b.tested) - Number(a.tested));
    return {observed, transfer, formats, items, topics, progress, questions, weak, basics, peerGaps};
  }

  function rank(q, model) {
    return model.items.get(q.id)?.difficulty ?? difficultyRank[q.difficulty];
  }
  function compare(model) {
    const need = q => {
      if (!record(q)?.streak || model.items.get(q.id)?.contrast ||
          model.peerGaps.get(q.concept_id)?.difficult[0].q.id === q.id) return 2;
      return model.progress.get(q.concept_id)?.weak ? 1 : 0;
    };
    const difficult = q => variants(q).some(v => {
      const rows = recent(model.formats.get(v.type) || [],10);
      return rows.length >= 3 && rate(rows) < 0.6;
    });
    return (a,b) => {
      const x = record(a), y = record(b);
      if (!x || !y) return Number(!!x) - Number(!!y) || Number(difficult(b)) - Number(difficult(a));
      return need(b) - need(a) ||
        Number(difficult(b)) - Number(difficult(a)) || x.last - y.last;
    };
  }

  // Only steer due successes, pattern gaps, or intentional practice rounds.
  function suggestions(ids, model, now, focus) {
    const result = Object.create(null);
    for (const id of ids) {
      const q = byId.get(id);
      if (!q?.variants?.length) continue;
      const r = record(q), data = model.items.get(id);
      const due = r?.streak && deadline(q,r,model) <= now && defaults.rotate_variants;
      if (!focus && !due && !(defaults.rotate_variants && data?.contrast)) continue;
      const topic = model.topics.get(q.concept_id);
      let pool = variants(q);
      if (focus?.type) pool = pool.filter(v => v.type === focus.type);
      if (focus?.concept && q.type === "matching" && q.choices.some(c => c.concept_id === focus.concept))
        pool = pool.filter(v => !v.id);
      if (focus?.variant !== undefined) pool = pool.filter(v => v.id === focus.variant);
      if (focus?.foundation && !r) pool = pool.filter(v => !v.id);
      if (!pool.length) continue;
      const last = data?.rows[0];
      const previous = r?.last_variant ?? last?.variant ?? "";
      const different = pool.filter(v => v.id !== previous);
      if (r && different.length) pool = different;
      const weight = v => {
        const seen = data?.patterns.get(v.id) || [];
        const typeRows = topic?.types.get(v.type) || [];
        if (data?.gaps.includes(v.id)) return 0;
        if (shaky(typeRows)) return 1;
        if (!typeRows.length && v.type !== (last?.type || q.type)) return 2;
        if (!seen.length) return 3;
        return 4;
      };
      pool.sort((a,b) => weight(a) - weight(b) ||
        (data?.patterns.get(a.id)?.[0].at || 0) - (data?.patterns.get(b.id)?.[0].at || 0));
      result[id] = pool[0].id;
    }
    return result;
  }

  function practice(questions, title, focus = {}, limit = 5) {
    const ids = [...new Set(questions.map(q => q.id))].slice(0, limit);
    if (!ids.length) return;
    start({filter:{ids}, shuffle:false, mode:"standard", focus}, title, ids);
  }
  function easiest(pool, model) {
    const tie = compare(model);
    return [...pool].sort((a,b) => rank(a,model) - rank(b,model) || tie(a,b));
  }

  function recommendationList(model, library, selected) {
    const weak = new Set(model.weak.map(([id]) => id));
    const needed = new Set(model.basics.flatMap(b => b.pool.map(q => q.id)));
    const recentSubjects = new Set([...model.items.values()].slice(0,10).map(x => category(x.q)));
    const picks = [];
    for (const set of library) {
      let basics = 0, related = 0, next = 0, different = 0;
      for (const id of set.categories?.get(selected)?.ids ?? set.ids) {
        const q = byId.get(id);
        if (needed.has(id)) basics++;
        if (weak.has(q.concept_id) || model.items.get(id)?.contrast) related++;
        if (record(q)) continue;
        if (recentSubjects.has(category(q))) next++;
        const topic = model.topics.get(q.concept_id);
        if (topic && !topic.categories.has(category(q)) && topic.rows.some(a => a.correct)) different++;
      }
      const reason = basics ? "前提知識を確認できる " + basics + "問" :
        related ? "苦手な内容を練習できる " + related + "問" :
        different ? "別のカテゴリで試せる " + different + "問" :
        next ? "最近学んだ分野に未回答 " + next + "問" : "";
      if (reason) picks.push({set, reason, basics, related, different, next});
    }
    return picks.sort((a,b) => b.basics - a.basics || b.related - a.related ||
      b.different - a.different || b.next - a.next).slice(0,3);
  }

  function section(panel, label, description) {
    const details = el("details", undefined, "weak-topics insights");
    details.append(el("summary", label), el("p", description, "muted"));
    panel.append(details);
    return details;
  }
  function row(box, title, detail, action) {
    const entry = el("div", undefined, "study-row");
    const text = el("div");
    text.append(el("b", title), el("p", detail, "muted"));
    entry.append(text);
    if (action) entry.append(action);
    box.append(entry);
    return entry;
  }

  function recommendations(panel, model, library, selected) {
    const picks = recommendationList(model, library, selected);
    if (!picks.length) return;
    const list = section(panel, "おすすめの問題集", "前提知識・苦手な内容・別分野への応用・最近の学習から選んでいます。");
    list.classList.add("recommended-books");
    for (const {set, reason} of picks)
      row(list, set.title, reason, button("問題集を見る", () => browseBook(set)));
  }

  function mastery(card, ids, model) {
    let block = card.querySelector(".mastery");
    if (!block) {
      block = el("span", undefined, "mastery");
      card.querySelector(".set-progress").parentElement.before(block);
    }
    const stable = ids.filter(id => model.items.get(id)?.stable).length;
    const count = ids.filter(id => model.items.has(id)||record(byId.get(id))).length;
    block.hidden = !count;
    const bar = el("progress");
    bar.max = ids.length;
    bar.value = stable;
    bar.setAttribute("aria-label","習熟の目安を満たした問題の割合");
    const segments=el("span",undefined,"study-segments");
    segments.setAttribute("aria-hidden","true");
    const review=ids.filter(id=>needsReview(byId.get(id),model)).length;
    for(const size of [stable,count-stable-review,ids.length-count,review]){
      const segment=el("span");segment.style.flex=String(size);segments.append(segment);
    }
    segments.lastChild.classList.add("review");
    bar.className="visually-hidden";
    const summary = [["要復習",review],["学習中",count-stable-review],["定着",stable]]
      .filter(([,n])=>n>0).map(([name,n])=>name+" "+n).join(" ・ ");
    block.replaceChildren(el("span",summary),segments,bar);
  }

  function support(panel, model) {
    if(model.transfer.size){
      const list=section(panel,"基礎は正解、実践では要復習","通常の出題は3回以上で直近5回の正答率80%以上、実践編または応用パターンは2回以上で60%未満の概念です。実践で2回続けて正解すると候補を外します。");
      for(const {name,theory,field} of model.transfer.values()){
        const {q,variant}=field.find(a=>!a.correct);
        row(list,name,"基礎 "+score(recent(theory))+" ・ 実践 "+score(recent(field)),
          button("実践を解き直す",()=>practice([q],"実践を確認",{variant})));
      }
    }
    const gaps = [...model.items.values()].filter(item => item.contrast);
    if (gaps.length) {
      const box = section(panel, "解き方を変えて確認（" + gaps.length + "問）",
        "あるパターンで3回以上解いて正答率80%以上、別のパターンで2回以上解いて60%未満です。各直近5回を比較しています。");
      for (const {q, patterns, gaps:[id]} of gaps) {
        const task = variants(q).find(v => v.id === id);
        row(box, "#" + q.number + " " + q.title,
          "苦手なパターン　" + format(task.type) + " " + score(recent(patterns.get(id))),
          button("この型を練習", () => practice([q], "別パターンで確認", {variant:id})));
      }
    }
    if (model.peerGaps.size) {
      const box = section(panel, "類題で差がある概念（" + model.peerGaps.size + "件）",
        "同じ概念で、3回以上解いて正答率80%以上の問題と、2回以上解いて60%未満の類題があります。各直近5回を比較しています。");
      for (const [id, {familiar, difficult}] of model.peerGaps) {
        const other = difficult[0].q;
        row(box, model.topics.get(id).name,
          "#" + familiar[0].q.number + " " + score(recent(familiar)) + " ・ #" + other.number + " " + score(recent(difficult)),
          button("類題を解く", () => practice([other], "類題で確認", {concept:id})));
      }
    }
    if (model.basics.length) {
      const box = section(panel, "前提知識を確認（" + model.basics.length + "件）",
        "繰り返し間違えた内容に必要な基礎から、誤答が残るものと未確認のものを選びました。");
      for (const {pool, cause, tested, id} of model.basics) {
        const questions = easiest(pool, model);
        row(box, questions[0].title, "「" + cause.title + "」の基礎 ・ " + (tested ? "要復習" : "未確認"),
          button("基礎を練習", () => practice(questions, "基礎の確認", {concept:id, foundation:true})));
      }
    }
  }

  function formatReport(panel, model) {
    if (!model.formats.size) return;
    const box = section(panel, "問題形式別の得意・苦手", "現行版の各形式で直近10回を集計。3回未満は判定保留、80%以上は得意、60%未満は要復習です。");
    const sorted = [...model.formats].sort((a,b) => rate(recent(a[1],10)) - rate(recent(b[1],10)));
    for (const [type, all] of sorted) {
      const rows = recent(all,10);
      const level = rows.length < 3 ? "判定保留" : rate(rows) >= 0.8 ? "得意" : rate(rows) < 0.6 ? "要復習" : "練習中";
      row(box, format(type), level + "　" + score(rows), button("この形式を練習", () => {
        const pool = [...new Set(all.map(a => a.q))].sort(compare(model));
        practice(pool, format(type) + "の集中演習", {type});
      }));
    }
  }

  function topicReport(panel, model) {
    if (!model.topics.size) return;
    const box = section(panel, "概念別の推移と応用（" + model.topics.size + "件）",
      "直近5回とその前の最大5回を比較します。形式・カテゴリごとの最新回答で、複数の形式や別カテゴリでも正解できたかを確認します。カテゴリは各問題の先頭の分類です。");
    for (const {id, name, rows, types, categories, candidates} of model.topics.values()) {
      const line = el("details", undefined, "concept-line");
      const current = recent(rows), prev = rows.slice(5,10);
      const result = map => [...map.values()].filter(group => group[0].correct).length;
      const transfer=[...types.values()].filter(list=>list[0].correct && confident(list)).length;
      const badges = [transfer>=2 ? "複数形式で安定" : result(types) >= 2 ? "複数形式で正解" : "正解した形式 " + result(types) + "種",
        result(categories) >= 2 ? "別カテゴリでも正解" : ""].filter(Boolean);
      const header = el("summary");
      header.append(el("b",name),el("span", (prev.length ? percent(prev) + " → " : "") + percent(current)));
      header.append(el("small",badges.join(" ・ "), result(types) >= 2 || result(categories) >= 2 ? "right" : "muted"));
      line.append(header);
      line.ontoggle = () => {
        if (!line.open || line.childElementCount > 1) return;
        const timeline = el("ol",undefined,"study-timeline");
        for (const entry of rows.slice(0,10).reverse()) {
          const date = new Date(entry.at).toLocaleDateString("ja-JP");
          timeline.append(el("li", date + "　#" + entry.q.number + "　" + format(entry.type) +
            "　" + (entry.correct ? "正解" : "誤答"), entry.correct ? "right" : "wrong"));
        }
        line.append(el("p",(prev.length ? "前回 " + score(prev) + " → " : "") + "直近 " + score(current)),timeline);
        for (const [label, map] of [["形式",types],["カテゴリ",categories]]) {
          const detail = [...map].map(([key, list]) =>
            (map === types ? format(key) : key) + " " + score(recent(list))).join("　");
          line.append(el("p",label + "別　" + detail));
        }
        const next=[];
        for(const q of candidates) {
          for(const v of variants(q)) {
            if(q.concept_id!==id) continue;
            const previous=types.get(v.type);
            if(previous?.[0].correct && confident(previous)) continue;
            next.push({q,v,weight:!previous?1:!previous[0].correct?0:2});
          }
        }
        const target=next.sort((a,b)=>a.weight-b.weight)[0];
        if(target) line.append(button(format(target.v.type)+"で確認",()=>{
          const {q,v}=target;
          start({filter:{ids:[q.id]},preferred:{[q.id]:v.id},mode:"standard"},"形式を変えて確認");
        }));
        line.append(el("p","各形式の直近5回以内で3回以上解き、正答率80%以上かつ直近も正解なら安定と判定します。","muted"));
        const other = candidates.filter(q => q.concept_id === id && category(q) !== category(rows[0].q))
          .sort(compare(model));
        if (other.length) line.append(button("別カテゴリで試す", () => practice(other, "別カテゴリで応用", {concept:id})));
        if (candidates.length) line.append(button("この概念を練習", () =>
          practice([...candidates].sort(compare(model)), "概念の集中演習", {concept:id})));
      };
      box.append(line);
    }
  }

  function report(panel, model) {
    if (!model.items.size) return;
    panel.append(el("h3","学習の傾向"),
      el("p","現行版の回答が対象です。2回連続で正解し、別パターンがある問題では2つ以上の型で直近の回答が正解なら、問題集の習熟度に加えます。二択だけの正解や、前の回答から10分以内の再正解は確認中とします。", "muted"));
    graduation(panel,model,Date.now());
    support(panel, model);
    formatReport(panel, model);
    topicReport(panel, model);
    recommendations(panel, model, sets);
  }
  return {format, deadline, needsReview, bookGuide, roadmap, route, graduation, partner, nextExercises, interleave, profile, rank, compare, suggestions, practice, easiest, report, mastery, recommendations, recommendationList};
})();
