'use strict';
/* 儲存層：app.js 的所有存取都走這裡。
   - 訪客：和以前一樣存在 localStorage 的 ipas: 鍵。
   - 登入且已授權：已確認的雲端文件 ＋ 尚未確認的操作佇列，兩者用 SyncCore.reduce 疊出畫面要看的樣子。
     私人裝置把佇列和快取放在 localStorage 的 ipas-u:{uid}: 鍵；共用電腦只把佇列放在本分頁的 sessionStorage。
   - wait：還不知道是誰，畫面不顯示任何紀錄。
   只讀寫 ipas: 和 ipas-u: 開頭的鍵，同網域其他專案的資料不碰。 */
const Store = (() => {
  const C = (typeof window !== 'undefined' && window.SyncCore) || globalThis.SyncCore;
  const GUEST = 'ipas:', USER = 'ipas-u:';
  const HISTORY_MAX = 300;
  const box = kind => {      // 私密模式、停用儲存空間時只留在記憶體
    try { return kind === 'local' ? localStorage : typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
  };
  const raw = {
    get(where, key) { try { return box(where).getItem(key); } catch { return null; } },
    set(where, key, value) { try { box(where).setItem(key, value); return true; } catch { return false; } },
    del(where, key) { try { box(where).removeItem(key); } catch { /* 略過 */ } },
    keys(where, prefix) {
      const out = [];
      try { const b = box(where); for (let i = 0; i < b.length; i++) if (b.key(i).startsWith(prefix)) out.push(b.key(i)); } catch { /* 略過 */ }
      return out;
    },
  };
  const parse = text => { try { return JSON.parse(text); } catch { return null; } };

  let mode = 'guest';
  const memory = new Map();          // 訪客資料
  const listeners = new Set();
  const emit = what => { for (const f of listeners) { try { f(what); } catch (e) { console.warn(e); } } };
  let offset = null;                 // 伺服器時間 − 這台的時間；還不知道就是 null
  const now = () => Date.now() + (mode === 'user' && offset || 0);

  // ---------- 訪客 ----------
  const guest = {
    read(key, fallback) {
      if (memory.has(key)) return memory.get(key) ?? fallback;
      return parse(raw.get('local', GUEST + key)) ?? fallback;
    },
    write(key, value) {
      memory.set(key, value);
      if (value === null) raw.del('local', GUEST + key);
      else raw.set('local', GUEST + key, JSON.stringify(value));
    },
    event(e) {
      const last = guest.read('lastWrong', {}), m = guest.read('mistakes', {});
      if (e.wrong) { last[e.q] = e.pick ?? null; m[e.q] = (m[e.q] || 0) + 1; } else {
        if (guest.read('unsure', {})[e.q]) last[e.q] = e.pick; else delete last[e.q];
        delete m[e.q];
      }
      guest.write('lastWrong', last);
      guest.write('mistakes', m);
    },
    start(levelId, draft) { guest.write(levelId + ':draft', draft); },
    progress(levelId, draft, e) { if (e) guest.event(e); guest.write(levelId + ':draft', draft); },
    finish(levelId, draft, end) {
      const round = C.cleanRound(draft);
      if (!draft.attemptId && round) draft.attemptId = C.attemptIdOf(levelId, draft, round);   // 更新前就開始的一輪沒有場次 ID
      const score = end.right.filter((r, i) => draft.answers[i] === r).length;
      if (draft.pending) {
        const unsure = guest.read('unsure', {});
        for (const [q, on] of Object.entries(draft.pending)) if (on) unsure[q] = true; else delete unsure[q];
        guest.write('unsure', unsure);
      }
      const isReview = levelId === 'mistakes';
      draft.picks.forEach((q, i) => {
        if (!isReview && draft.answers[i] !== end.right[i] && !draft.logged?.[i]) guest.event({ q, wrong: true, pick: draft.answers[i] });
      });
      const result = { score, total: draft.picks.length, answers: draft.answers, picks: draft.picks, at: end.at, seconds: end.seconds, timedOut: end.timedOut, attemptId: draft.attemptId };
      if (!isReview) guest.write(levelId + ':result', { ...result, best: Math.max(guest.read(levelId + ':result', null)?.best ?? 0, score) });
      guest.write('history', [{ levelId, started: draft.started, ...result }, ...guest.read('history', [])].slice(0, HISTORY_MAX));
      guest.write(levelId + ':draft', null);
    },
    abandon(levelId) { guest.write(levelId + ':draft', null); },
    flag(q, on) {
      const unsure = guest.read('unsure', {});
      if (on) unsure[q] = true; else delete unsure[q];
      guest.write('unsure', unsure);
    },
    clearReview() { for (const key of ['mistakes', 'lastWrong', 'unsure']) guest.write(key, {}); guest.write('mistakes:draft', null); },
    plan(value) { guest.write('studyPlan', value); },
    term(id, on) { guest.write('terms', C.setTerm(guest.read('terms', []), id, on)); },
  };
  const GUEST_KEY = /^(mistakes|lastWrong|unsure|studyPlan|terms|history|before116:L1[12]|.+:(result|draft))$/;
  function guestData() {
    const out = {};
    for (const key of raw.keys('local', GUEST)) {
      const name = key.slice(GUEST.length);
      if (GUEST_KEY.test(name)) out[name] = parse(raw.get('local', key));
    }
    for (const [name, value] of memory) if (GUEST_KEY.test(name)) out[name] = value;
    for (const name of Object.keys(out)) if (out[name] === null) delete out[name];
    return out;
  }
  function guestId() {
    let id = raw.get('local', GUEST + 'guest-id') || memory.get('guest-id');
    if (!id) { id = C.newId(); memory.set('guest-id', id); raw.set('local', GUEST + 'guest-id', id); }
    return id;
  }

  // ---------- 帳號 ----------
  let u = null;      // { uid, where, confirmed, queue, view, proj, pin, tab, seen, flying, volatile }
  const base = uid => USER + uid + ':';
  const TAB = C.newId();            // 每次載入都不同，避免複製分頁時兩邊共用同一份佇列

  function open(uid, isPrivate, hooks = {}) {
    close(false);
    u = { uid, where: isPrivate ? 'local' : 'session', isPrivate, confirmed: new Map(), queue: [], view: new Map(), proj: new Map(), pin: null,
      seen: new Set(), acked: new Map(), flying: null, volatile: false, granted: false, unlock: null, ...hooks };
    if (isPrivate) {
      const cache = parse(raw.get('local', base(uid) + 'docs'));
      if (cache?.granted) {
        u.granted = true;
        for (const [path, doc] of Object.entries(cache.docs || {})) {
          const d = C.cleanDoc(path, doc);
          if (d) { u.confirmed.set(path, d); u.seen.add(path); }
        }
      }
    }
    offset = offset ?? parse(raw.get('local', GUEST + 'clock'));
    recompute();
    return adopt();
  }
  /* 接手之前的分頁留下、還沒送出的佇列。還開著的分頁握有同名的鎖，等它關閉才接手。
     剛關閉的分頁可能慢一點才放開鎖，所以回傳的 Promise 最多等 0.6 秒，讓畫面一開始就是完整的。 */
  function adopt() {
    const mine = u, prefix = base(u.uid) + 'q:', locks = typeof navigator !== 'undefined' ? navigator.locks : null;
    if (locks) locks.request(USER + 'tab:' + TAB, () => new Promise(done => { mine.unlock = done; })).catch(() => {});
    const take = key => {
      if (u !== mine) return;
      const list = parse(raw.get(mine.where, key));
      const known = new Set(mine.queue.map(op => op.id));
      if (Array.isArray(list)) mine.queue = [...list.filter(op => op?.id && op.type && !known.has(op.id)), ...mine.queue];
      saveQueue();
      if (key !== prefix + TAB) raw.del(mine.where, key);
      recompute();
      emit('queue');
      emit('remote');
    };
    const waits = [];
    for (const key of raw.keys(mine.where, prefix)) {
      if (key === prefix + TAB) continue;
      if (!locks || mine.where === 'session') take(key);
      else waits.push(locks.request(USER + 'tab:' + key.slice(prefix.length), () => take(key)).catch(() => {}));
    }
    return waits.length ? Promise.race([Promise.all(waits), new Promise(go => setTimeout(go, 600))]) : Promise.resolve();
  }
  function saveQueue() {
    const key = base(u.uid) + 'q:' + TAB;
    if (!u.queue.length) raw.del(u.where, key);
    else u.volatile = !raw.set(u.where, key, JSON.stringify(u.queue));
  }
  let cacheTimer = 0;
  function saveDocs() {
    if (!u?.isPrivate || cacheTimer) return;
    const mine = u;
    cacheTimer = setTimeout(() => {
      cacheTimer = 0;
      if (u !== mine || !u.granted) return;
      const docs = {};
      for (const [path, doc] of u.confirmed) if (!path.startsWith('imports/') && (!path.startsWith('attempts/') || doc.status === 'active')) docs[path] = doc;
      raw.set('local', base(u.uid) + 'docs', JSON.stringify({ granted: true, docs }));
    }, 400);
  }
  function recompute() {
    u.view = new Map(u.confirmed);
    u.proj = new Map();
    for (const op of u.queue) {
      const { writes } = C.reduce(op, path => u.view.get(path) || null, true);
      for (const [path, doc] of Object.entries(writes)) u.view.set(path, doc);
    }
  }
  function enqueue(op) {
    op = { id: C.newId(), at: now(), clear: u.view.get('root')?.clear || 0, ...(offset === null ? { localClock: true } : {}), ...op };
    const last = u.queue.at(-1), joined = last && last !== u.flying ? C.coalesce(last, op) : null;
    if (joined) u.queue[u.queue.length - 1] = joined; else u.queue.push(op);
    saveQueue();
    recompute();
    emit(op.finish || op.drop || ['clear', 'import', 'copy'].includes(op.type) ? 'queue-now' : 'queue');
  }
  const actives = levelId => [...u.view].filter(([p, d]) => p.startsWith('attempts/') && d.levelId === levelId && d.status === 'active')
    .map(([p, d]) => ({ attemptId: p.slice(9), ...d })).sort((a, b) => b.started - a.started || (a.attemptId < b.attemptId ? 1 : -1));
  const projections = {
    reviewDocs() {
      const clear = u.view.get('root')?.clear || 0;
      return [...u.view].filter(([p, d]) => p.startsWith('review/') && d.clear === clear).map(([p, d]) => [p.slice(7), d]);
    },
    mistakes: () => Object.fromEntries(projections.reviewDocs().filter(([, d]) => d.tot > d.cut).map(([q, d]) => [q, d.tot - d.cut])),
    lastWrong: () => Object.fromEntries(projections.reviewDocs().filter(([, d]) => d.last !== undefined && (d.tot > d.cut || d.unsure)).map(([q, d]) => [q, d.last])),
    unsure: () => Object.fromEntries(projections.reviewDocs().filter(([, d]) => d.unsure).map(([q]) => [q, true])),
    studyPlan: () => u.view.get('settings/studyPlan'),
    terms: () => u.view.get('settings/terms')?.known,
    'before116:L11': () => u.view.get('settings/legacy')?.L11,
    'before116:L12': () => u.view.get('settings/legacy')?.L12,
  };
  const roundOp = (levelId, draft, before, extra) => ({ type: 'round', levelId, attemptId: draft.attemptId, init: { picks: draft.picks, started: draft.started },
    ...C.diffRound(before, draft), events: {}, ...extra });
  const pinned = levelId => u.pin?.levelId === levelId ? u.pin.round : null;
  const setPin = (levelId, draft) => { u.pin = { levelId, attemptId: draft.attemptId, round: { ...C.cleanRound(draft), attemptId: draft.attemptId } }; };

  const user = {
    read(key, fallback) {
      const draftOf = key.endsWith(':draft') && key.slice(0, -6);
      if (draftOf) return C.clone(pinned(draftOf) || actives(draftOf)[0]) ?? fallback;
      if (!u.proj.has(key)) u.proj.set(key, key.endsWith(':result') ? u.view.get('levels/' + key.slice(0, -7)) : projections[key]?.());
      return C.clone(u.proj.get(key)) ?? fallback;
    },
    start(levelId, draft) {
      user.abandon(levelId);
      enqueue(roundOp(levelId, draft, null));
      setPin(levelId, draft);
    },
    progress(levelId, draft, e) {
      const before = pinned(levelId) || actives(levelId)[0];
      const events = e ? { [e.i]: { q: e.q, wrong: e.wrong, pick: e.pick ?? null, seen: reviewTotal(e.q) } } : {};
      setPin(levelId, draft);
      enqueue(roundOp(levelId, draft, before, { events }));
    },
    finish(levelId, draft, end) {
      const before = pinned(levelId) || actives(levelId)[0];
      u.pin = null;
      enqueue(roundOp(levelId, draft, before, { finish: end }));
    },
    abandon(levelId) {
      u.pin = null;
      for (const a of actives(levelId)) enqueue(roundOp(levelId, a, a, { drop: true }));
    },
    flag(q, on) { enqueue({ type: 'flag', q, on }); },
    clearReview() { user.abandon('mistakes'); enqueue({ type: 'clear' }); },
    term(id, on) { enqueue({ type: 'term', term: id, on }); },
    plan(value) { enqueue({ type: 'plan', value: { ...value, at: now() } }); },
  };
  const reviewTotal = q => {
    const d = u.view.get('review/' + q);
    return d && d.clear === (u.view.get('root')?.clear || 0) ? d.tot : 0;
  };
  /* 作答畫面上的題目不會被遠端更新換掉；別台改了同一輪就回報 stale，由本人決定何時載入 */
  function checkPin() {
    if (!u?.pin) return;
    const d = u.view.get('attempts/' + u.pin.attemptId), p = u.pin.round;
    const stale = !d ? null : d.status !== 'active' ? 'ended' : JSON.stringify([d.answers, d.pending]) !== JSON.stringify([p.answers, p.pending]) || d.index !== p.index ? 'changed' : null;
    if (stale !== (u.pin.stale || null)) { u.pin.stale = stale; emit('stale'); }
  }

  // ---------- 給 cloud.js 用 ----------
  function accept(path, doc) {
    const old = u.confirmed.get(path);
    if (old && old.version > doc.version) return;
    u.confirmed.set(path, doc);
  }
  /* 監聽到的完整集合：prefix 之下目前在雲端的所有文件 */
  function remote(prefix, docs) {
    const before = JSON.stringify([...u.confirmed].filter(([p]) => p.startsWith(prefix)));
    for (const [path, data] of Object.entries(docs)) {
      const d = C.cleanDoc(path, data);
      if (d) { accept(path, d); u.seen.add(path); }
    }
    for (const path of [...u.confirmed.keys()]) {
      if (!path.startsWith(prefix) || path in docs) continue;
      const fresh = !u.seen.has(path) && Date.now() - (u.acked.get(path) || 0) < 15000;    // 剛寫上去、監聽還沒追上
      if (fresh) continue;
      const d = u.confirmed.get(path);
      if (prefix !== 'attempts/') u.confirmed.delete(path);
      else if (d.status === 'active') u.confirmed.set(path, { ...d, status: 'ended' });      // 已在別台交卷或重抽
    }
    if (before === JSON.stringify([...u.confirmed].filter(([p]) => p.startsWith(prefix)))) return;
    recompute();
    saveDocs();
    checkPin();
    emit('remote');
  }
  /* 雲端確認了一個操作：只移除這一個，期間新增的留著 */
  function ack(op, { writes = {}, late = [] } = {}) {
    for (const [path, doc] of Object.entries(writes)) { accept(path, doc); u.acked.set(path, Date.now()); }
    u.queue = u.queue.filter(x => x.id !== op.id);
    if (late.length) setLate([...getLate(), ...late]);
    saveQueue();
    recompute();
    saveDocs();
    checkPin();
    emit('ack');
  }
  const lateKey = () => base(u.uid) + 'late';
  const getLate = () => u ? parse(raw.get(u.where, lateKey())) || u.late || [] : [];
  function setLate(list) { u.late = list; if (list.length) raw.set(u.where, lateKey(), JSON.stringify(list)); else raw.del(u.where, lateKey()); }
  /* 清空錯題本之後才送到的舊錯題：由本人決定要不要加回去 */
  function resolveLate(keep) {
    const byQ = new Map();
    for (const it of getLate()) {
      const key = it.kind + it.q, old = byQ.get(key);
      byQ.set(key, old && it.kind === 'mistake' ? { ...it, count: it.count + old.count } : it);
    }
    setLate([]);
    if (keep && byQ.size) importItems('late-' + C.newId(), [...byQ.values()].map(it => ({ ...it, sig: it.kind + it.q })));
    emit('late');
  }
  function importItems(importId, items) { for (const op of C.importOps(importId, items, u.view.get('root')?.clear || 0, now())) enqueue(op); }

  function stick(op, clash, cloud) {
    op.stuck = clash;
    if (cloud) accept('attempts/' + op.attemptId, cloud);
    saveQueue();
    recompute();
    emit('clash');
  }
  /* 雲端不接受的單一紀錄：留在這台，不擋住其他紀錄 */
  function setAside(op) {
    const key = base(u.uid) + 'bad', list = parse(raw.get(u.where, key)) || [];
    raw.set(u.where, key, JSON.stringify([...list, op].slice(-50)));
    ack(op);
  }
  const clashes = () => u ? u.queue.filter(op => op.stuck).map(op => ({ attemptId: op.attemptId, levelId: op.levelId, finished: !!op.finish,
    slots: op.stuck.map(i => ({ i, mine: op.answers[i][1], cloud: u.confirmed.get('attempts/' + op.attemptId)?.answers[i] ?? null })) })) : [];
  function resolveClash(attemptId, useMine) {
    const path = 'attempts/' + attemptId, cloud = u.confirmed.get(path), mine = u.view.get(path);
    const ops = u.queue.filter(op => op.attemptId === attemptId && op.type === 'round');
    if (!ops.length || !cloud) return;
    const clear = Math.min(...ops.map(op => op.clear));
    let one = null;
    for (const op of ops) { const { stuck, sent, ...x } = { ...C.clone(op), clear }; one = one ? C.coalesce(one, x) || one : x; }
    for (const [i, cell] of Object.entries(one.answers)) {
      const cur = cloud.answers[i];
      if (cur === null || cur === cell[1]) continue;
      if (useMine) cell[0] = cur; else delete one.answers[i];
    }
    if (!useMine) delete one.finish;
    one.id = C.newId();
    const { version, score, total, seconds, doneAt, timedOut, ...lost } = useMine ? cloud : mine;
    const doc = { ...lost, status: 'copy', doneAt: now(), score: null, total: lost.picks.length, timedOut: false };
    u.queue = u.queue.map(op => op === ops[0] ? one : op).filter(op => op === one || !ops.includes(op));
    u.pin = null;
    enqueue({ type: 'copy', attemptId: C.newId(), doc });
    emit('clash');
  }

  /* 知道伺服器時間了。離線時用這台的時鐘開始、還沒送出的場次一併校正，倒數才不會跳掉 */
  function setClock(value) {
    const shift = value - (offset || 0);
    offset = value;
    raw.set('local', GUEST + 'clock', JSON.stringify(value));
    if (!u) return;
    let changed = false;
    for (const op of u.queue) {
      if (!op.localClock || op.sent) continue;
      delete op.localClock;
      changed = true;
      if (Math.abs(shift) < 2000) continue;
      op.at += shift;
      if (op.type === 'round' && !u.confirmed.has('attempts/' + op.attemptId)) {
        op.init.started += shift;
        if (u.pin?.attemptId === op.attemptId) u.pin.round.started = op.init.started;
      }
      if (op.finish) op.finish.at += shift;
    }
    if (changed) { saveQueue(); recompute(); }
  }

  // 這個帳號在這台還有幾筆沒送出（含其他分頁）
  function unsent() {
    if (!u) return 0;
    const own = base(u.uid) + 'q:' + TAB;
    return u.queue.length + getLate().length + raw.keys(u.where, base(u.uid) + 'q:').filter(k => k !== own).reduce((n, k) => n + (parse(raw.get(u.where, k))?.length || 0), 0);
  }
  /* forget＝true：明確登出，清掉這個帳號在這台的所有資料；訪客資料不動 */
  function close(forget) {
    if (!u) return;
    const old = u;
    u = null;
    clearTimeout(cacheTimer); cacheTimer = 0;
    old.unlock?.();
    if (forget) for (const where of ['local', 'session']) for (const key of raw.keys(where, base(old.uid))) raw.del(where, key);
  }

  const api = () => mode === 'user' ? user : guest;
  return {
    get mode() { return mode; },
    setMode(next) { if (next === mode) return; mode = next; if (u) u.pin = null; emit('mode'); },
    onChange(f) { listeners.add(f); },
    now, setClock, raw, guestData, guestId, open, close, unsent,
    read: (key, fallback) => mode === 'wait' ? fallback : api().read(key, fallback),
    writeGuest: guest.write,
    readGuest: guest.read,
    start(levelId, draft) { draft.attemptId = C.newId(); draft.started = now(); api().start(levelId, draft); return draft; },
    progress: (...a) => api().progress(...a),
    finish: (...a) => api().finish(...a),
    abandon: levelId => api().abandon(levelId),
    flag: (q, on) => api().flag(q, on),
    clearReview: () => api().clearReview(),
    plan: value => api().plan(value),
    term: (id, on) => api().term(id, on),
    // 作答畫面
    hold(levelId) { if (mode === 'user' && u.pin?.levelId !== levelId) { const a = actives(levelId)[0]; if (a) setPin(levelId, a); } },
    release() { if (u?.pin) { u.pin = null; emit('stale'); } },
    get stale() { return mode === 'user' ? u?.pin?.stale || null : null; },
    rivals: levelId => mode === 'user' && !pinned(levelId) && actives(levelId).length > 1 ? actives(levelId) : [],
    choose(levelId, attemptId) { for (const a of actives(levelId)) if (a.attemptId !== attemptId) enqueue(roundOp(levelId, a, a, { drop: true })); },
    // 帳號
    get account() { return u; },
    ended: () => u ? [...u.view].filter(([p, d]) => p.startsWith('attempts/') && d.doneAt).map(([p, d]) => ({ attemptId: p.slice(9), ...d })) : [],
    setGranted() { u.granted = true; saveDocs(); },
    remote, ack, setAside, stick, clashes, resolveClash, getLate, resolveLate, importItems, saveQueue,
  };
})();
