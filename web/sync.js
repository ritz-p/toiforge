"use strict";

// Optional adapter for the same-origin account API. No access token in JS.
const accountSync = (() => {
  const guest = "toideck:history:v1", marker = "toideck:account";
  const options = ["shuffle", "choiceShuffle", "varyLayout", "varyDecoration", "retrieval"];
  const names = {google:"Google", github:"GitHub"};
  const result = new URLSearchParams(location.search).get("account");
  let proof;
  let account, providers = [], linked = [], paused = false, unavailable = false;
  let generation, preferences, timer, running, status, ready = false;
  const empty = () => ({schema:2, records:Object.create(null), archived:[], events:[]});
  const combine = (a, b) => mergeHistory(a, b, defaults.review);
  const own = () => account && localStorage.getItem(marker) === account;
  const message = text => {
    status = text;
    const node = $("sync-status");
    if (node) node.textContent = text;
  };
  async function api(path, method = "GET", headers = {}, body) {
    const response = await fetch("/api/" + path, {
      method, body, redirect:"error", cache:"no-store", signal:AbortSignal.timeout(10000),
      headers: {"X-ToiForge":"1", ...(account ? {"X-Account":account} : {}), ...headers},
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
    const {generation, preferences, dirty, etag} = JSON.parse(raw);
    return {...parseBackup(raw), schema:2, generation, preferences, dirty, etag};
  }
  function cached() {
    if (!own()) throw Error();
    return read(localStorage.getItem(key));
  }
  function applyPreferences() {
    if (preferences) options.forEach((id, i) => $(id).checked = preferences.values[i]);
  }
  function install(data, dirty) {
    if (!own()) throw Error();
    localStorage.setItem(key, JSON.stringify({...data, dirty, savedAt:Date.now()}));
    preferences = data.preferences;
    generation = data.generation;
    restore(data);
    if (ready) applyPreferences();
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
      ({providers, linked, account, proof} = info);
      if (previous && previous !== account) {
        // Keep only unsent answers for the next sign-in by the same user.
        const prior = guest + ":" + previous;
        try {
          if (!JSON.parse(localStorage.getItem(prior))?.dirty) {
            localStorage.removeItem(prior);
          }
          sessionStorage.removeItem(roundsKey + ":" + previous);
        } catch {}
      }
      if (!account) return;
      key += ":" + account;
      roundsKey += ":" + account;
      paused = localStorage.getItem(key + ":pause") === "1";
      ({generation, preferences} = cached());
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
    const revision = generation;
    return locked(() => {
      if (!own() || !writable) return;
      const disk = cached();
      if (disk.generation !== revision && !(revision === undefined && disk.generation === "0")) return location.reload();
      generation = disk.generation;
      let next = combine(disk, local);
      if (extra) next = combine(next, extra);
      install({...next, generation}, true);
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
        if (local.generation !== undefined && local.generation !== remote.generation) {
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
        install(next, true);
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
        install(next, false);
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
    if (!$("history").hidden) showHistory();
  }
  async function login(provider, verify = null) {
    if (account && !verify && !confirm(names[provider] + " でもこの履歴にログインできるようにしますか？")) return;
    try {
      const headers = verify ? {"X-Verify":"1","X-Purpose":verify} : account ? {"X-Link":"1"} : {};
      const response = await api("auth/" + provider, "POST", headers);
      const {url} = await response.json();
      location.assign(url);
    } catch (error) {
      if (error.status === 403 && account) return requireVerification();
      message("ログインを開始できません。再読み込みしてください。");
    }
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
      location.replace("/history");
    } catch { message("ログアウトできませんでした。接続を確認してください。"); }
  }
  async function erase() {
    if (!confirm("全端末のアカウント履歴と学習設定を削除します。ゲスト履歴とログイン連携は残ります。続けますか？")) return;
    try {
      if (running) await running;
      const current = await api("history");
      const response = await api("history", "DELETE", condition(current));
      clearTimeout(timer);
      clearSessions();
      install(read(await response.text()), false);
      location.replace("/history");
    } catch (error) {
      if (error.status === 403) return requireVerification();
      message("削除できませんでした。最新の履歴を確認して再試行してください。");
    }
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
    if (!$("history").hidden) showHistory();
  }
  function toggle() {
    paused = !paused;
    localStorage.setItem(key + ":pause", paused ? "1" : "0");
    if (paused) {
      message("同期を停止中です。変更はこの端末に保存します。");
      showHistory();
    } else refresh();
  }
  function protect(purpose, label, action, style) {
    return button((proof === purpose ? "" : "本人確認して") + label, () => {
      if (proof === purpose) return action();
      const via = linked.find(p => providers.includes(p) && purpose !== "unlink-" + p);
      if (!via) return message("操作を確認できるログイン方法がありません。");
      if (confirm(names[via] + " で「" + label + "」の本人確認をします。戻ったらもう一度操作してください。"))
        login(via, purpose);
    }, style);
  }
  async function revoke(path) {
    if (path === "devices" && !await allowLogout()) return;
    if (!confirm(path === "account" ? "退会するとクラウドの履歴・アカウント・全連携とこの端末の未送信回答を削除します。元に戻せません。退会しますか？" : "選択した操作を実行しますか？")) return;
    try {
      const response = await api(path, "DELETE");
      if (path === "devices" || path === "account") {
        if (response.status === 202) alert("退会を受け付けました。クラウド履歴の削除は再試行中です。");
        localStorage.removeItem(key+":pause");
        clearSessions();
        localStorage.removeItem(key);
        localStorage.removeItem(marker);
      }
      location.replace("/history");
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
      const actions = {login:"ログイン",verify:"本人確認",link:"連携",unlink:"連携解除"};
      box.append(el("h4","最近の操作"));
      for (const event of data.log)
        box.append(el("p", when(event.at)+" ・ "+names[event.provider]+" ・ "+actions[event.kind]));
    } catch { message("端末情報を取得できませんでした。"); }
  }
  function render(panel) {
    const box = el("section", undefined, "weak-topics");
    box.id = "account-sync";
    const actions = el("div", undefined, "actions");
    box.append(el("h3", account ? linked.map(p => names[p]).join("・") + " でログイン中" : "端末間の同期"));
    if (result === "registration-unavailable") box.append(el("p","現在、新規登録を受け付けていません。"));
    if (result === "failed" || result === "conflict") {
      box.append(el("p", result === "conflict" ? "別のアカウントに連携済みです。" : "認証を完了できませんでした。"));
    }
    if (!account && !unavailable) box.append(el("p", providers.length
      ? "ログインすると、新しい回答と学習設定を同期します。今あるゲスト履歴は、取り込みを選ぶまで送信されません。"
      : "ログインが設定されていません。ゲストで学習できます。"));
    const note = el("p", status || "");
    note.id = "sync-status";
    note.setAttribute("role", "status");
    box.append(note, actions);
    if (account) {
      if (!paused) actions.append(button("今すぐ同期", refresh, "primary"));
      actions.append(button(paused ? "同期を再開" : "同期を停止", toggle));
      if (localStorage.getItem(guest)) actions.append(button("ゲスト履歴を取り込む", importGuest));
    }
    for (const provider of providers) {
      if (!account) actions.append(button(names[provider]+" でログイン", () => login(provider)));
      else if (!linked.includes(provider))
        actions.append(protect("link", names[provider]+" を連携", () => login(provider)));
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
      for (const p of linked) if (linked.some(q=>q!==p && providers.includes(q)))
        controls.append(protect("unlink-"+p,names[p]+" の連携を解除",()=>revoke("identities/"+p)));
      controls.append(protect("history","クラウド履歴を削除",erase,"wrong"));
      controls.append(protect("account","退会してデータを削除",()=>revoke("account"),"wrong"));
      if (proof) controls.open = true;
      box.append(controls);
    }
    const policy = el("details");
    policy.append(el("summary","データの保存と削除について"),
      el("p","ログイン時は連携先の識別子、ブラウザ種別、操作日時を保存します。学習履歴と設定は端末とクラウドに保存し、端末間の同期と復習に使います。ゲスト履歴は取り込むまで端末内だけに残ります。"),
      el("p","セッションは最長30日、操作履歴は直近20件・最長90日です。アカウントの端末内履歴は保存から7日経過後の起動時に未送信分も削除します。同期停止前に JSON を保存してください。"),
      el("p","長期未利用でもアカウントとクラウド履歴は自動削除しません。退会時に連携と履歴を削除します。他端末のコピーや書き出したファイルは個別に削除してください。共有端末ではログアウトし、共有端末モードを使ってください。"));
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
      if (e.key === key + ":pause") paused = e.newValue === "1";
      if (e.key !== key || !own()) return;
      const latest = cached();
      if (generation !== latest.generation) return location.reload();
      preferences = latest.preferences;
      if (writable) restore(latest);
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
  return {get active() { return !!account; }, open, save, flush, render, bind, restoreOptions:applyPreferences};
})();
