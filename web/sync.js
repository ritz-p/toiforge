"use strict";

// Optional adapter for the same-origin account API. No access token in JS.
const accountSync = (() => {
  const guest = "toideck:history:v1", marker = "toideck:account";
  const options = ["shuffle", "choiceShuffle", "varyLayout", "varyDecoration", "retrieval"];
  let proof, busy = false;
  let account, registration, paused = false, unavailable = false;
  let generation, resets, preferences, timer, running, status, ready = false;
  const empty = () => ({schema:2, records:Object.create(null), archived:[], events:[]});
  const combine = (a, b) => mergeHistory(a, b, defaults.review);
  const own = () => account && localStorage.getItem(marker) === account;
  const message = text => {
    status = text;
    const node = $("sync-status");
    if (node) node.textContent = text;
  };
  const notesEnabled=()=>!!own() && readStudy("note-sync")===true;
  async function api(path, method = "GET", headers = {}, body) {
    const response = await fetch("/api/" + path, {
      method, body, redirect:"error", cache:"no-store", signal:AbortSignal.timeout(10000),
      headers: {"X-ToiForge":"1", ...(path==="history" && notesEnabled()?{"X-Study-Notes":"1"}:{}), ...(account ? {"X-Account":account} : {}), ...headers},
    });
    if (response.status === 428 && path.startsWith("auth/") && !headers["X-Challenge"]) {
      const {sitekey} = await response.json();
      const token = await humanCheck(sitekey);
      return api(path,method,{...headers,"X-Challenge":token},body);
    }
    if (!response.ok && response.status !== 304) throw Object.assign(Error(), {status:response.status});
    return response;
  }

  async function humanCheck(sitekey) {
    if (!window.turnstile) await new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    const slot = el("div");
    $("account-sync").append(slot);
    try {
      return await new Promise((resolve,reject) => {
        const timeout = setTimeout(reject,120000);
        window.turnstile.render(slot,{sitekey,action:"login",size:"flexible",
          callback:value => { clearTimeout(timeout); resolve(value); },
          "error-callback":() => { clearTimeout(timeout); reject(Error()); }});
      });
    } finally { slot.remove(); }
  }
  function read(raw) {
    if (!raw) return empty();
    const {generation, preferences, dirty, etag, bookmarks, labels, notes, resets} = JSON.parse(raw);
    return {...parseBackup(raw), schema:2, generation, preferences, dirty, etag, bookmarks, labels, notes, resets};
  }
  function cached() {
    if (!own()) throw Error();
    return read(localStorage.getItem(key));
  }
  function marks(field="bookmarks") {
    try {
      if (!own()) return [];
      const rows = JSON.parse(localStorage.getItem(key))?.[field] || [];
      return rows.filter(r => Array.isArray(r) && r[1] !== null);
    } catch { return []; }
  }
  function legacyMarks(owner) {
    let rows;
    try { rows = JSON.parse(localStorage.getItem(localStudyKey(owner,"bookmarks"))); }
    catch { return []; }
    const valid = id => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,511}$/.test(id);
    return Array.isArray(rows) ? rows.filter(r => Array.isArray(r) && valid(r[0]) &&
      (r[1] === "" || valid(r[1]))).map(([id,v],i) => [id,v,i+1]) : [];
  }
  function putRow(disk,field,id,value) {
    const last=disk[field]?.find(r=>r[0]===id);
    const stamp=Math.max(Date.now(),(last?.[2] || 0)+1);
    disk[field]=mergeBookmarks(disk[field],[[id,value,stamp]]);
  }
  async function setMark(id, variant, field="bookmarks") {
    try {
      return await locked(() => {
        if (!writable || !own()) throw Error();
        const disk = cached();
        if (generation !== disk.generation) return location.reload();
        if (field==="notes" && !notesEnabled()) throw Error();
        if (field==="labels" && !disk.bookmarks?.some(([k,v])=>k===id && v!==null)) throw Error();
        putRow(disk,field,id,variant);
        if (field==="bookmarks" && variant===null) putRow(disk,"labels",id,null);
        // Do not overwrite in-memory answers waiting for the same lock.
        localStorage.setItem(key,JSON.stringify({...disk,dirty:true,savedAt:Date.now()}));
        message(paused ? "同期を停止中です。変更はこの端末に保存します。" : "変更を保存しました。同期を待っています。");
        schedule();
        return true;
      });
    } catch {
      notice("変更を保存できませんでした。");
      return false;
    }
  }
  function applyPreferences() {
    if (preferences) options.forEach((id, i) => $(id).checked = preferences.values[i]);
  }
  function install(data, dirty) {
    if (!own()) throw Error();
    if (!notesEnabled()) delete data.notes;
    localStorage.setItem(key, JSON.stringify({...data, dirty, savedAt:Date.now()}));
    preferences = data.preferences;
    generation = data.generation;
    resets = data.resets;
    restore(data);
    if (ready) { applyPreferences(); refreshBookmarks(); }
  }
  async function open() {
    try {
      // Expire account caches on startup even if the network is unavailable.
      for (const name of Object.keys(localStorage)) {
        if (!name.startsWith(guest+":") || name.endsWith(":pause")) continue;
        try {
          const data = JSON.parse(localStorage.getItem(name));
          const stamp = data?.savedAt;
          if (!Number.isFinite(stamp) || stamp > Date.now()) {
            // Existing unsent answers get one bounded migration window.
            localStorage.setItem(name,JSON.stringify({...data,savedAt:Date.now()}));
          } else if (stamp < Date.now()-7*86400000) {
            localStorage.removeItem(name);
            localStorage.removeItem(name+":pause");
            clearStudy(name);
            sessionStorage.removeItem(roundsKey+name.slice(guest.length));
          }
        } catch {}
      }
      const info = await (await api("session")).json();
      if (info.stopped) {
        unavailable = true;
        message("同期は一時停止中です。ゲストとして学習できます。");
        return;
      }
      const previous = localStorage.getItem(marker);
      if (info.account) localStorage.setItem(marker, info.account);
      else if (previous) localStorage.removeItem(marker);
      ({registration, account, proof} = info);
      if (previous && previous !== account) {
        // Keep only unsent answers for the next sign-in by the same user.
        const prior = guest + ":" + previous;
        try {
          if (!JSON.parse(localStorage.getItem(prior))?.dirty) {
            localStorage.removeItem(prior);
          }
          clearStudy(prior);
          sessionStorage.removeItem(roundsKey + ":" + previous);
        } catch {}
      }
      if (!account) return;
      key += ":" + account;
      roundsKey += ":" + account;
      paused = localStorage.getItem(key + ":pause") === "1";
      await locked(() => {
        const disk = cached();
        ({generation, preferences, resets} = disk);
        // Migrate only this account's browser marks, never those of a guest.
        const legacy = legacyMarks(key);
        const old=readStudy("labels");
        const labels=Array.isArray(old)?old.filter(r=>Array.isArray(r) && typeof r[0]==="string" &&
          /^[A-Za-z0-9][A-Za-z0-9_-]{0,511}$/.test(r[0]) && typeof r[1]==="string" && r[1].length<=60):[];
        if (!legacy.length && !labels.length) return;
        disk.labels=mergeBookmarks(disk.labels,labels.map(([id,v],i)=>[id,v,i+1]));
        disk.bookmarks = mergeBookmarks(disk.bookmarks, legacy);
        localStorage.setItem(key,JSON.stringify({...disk,dirty:true,savedAt:Date.now()}));
        localStorage.removeItem(localStudyKey(key,"bookmarks"));
        localStorage.removeItem(localStudyKey(key,"labels"));
      });
      if (paused) message("同期を停止中です。変更はこの端末に保存します。");
    } catch {
      unavailable = true;
      message("同期を利用できません。端末の履歴を使用します。");
    }
  }
  function schedule() {
    if (!paused && !timer) timer = setTimeout(() => {
      timer = undefined;
      flush();
    }, 60000);
  }
  function locked(action, name = key) {
    return navigator.locks ? navigator.locks.request(name, action) : Promise.resolve().then(action);
  }
  function save(extra) {
    if (!writable) throw Error();
    const local = structuredClone({records:historyData, events, archived, preferences});
    const revision = generation, markers = resets;
    return locked(() => {
      if (!own() || !writable) return;
      const disk = cached();
      if (disk.generation !== revision && !(revision === undefined && disk.generation === "0")) {
        // A save may be queued behind another tab's PATCH. Only a full
        // deletion invalidates the entire pending snapshot.
        if (!disk.resets || disk.resets.base !== (markers?.base ?? revision ?? "0")) return location.reload();
        const changed = new Set(Object.keys(disk.resets.ids).filter(id=>
          markers?.ids[id] !== disk.resets.ids[id]));
        dropAnswers(local,changed);
        if (extra) dropAnswers(extra,changed);
      }
      generation = disk.generation;
      let next = combine(disk, local);
      if (extra) next = combine(next, extra);
      install({...next, generation, resets:disk.resets}, true);
      message(paused ? "同期を停止中です。端末に未送信の変更があります。" : "端末に保存しました。同期を待っています。");
      schedule();
    }).catch(() => {
      writable = false;
      notice("端末に保存できませんでした。JSON を保存してください。");
    });
  }
  function condition(response) {
    return response.status === 204 ? {"If-None-Match":"*"} : {"If-Match":response.headers.get("ETag")};
  }
  async function exchange() {
    for (let i = 0; i < 3; i++) {
      const initial = cached(), before = initial.generation;
      const response = await api("history","GET",!initial.dirty && initial.etag ? {"If-None-Match":initial.etag} : {});
      if (response.status === 304) {
        if (cached().generation !== before || cached().dirty) continue;
        message("同期済み");
        return true;
      }
      const remote = response.status === 204 ? {...empty(), generation:"0"} : read(await response.text());
      remote.etag = response.headers.get("ETag");
      const prepared = await locked(() => {
        const local = cached();
        if (paused || !writable) return false;
        if (before !== local.generation) return null;
        // A delete is authoritative, including when a paused device comes back.
        if (remote.resets && remote.resets.base === (local.resets?.base ?? local.generation) &&
            remote.generation !== local.generation) {
          const ids = Object.keys(remote.resets.ids).filter(id=>
            local.resets?.ids[id] !== remote.resets.ids[id]);
          dropAnswers(local,new Set(ids));
          forgetRounds(ids);
        } else if (local.generation !== undefined && local.generation !== remote.generation) {
          clearSessions();
          install(remote, false);
          message("別の端末で削除された履歴を反映しました。");
          if (ready) location.reload();
          return true;
        }
        if (!local.dirty) {
          install(remote, false);
          message("同期済み");
          return true;
        }
        const next = {...combine(local, remote), generation:remote.generation};
        if (!notesEnabled()) delete next.notes;
        install({...next,resets:remote.resets}, true);
        return {next, snapshot:localStorage.getItem(key)};
      });
      if (prepared === null) continue;
      if (typeof prepared === "boolean") return prepared;
      const {next, snapshot} = prepared;
      try {
        const result = await api("history", "PUT", {...condition(response), "Content-Type":"application/json"}, JSON.stringify(next));
        next.etag = result.headers.get("ETag");
      } catch (error) {
        if (error.status === 412) continue;
        throw error;
      }
      if (!own() || !writable) return false;
      if (!await locked(() => {
        if (snapshot !== localStorage.getItem(key)) return false;
        install({...next,resets:remote.resets}, false);
        return true;
      })) continue;
      message("同期済み");
      return true;
    }
    throw Error();
  }
  async function flush() {
    if (!account || paused || !writable) return false;
    if (running) return running;
    clearTimeout(timer);
    timer = undefined;
    message("同期しています…");
    // Serialize fetch/merge/upload across tabs using the same account.
    // Network latency must never keep an answer from reaching local storage.
    const job = locked(() => own() && !paused && exchange(), key + ":network");
    running = job.catch(error => {
      if (error.status === 401) message("ログイン期限が切れました。再読み込みしてログインしてください。");
      else if (error.status === 409) message("保存済みの回答が欠けるため同期を中止しました。端末の履歴を JSON で保存してください。");
      else if (error.status === 413) message("同期容量を超えました。JSON を保存してください。");
      else message("同期できませんでした。端末の変更は次の同期時に再送します。");
      return false;
    }).finally(() => running = undefined);
    return running;
  }
  function requireVerification() {
    proof = null;
    message("本人確認の後に、もう一度操作してください。");
    if (!$("settings").hidden) showSettings();
    else if (!$("history").hidden) showHistory();
  }
  function recoveryDialog(secret) {
    return new Promise(resolve => {
      const dialog = el("dialog", undefined, "recovery");
      const title = el("h3", secret ? "復旧キーを保存してください" : "復旧キーで再登録");
      title.id = "recovery-title";
      dialog.setAttribute("aria-labelledby",title.id);
      dialog.append(title);
      const field = el("input");
      field.autocomplete = "off";
      field.spellcheck = false;
      field.type = "password";
      field.maxLength = 80;
      field.setAttribute("aria-label","復旧キー");
      const note = el("p");
      note.setAttribute("role","status");
      if (secret) {
        dialog.append(el("p","このキーでアカウントを復旧できます。表示は今回だけです。安全な場所に保管し、他の人には渡さないでください。"),
          el("code",secret),button("コピー",async () => {
            try { await navigator.clipboard.writeText(secret); note.textContent = "コピーしました"; }
            catch { note.textContent = "キーを選択してコピーしてください"; }
          }));
      } else {
        dialog.append(el("p","新しいパスキーで本人確認が完了すると、これまでの全パスキーと復旧キーが無効になり、全端末からログアウトします。学習履歴は引き継ぎます。"),field);
      }
      const controls = el("div",undefined,"actions");
      controls.append(button(secret ? "保存しました" : "新しいパスキーを作成",()=> {
        if (!secret && !/^[0-9a-f]{48}$/i.test(field.value.replace(/[ -]/g,""))) {
          note.textContent = "復旧キーを確認してください。";
          return;
        }
        close(secret ? null : field.value);
      },"primary"));
      if (!secret) controls.append(button("キャンセル",()=>close(null)));
      function hide() { close(null); }
      function close(value) {
        window.removeEventListener("pagehide",hide);
        field.value = "";
        dialog.close();
        dialog.remove();
        resolve(value);
      }
      dialog.oncancel = event => { event.preventDefault(); if (!secret) close(null); };
      window.addEventListener("pagehide",hide);
      dialog.append(note,controls);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  const send = async (path,data) => (await api(path,"POST",{"Content-Type":"application/json"},
    JSON.stringify(data))).json();
  async function login(intent,purpose) {
    if (busy) return;
    busy = true;
    try {
      const key = intent === "recover" ? await recoveryDialog() : undefined;
      if (intent === "recover" && !key) return;
      if (account && running) await running;
      let result = await send("auth/start",{intent,purpose,key});
      while (result.options) {
        const {flow,options} = result;
        const create = !!options.rp;
        message(create ? "パスキーを作成後、同じキーで本人確認をしてください。" : "端末で本人確認してください。");
        const publicKey = create ? PublicKeyCredential.parseCreationOptionsFromJSON(options)
          : PublicKeyCredential.parseRequestOptionsFromJSON(options);
        const credential = await navigator.credentials[create ? "create" : "get"]({publicKey});
        result = await send("auth/finish",{flow,credential:credential.toJSON()});
      }
      if (result.recovery) await recoveryDialog(result.recovery);
      if (intent==="verify" && purpose==="reset") {
        proof = purpose;
        return true;
      }
      location.replace("/history?settings");
    } catch (err) {
      if (err.status === 403 && account) return requireVerification();
      message(err.status === 429 ? "しばらく待ってからお試しください。" :
        err.name === "NotAllowedError" ? "本人確認をキャンセルしたか、パスキーが利用できません。" :
        "認証を完了できませんでした。入力と端末の設定を確認して再試行してください。");
    } finally { busy = false; }
  }
  async function rotate() {
    if (busy || !confirm("古い復旧キーを無効にし、新しいキーを発行しますか？")) return;
    busy = true;
    try {
      const data = await send("recovery",{});
      await recoveryDialog(data.recovery);
      location.replace("/history?settings");
    } catch { requireVerification(); }
    finally { busy = false; }
  }
  async function allowLogout() {
    if (!paused) await flush();
    let unsent = true;
    try { unsent = !writable || cached().dirty; } catch {}
    return !unsent || confirm("未送信の変更が失われます。JSON を保存せずにログアウトしますか？");
  }
  async function logout() {
    try {
      if (!await allowLogout()) return;
      await api("logout", "POST");
      clearTimeout(timer);
      clearSessions();
      localStorage.removeItem(key);
      localStorage.removeItem(key + ":pause");
      if (own()) localStorage.removeItem(marker);
      location.replace("/history?settings");
    } catch { message("ログアウトできませんでした。接続を確認してください。"); }
  }
  async function resetAnswers(ids,before) {
    if (paused || !own() || !writable) throw Error();
    if (proof!=="reset" && !await login("verify","reset")) throw Error();
    if (!await flush()) throw Error();
    return locked(()=>locked(async()=>{
      const disk = cached();
      if (paused || disk.dirty || !disk.etag || generation!==disk.generation ||
          JSON.stringify(parseBackup(backup()))!==JSON.stringify(parseBackup(before))) throw Error();
      try {
        const result = await api("history","PATCH",{
          "Content-Type":"application/json","If-Match":disk.etag,
        }, JSON.stringify(ids));
        const data = read(await result.text());
        // Invalidate open rounds before publishing the generation change.
        // Otherwise another tab can reload a stale quiz URL first.
        forgetRounds(ids);
        install({...data,etag:result.headers.get("ETag")},false);
      } catch (error) {
        if (error.status===403) proof=null;
        throw error;
      }
    }),key+":network");
  }
  async function erase() {
    if (!confirm("全端末のアカウント履歴・学習設定・ブックマーク・分類・問題メモと、この端末のアカウント用メモを削除します。ゲスト履歴とパスキーは残ります。続けますか？")) return;
    try {
      if (running) await running;
      const current = await api("history");
      const response = await api("history", "DELETE", condition(current));
      clearTimeout(timer);
      clearSessions();
      install(read(await response.text()), false);
      location.replace("/history?settings");
    } catch (error) {
      if (error.status === 403) return requireVerification();
      message("削除できませんでした。最新の履歴を確認して再試行してください。");
    }
  }
  async function importMarks() {
    if (!confirm("このブラウザのゲストのブックマークをアカウントに追加しますか？ ゲストの保存内容と、アカウントですでに保存した形式は維持します。")) return;
    message("ブックマークを取り込んでいます…");
    try {
      await locked(() => {
        const disk = cached();
        if (!writable || generation !== disk.generation) throw Error();
        const prior = new Map((disk.bookmarks || []).map(row=>[row[0],row]));
        let now = Date.now();
        for (const [id,v] of legacyMarks(guest)) {
          const row = prior.get(id);
          if (row && row[1] !== null) continue;
          now = Math.max(now+1,(row?.[2] || 0)+1);
          prior.set(id,[id,v,now]);
        }
        disk.bookmarks = mergeBookmarks([...prior.values()]);
        localStorage.setItem(key,JSON.stringify({...disk,dirty:true,savedAt:Date.now()}));
        if (paused) message("この端末に取り込みました。同期の再開後に送信します。");
      });
      await refresh();
    } catch { message("ブックマークを取り込めませんでした。"); }
  }
  async function importGuest() {
    if (!confirm("ゲストの回答履歴をこのアカウントに追加しますか？ 元の履歴はこの端末に残ります。")) return;
    try {
      await save(parseBackup(localStorage.getItem(guest)));
      await refresh();
    } catch { message("ゲスト履歴を取り込めませんでした。"); }
  }
  async function refresh() {
    await flush();
    applyPreferences();
    if (!$("settings").hidden) showSettings();
    else if (!$("history").hidden) showHistory();
  }
  async function toggleNotes() {
    const was=notesEnabled();
    if (!confirm(was
      ? "この端末のメモ同期を停止します。同期済みのメモはクラウドに残ります。以後はこの端末のメモを使います。未送信のメモはこの端末に移します。"
      : "このアカウントの問題メモをクラウドに保存し、同期を有効にした端末で共有します。この端末のアカウント用メモも取り込み、同じ問題のクラウドのメモを上書きします。ゲストのメモは送りません。")) return;
    try {
      await locked(()=>locked(()=>{
        const disk=cached();
        if (!writable || generation!==disk.generation || was!==notesEnabled()) throw Error();
        const prior=localStorage.getItem(key);
        if (!was) {
          for (const [id,text] of savedNotes()) putRow(disk,"notes",id,text);
          if (disk.notes) disk.dirty=true;
        } else {
          const rows=marks("notes").map(([id,v])=>[id,v]);
          if (!writeStudy("notes",rows)) throw Error();
          delete disk.notes;
        }
        delete disk.etag;
        localStorage.setItem(key,JSON.stringify({...disk,savedAt:Date.now()}));
        if (!writeStudy("note-sync",!was)) {
          if (prior) localStorage.setItem(key,prior);
          else localStorage.removeItem(key);
          throw Error();
        }
        if (!was) writeStudy("notes",null);
      }),key+":network");
      await refresh();
    } catch {message("問題メモの同期設定を変更できませんでした。");}
  }
  function toggle() {
    paused = !paused;
    localStorage.setItem(key + ":pause", paused ? "1" : "0");
    if (paused) {
      message("同期を停止中です。変更はこの端末に保存します。");
      showSettings();
    } else refresh();
  }
  function protect(purpose, label, action, style) {
    return button((proof === purpose ? "" : "本人確認して") + label, () => {
      if (proof === purpose) return action();
      login("verify", purpose);
    }, style);
  }
  async function revoke(path) {
    if (path === "devices" && !await allowLogout()) return;
    const prompt = path === "account" ? "退会するとクラウドの履歴・アカウント・全パスキーとこの端末の未送信回答を削除します。元に戻せません。退会しますか？"
      : path.startsWith("keys/") ? "このパスキーを削除し、他の端末をログアウトしますか？"
      : "選択した操作を実行しますか？";
    if (!confirm(prompt)) return;
    try {
      const response = await api(path, "DELETE");
      if (path === "devices" || path === "account") {
        if (response.status === 202) alert("退会を受け付けました。クラウド履歴の削除は再試行中です。");
        localStorage.removeItem(key+":pause");
        clearSessions();
        localStorage.removeItem(key);
        localStorage.removeItem(marker);
      }
      location.replace("/history?settings");
    } catch (error) {
      if (error.status === 403) return requireVerification();
      message("操作を完了できませんでした。再読み込みしてください。");
    }
  }
  async function devices(box) {
    try {
      const data = await (await api("devices")).json();
      if (!own()) return;
      const when = at => new Date(at).toLocaleString("ja-JP");
      for (const item of data.devices) {
        const row = el("p", (item.active ? "この端末 ・ " : "") + item.agent + " ・ " + when(item.last_seen));
        if (!item.active) row.append(protect("sessions","このログインを終了",()=>revoke("devices/"+item.handle)));
        box.append(row);
      }
      box.append(el("h4","登録済みパスキー"));
      if (data.keys.length > 1) box.append(el("p","削除時には残すパスキーで本人確認します。他の端末はログアウトします。"));
      for (const item of data.keys) {
        const row = el("p",when(item.created)+" ・ "+item.label);
        if (data.keys.length > 1)
          row.append(protect("remove-"+item.ref,"このパスキーを削除",()=>revoke("keys/"+item.ref)));
        box.append(row);
      }
      const actions = {register:"新規登録",login:"ログイン",verify:"本人確認",add:"パスキー追加",recover:"アカウント復旧"};
      box.append(el("h4","最近の操作"));
      for (const event of data.log) box.append(el("p",when(event.at)+" ・ "+actions[event.kind]));
    } catch { message("端末情報を取得できませんでした。"); }
  }
  function render(panel) {
    const box = el("section", undefined, "weak-topics");
    box.id = "account-sync";
    const actions = el("div", undefined, "actions");
    box.append(el("h3", account ? "パスキーでログイン中" : "端末間の同期"));
    const supported = window.isSecureContext && window.PublicKeyCredential?.parseCreationOptionsFromJSON
      && PublicKeyCredential.parseRequestOptionsFromJSON && PublicKeyCredential.prototype.toJSON;
    if (!account && !unavailable) {
      box.append(el("p","回答・学習設定・ブックマークを同期します。ゲスト履歴は、取り込みを選ぶまで送信されません。"));
      if (!supported) box.append(el("p","このブラウザではパスキーを利用できません。ゲストで学習できます。"));
      else {
        if (registration) actions.append(button("パスキーを作成",()=>login("register"),"primary"));
        else box.append(el("p","現在、新規登録を停止しています。"));
        actions.append(button("パスキーでログイン",()=>login("login")),
          button("復旧キーを使う",()=>login("recover")));
      }
    }
    const note = el("p", status || "");
    note.id = "sync-status";
    note.setAttribute("role", "status");
    const noticeLink = $("account-notice");
    if (noticeLink) {
      const link = noticeLink.cloneNode(true);
      link.removeAttribute("id");
      box.append(link);
    }
    box.append(note, actions);
    if (account) {
      if (!paused) actions.append(button("今すぐ同期", refresh, "primary"));
      actions.append(button(paused ? "同期を再開" : "同期を停止", toggle));
      actions.append(button(notesEnabled()?"メモ同期を停止":"メモ同期を有効にする",toggleNotes,"note-sync"));
      if (legacyMarks(guest).length) actions.append(button("ゲストのブックマークを取り込む",importMarks));
      if (localStorage.getItem(guest)) actions.append(button("ゲスト履歴を取り込む", importGuest));
    }
    if (account) {
      actions.append(button("ログアウト", logout));
      const controls = el("details");
      controls.append(el("summary","端末・ログイン履歴とアカウント管理"));
      const list = el("div");
      controls.addEventListener("toggle", () => {
        if (controls.open && !list.childElementCount) devices(list);
      });
      controls.append(list,protect("sessions","全端末でログアウト",()=>revoke("devices")));
      controls.append(protect("add","パスキーを追加",()=>login("add")),
        protect("rotate","復旧キーを再発行",rotate));
      controls.append(protect("history","クラウド履歴を削除",erase,"wrong"));
      controls.append(protect("account","退会・データ削除",()=>revoke("account"),"wrong"));
      if (proof) controls.open = true;
      box.append(controls);
    }
    const policy = el("details");
    policy.append(el("summary","データの保存と削除について"),
      el("p","認証と不正利用防止のために、ランダムなID、パスキーの公開鍵と識別子、復旧キーのハッシュ、ブラウザ種別、操作日時を保存します。学習履歴・設定・ブックマークと分類は端末とクラウドに保存し、端末間の同期と復習に使います。問題メモは初期状態ではこのブラウザだけに保存し、メモ同期を有効にした場合のみクラウドと共有します。ログアウト時にこの端末のアカウント用のメモを消去します。ゲストのメモは送信しません。ゲストのブックマークは取り込みを選んだ場合だけ同期します。"),
      el("p","パスキーの秘密鍵や生体情報は当サイトに送信されません。復旧キーは照合用のハッシュだけを保管します。パスキーと復旧キーの両方を失うと復旧できません。"),
      el("p","認証情報と履歴の保存には Cloudflare を使用します。大量のログイン操作の際に追加確認が有効な場合、Turnstile が IP アドレスやブラウザ情報を処理します。"),
      el("p","セッションは最長30日、操作履歴は直近20件・最長90日です。アカウントの端末内履歴は保存から7日経過後の起動時に未送信分も削除します。同期停止前に JSON を保存してください。"),
      el("p","長期未利用でもアカウントとクラウド履歴は自動削除しません。退会時にパスキーの登録と履歴を削除します。他端末のコピーや書き出したファイルは個別に削除してください。共有端末ではログアウトし、共有端末モードを使ってください。"));
    box.append(policy);
    panel.prepend(box);
  }
  function bind() {
    ready = true;
    window.addEventListener("storage", e => {
      if (e.key === marker || !e.key) {
        if (account) clearSessions();
        return location.reload();
      }
      if (!account) return;
      if (e.key === localStudyKey(key,"note-sync")) return location.reload();
      if (e.key === key + ":pause") paused = e.newValue === "1";
      if (e.key !== key || !own()) return;
      const latest = cached();
      if (generation !== latest.generation) {
        // The reset marker has already invalidated affected rounds across
        // tabs. Keep unrelated sessions open on the new partial revision.
        const previous = read(e.oldValue);
        if (!latest.resets || generation!==previous.generation ||
            latest.resets.base!==(previous.resets?.base ?? generation)) return location.reload();
        generation = latest.generation;
      }
      resets = latest.resets;
      preferences = latest.preferences;
      if (writable) restore(latest);
      refreshBookmarks();
      applyPreferences();
    });
    if (!account) return;
    applyPreferences();
    const changed = () => {
      preferences = {at:Date.now(), values:options.map(id => $(id).checked)};
      try { save(); } catch { notice("学習設定を保存できませんでした。"); }
    };
    for (const id of options) $(id).addEventListener("change", changed);
    $("filters").addEventListener("reset", () => setTimeout(changed, 0));
    window.addEventListener("online", () => flush());
  }
  return {marks, setMark, notesEnabled, resetAnswers, ownsCache:own, get active() { return !!account; }, open, save, flush, render, bind, restoreOptions:applyPreferences};
})();
