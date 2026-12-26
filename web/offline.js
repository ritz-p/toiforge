let navigationTicket=0, searchFile, searchRequest;
const inFlight=new Map();
let dismissLoading;
function advanceNavigation() {
  navigationTicket++;
  dismissLoading?.();
  return navigationTicket;
}
async function publicJSON(name) {
  const r=await fetch(assetRoot+name,{credentials:"omit"});
  if(!r.ok) throw Error("教材を取得できません");
  return r.json();
}
async function hydrate(ids, progress, active=()=>true) {
  const chunks=new Map();
  for(const id of ids) {
    const q=byId.get(id);
    if(q?.chunk) chunks.set(q.chunk,q);
  }
  const pending=[...chunks.values()];
  let done=0;
  async function load(name) {
    const chunk=await publicJSON(name);
    if (!Array.isArray(chunk) || !chunk.length || chunk.some(p=>{
      const q=byId.get(p.id);
      return q?.chunk!==name || q.version!==p.version;
    })) throw Error("異なる版の教材です");
    call("hydrate",{bank:chunk});
    for(const p of chunk) {
      const q=byId.get(p.id);
      delete q.chunk;
      Object.assign(q,p);
    }
  }
  async function next() {
    while(pending.length && active()) {
      // A preview may finish loading this chunk while the round is queued.
      const name=pending.pop().chunk;
      if(!name) { progress?.(++done,chunks.size); continue; }
      if(!inFlight.has(name)) inFlight.set(name,load(name).finally(()=>inFlight.delete(name)));
      await inFlight.get(name);
      progress?.(++done,chunks.size);
    }
  }
  await Promise.all(Array.from({length:Math.min(6,pending.length)},next));
  if(active() && ids.some(id=>byId.get(id)?.chunk)) throw Error("教材が不足しています");
}
function pendingStudy(ids,run) {
  const ticket=advanceNavigation();
  if(!ids.some(id=>byId.get(id)?.chunk)) return false;
  const total=new Set(ids.map(id=>byId.get(id)?.chunk).filter(Boolean)).size;
  const active=()=>ticket===navigationTicket;
  const dialog=el("dialog",undefined,"round-loading");
  const label=el("p"),meter=el("progress");
  const update=(n,max)=>{
    label.textContent="教材を読み込み中　"+n+" / "+max;
    meter.max=max;
    meter.value=n;
  };
  function dismiss() {
    if (dismissLoading===dismiss) dismissLoading=undefined;
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  function cancel() {
    dismiss();
    if (active()) {
      advanceNavigation();
      if (!document.querySelector("main section:not([hidden])")) home();
    }
  }
  if (total>1) {
    dialog.setAttribute("aria-label","演習の準備");
    meter.setAttribute("aria-label","読み込み済みの教材");
    update(0,total);
    dialog.append(label,meter,button("中止",cancel));
    dialog.oncancel=cancel;
    document.body.append(dialog);
    dismissLoading=dismiss;
    dialog.showModal();
  }
  // A book already in flight may also be needed by a preview. Stop
  // scheduling new books, but let shared requests finish.
  hydrate(ids,update,active).then(()=>{dismiss();if(active()) run();}).catch(()=>{
    dismiss();
    if(ticket===navigationTicket) {
      notice("問題を読み込めません。接続を確認し、もう一度お試しください。");
      if (!document.querySelector("main section:not([hidden])")) home();
    }
  });
  return true;
}
function offlineControls() {
  if(!("serviceWorker" in navigator) || !window.isSecureContext) return;
  const panel=el("details"), status=el("p");
  status.setAttribute("role","status");
  const progress=el("progress"), total=el("p"), select=el("details",undefined,"offline-selection");
  progress.hidden=true;
  progress.setAttribute("aria-label","保存したファイル数");
  const all=el("input"),label=el("label"," 全冊を保存");
  all.type="checkbox"; all.checked=true;
  label.prepend(all);
  select.append(el("summary","保存する問題集を選ぶ"),label);
  const entries=sets.map(s=>{
    const input=el("input"),row=el("label"," "+s.title);
    input.type="checkbox";input.value=s.card.dataset.slug;
    row.prepend(input);
    select.append(row);
    input.onchange=()=>{all.checked=entries.every(box=>box.checked);};
    return input;
  });
  all.onchange=()=>{for(const input of entries) input.checked=all.checked;};
  function info(state) {
    if(!state || state.slugs?.length===0) return;
    total.textContent=(state.slugs===null?"全冊":state.slugs.length+"冊")+" ・ 教材容量 "+(state.bytes/1000000).toFixed(2)+" MB ・ 更新 "+new Date(state.at).toLocaleString("ja-JP");
    all.checked=state.slugs===null;
    entries.forEach(input=>{input.checked=all.checked || state.slugs.includes(input.value);});
  }
  function ask(worker,msg) {
    return new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel();
      let timer;
      const close=()=>{clearTimeout(timer);port1.close();};
      const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>{close();reject(Error());},90000);};
      reset();
      port1.onmessage=({data})=>{
        if(data.total) {
          progress.hidden=false; progress.max=data.total; progress.value=data.done;
          status.textContent="保存中　"+data.done+" / "+data.total+" ファイル";
          reset();
        } else {
          close();
          if(data.error) reject(Error()); else resolve(data.info);
        }
      };
      worker.postMessage(msg,[port2]);
    });
  }
  const busy=on=>{for(const input of [enable,remove,all,...entries]) input.disabled=on;};
  const enable=button("教材を端末に保存・更新",async()=>{
    const slugs=all.checked ? null : entries.filter(input=>input.checked).map(input=>input.value);
    if(slugs?.length===0) {status.textContent="保存する問題集を選んでください。";return;}
    busy(true);
    status.textContent="公開教材を保存しています…";
    try {
      const reg=await navigator.serviceWorker.register("/offline.js",{updateViaCache:"none"});
      await reg.update();
      const worker=reg.installing || reg.waiting;
      if(worker) await new Promise((resolve,reject)=>{
        const check=()=>{
          if(worker.state==="activated" || (worker.state==="installed" && reg.active)) resolve();
          if(worker.state==="redundant") reject();
        };
        worker.addEventListener("statechange",check);
        check();
      });
      if(!reg.active) throw Error();
      info(await ask(reg.waiting || reg.active,{op:"save",slugs}));
      status.textContent=reg.waiting ? "更新分を保存しました。このサイトのタブをすべて閉じ、開き直すと切り替わります。" : "保存しました。オフライン時はトップページから学習できます。";
    } catch {status.textContent="保存できませんでした。接続と空き容量をご確認ください。";}
    finally {busy(false);progress.hidden=true;}
  });
  const remove=button("保存した教材を削除",async()=>{
    busy(true);
    try {
      const reg=await navigator.serviceWorker.getRegistration("/");
      if(reg?.active?.scriptURL===location.origin+"/offline.js") await reg.unregister();
      for(const key of await caches.keys()) if(key.startsWith("toiforge-")) await caches.delete(key);
      total.textContent="";
      all.checked=true;all.onchange();
      status.textContent="保存した教材を削除しました。";
    } catch {status.textContent="教材を削除できませんでした。";} finally {busy(false);}
  });
  panel.append(el("summary","オフライン学習"),el("p","共通データと選んだ冊子を保存します。更新時には選択を外した冊子の本文を削除します。共有するファイルは残ります。アカウント操作と同期には通信が必要です。"),total);
  if(entries.length) panel.append(select);
  panel.append(enable,remove,progress,status);
  all.onchange();
  let edited=false;
  panel.addEventListener("change",()=>{edited=true;});
  panel.addEventListener("click",e=>{if(e.target.closest("button")) edited=true;});
  navigator.serviceWorker.getRegistration("/").then(reg=>{
    const worker=reg?.waiting || reg?.active;
    if(worker?.scriptURL===location.origin+"/offline.js") return ask(worker,{op:"info"});
  }).then(state=>{if(!edited)info(state);}).catch(()=>{});
  $(sets.length?"library":"setup").append(panel);
}
