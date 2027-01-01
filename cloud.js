'use strict';
/* Firebase 連線：登入、權限確認、監聽、送出佇列。畫面在 account.js，合併規則在 sync-core.js。
   phase：off 未設定｜idle 尚未載入｜loading｜failed 模組載入失敗｜out 未登入｜checking 確認中｜denied 未授權｜offline 連不上｜ready 已連線 */
const Cloud = (() => {
  const C = window.SyncCore;
  const CONFIG = typeof ipasFirebase === 'undefined' ? null : ipasFirebase;
  const MODE_KEY = 'ipas:device-mode', ON_KEY = 'ipas-u:on';
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  let phase = CONFIG ? 'idle' : 'off';
  let fb = null, booting = null, user = null;
  let gen = 0;                  // 每次換人加 1；舊的非同步結果回來時對不上就丟掉
  let stops = [], fails = 0, retryTimer = 0, flushTimer = 0, flushing = null, busy = false;
  let lastSync = 0, live = false, problem = '';
  let signingOut = false;
  const listeners = new Set();
  const notices = [];
  const tell = () => { for (const f of listeners) { try { f(); } catch (e) { console.warn(e); } } };
  const setPhase = p => { phase = p; tell(); };
  const timeout = (promise, ms) => {
    let t;
    return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), ms); })]).finally(() => clearTimeout(t));
  };
  const isPrivate = () => Store.raw.get('local', MODE_KEY) === 'private';
  const hinted = () => !!CONFIG && (isPrivate() || Store.raw.get('session', ON_KEY) === '1');

  // ---------- 載入與登入 ----------
  function boot() {
    if (!CONFIG) return Promise.resolve(null);
    booting ??= (async () => {
      await null;                                                     // 先記下 booting，畫面更新時再呼叫一次也只會載入一份
      setPhase('loading');
      try {
        const [app, A, F] = await timeout(Promise.all([import('./vendor/firebase-app.js'), import('./vendor/firebase-auth.js'), import('./vendor/firebase-firestore.js')]), 30000);
        const { emulator, ...options } = CONFIG;
        const a = app.initializeApp(options);
        const auth = A.initializeAuth(a, { persistence: isPrivate() ? A.browserLocalPersistence : A.browserSessionPersistence, popupRedirectResolver: A.browserPopupRedirectResolver });
        const db = F.initializeFirestore(a, { localCache: F.memoryLocalCache() });   // 不開 Firestore 持久快取：共用電腦不留資料
        if (emulator && local) {
          A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
          F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
        }
        fb = { A, F, auth, db };
        A.onAuthStateChanged(auth, onUser);
        return fb;
      } catch (e) {
        console.warn('登入模組載入失敗', e);
        setPhase('failed');
        return null;
      }
    })();
    return booting;
  }
  /* 選裝置類型時就先設好持續性，按下登入時才能直接開視窗 */
  async function setDevice(next) {
    if (!fb || user) return;
    busy = true; tell();
    try { await fb.A.setPersistence(fb.auth, next === 'private' ? fb.A.browserLocalPersistence : fb.A.browserSessionPersistence); }
    finally {
      if (next === 'private') Store.raw.set('local', MODE_KEY, 'private'); else Store.raw.del('local', MODE_KEY);
      busy = false; tell();
    }
  }
  const POPUP_ERRORS = {
    'auth/popup-blocked': '瀏覽器擋住了登入視窗。請允許這個網站開啟彈出式視窗，或改用系統瀏覽器（Safari、Chrome）開啟後再登入。',
    'auth/operation-not-supported-in-this-environment': '這個瀏覽器不支援登入視窗，請改用系統瀏覽器（Safari、Chrome）。',
    'auth/web-storage-unsupported': '瀏覽器停用了網站儲存空間，無法登入。可繼續用訪客練習。',
    'auth/network-request-failed': '連不上 Google，請確認網路後再試。',
    'auth/unauthorized-domain': '這個網址還沒加入 Firebase 的授權網域。',
    'auth/operation-not-allowed': 'Firebase 專案還沒啟用 Google 登入。',
  };
  function signIn() {          // 必須在點擊事件裡直接呼叫，中間不能有 await
    if (!fb || busy || user) return Promise.resolve();
    const provider = new fb.A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const popup = fb.A.signInWithPopup(fb.auth, provider);
    busy = true; problem = ''; tell();
    return popup.catch(e => {
      if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) problem = POPUP_ERRORS[e.code] || '登入沒有完成，請再試一次。';
    }).finally(() => { busy = false; tell(); });
  }

  function onUser(next) {
    if (signingOut) return;
    if (next && user && next.uid === user.uid) return;
    stop();
    Cloud.holdGuest = false;
    Store.setMode('guest');
    Store.close(false);        // 不是在這裡按登出：還沒送出的紀錄留在原處，同一個帳號再登入會接著送
    user = next;
    lastSync = 0; fails = 0;
    if (!user) { Store.raw.del('session', ON_KEY); setPhase('out'); return; }
    if (!isPrivate()) Store.raw.set('session', ON_KEY, '1');
    Store.setMode('wait');
    const adopted = Store.open(user.uid, isPrivate()), mine = gen;
    setPhase('checking');
    adopted.then(() => {
      if (mine !== gen) return;
      if (Store.account.granted && !Cloud.holdGuest) Store.setMode('user');
      connect();
    });
  }
  function stop() {
    gen++;
    for (const f of stops) f();
    stops = []; live = false; flushing = null;
    clearTimeout(retryTimer); clearTimeout(flushTimer); retryTimer = flushTimer = 0;
  }

  // ---------- 連線 ----------
  const ref = path => fb.F.doc(fb.db, 'ipasUsers', user.uid, ...(path === 'root' ? [] : path.split('/')));
  const denied = e => e?.code === 'permission-denied';

  function transact(op) {
    const { F, db } = fb, at = ref;
    return F.runTransaction(db, async tx => {
      const paths = C.pathsOf(op), got = new Map();
      const snaps = await Promise.all(paths.map(p => tx.get(at(p))));
      snaps.forEach((s, i) => { if (s.exists()) got.set(paths[i], C.cleanDoc(paths[i], s.data())); });
      const out = C.reduce(op, p => got.get(p) || null);
      for (const [path, doc] of Object.entries(out.writes)) tx.set(at(path), { ...doc, updatedAt: F.serverTimestamp() });
      return { ...out, cloud: got.get('attempts/' + op.attemptId) };
    });
  }

  async function connect() {
    stop();
    const mine = gen, { F } = fb;
    try {
      await timeout(F.getDocFromServer(ref('root')), 15000);          // 讀不到＝沒有授權；讀得到但沒有資料＝第一次使用
      if (mine !== gen) return;
      const t0 = Date.now();
      await timeout(transact({ id: 'hello', type: 'hello' }), 20000);
      const t1 = Date.now(), root = await timeout(F.getDocFromServer(ref('root')), 15000);
      if (mine !== gen) return;
      const server = root.data()?.updatedAt?.toMillis?.();
      if (server && t1 - t0 < 8000) Store.setClock(Math.round(server - (t0 + t1) / 2));
      await timeout(listen(mine), 30000);
      if (mine !== gen) return;
      fails = 0; live = true; lastSync = Date.now();
      Store.setGranted();
      if (!Cloud.holdGuest) Store.setMode('user');
      setPhase('ready');
      flush();
    } catch (e) {
      if (mine !== gen) return;
      trouble(e);
    }
  }
  function trouble(e) {
    stop();
    if (denied(e)) {
      Store.setMode('guest');
      setPhase('denied');
      return;
    }
    console.warn('同步連線失敗，稍後再試', e);
    setPhase('offline');
    retryTimer = setTimeout(connect, Math.min(60000, 2000 * 2 ** fails++) * (0.8 + Math.random() * 0.4));
  }
  function listen(mine) {
    const { F } = fb, here = (...p) => F.collection(fb.db, 'ipasUsers', user.uid, ...p);
    const sources = [
      ['root', ref('root')],
      ['levels/', here('levels')],
      ['attempts/', F.query(here('attempts'), F.where('status', '==', 'active'))],
      ['review/', here('review')],
      ['settings/', here('settings')],
    ];
    return Promise.all(sources.map(([prefix, source]) => new Promise((ok, no) => {
      stops.push(F.onSnapshot(source, { includeMetadataChanges: true }, snap => {
        if (mine !== gen) return;
        if (snap.metadata.fromCache) {                                // 斷線時 SDK 先給記憶體裡的舊資料，不能當成雲端現況
          if (prefix === 'root' && live) { live = false; tell(); }
          return;
        }
        if (prefix === 'root' && phase === 'ready') { live = true; lastSync = Date.now(); tell(); }
        const docs = {};
        if (prefix === 'root') { if (snap.exists()) docs.root = snap.data(); } else snap.forEach(d => { docs[prefix + d.id] = d.data(); });
        Store.remote(prefix, docs);
        ok();
      }, e => { if (mine === gen) { no(e); if (phase === 'ready') trouble(e); } }));
    })));
  }

  // ---------- 送出佇列 ----------
  function flush() {
    clearTimeout(flushTimer); flushTimer = 0;
    if (flushing) return flushing;
    if (phase !== 'ready' || !Store.account?.queue.length) return Promise.resolve();
    const mine = gen, run = (async () => {
      const account = Store.account, tries = new Map();
      tell();
      while (mine === gen) {
        const stuck = new Set(account.queue.filter(op => op.stuck).map(op => op.attemptId));
        const op = account.queue.find(x => !(x.attemptId && stuck.has(x.attemptId)));
        if (!op) break;
        account.flying = op;
        op.sent = true;                                               // 送過的操作不再併入新變化：可能已寫入、只是回應沒收到
        Store.saveQueue();
        try {
          const out = await timeout(transact(op), 20000);
          if (mine !== gen) return;
          account.flying = null;
          if (out.clash.length) { Store.stick(op, out.clash, out.cloud); continue; }
          if (out.notice === 'ended') notice('這一輪已在另一台裝置結束，這台不同的答案另存在歷史紀錄的「未採用的版本」。');
          fails = 0; lastSync = Date.now();
          Store.ack(op, out);
        } catch (e) {
          if (mine !== gen) return;
          account.flying = null;
          if (!denied(e) && e.code !== 'invalid-argument') { later(e); return; }
          // 被拒絕：可能是授權被收回、兩台剛好同時寫，或這一筆資料本身有問題
          try { await timeout(fb.F.getDocFromServer(ref('root')), 15000); } catch (e2) { if (mine === gen) { if (denied(e2)) trouble(e2); else later(e2); } return; }
          if (mine !== gen) return;
          const n = (tries.get(op.id) || 0) + 1;
          tries.set(op.id, n);
          if (n < 3) { await new Promise(go => setTimeout(go, 300 * n)); continue; }
          console.warn('這一筆無法存到雲端，先放到一旁', op.type, e.code);
          Store.setAside(op);
          notice('有 1 筆紀錄的格式雲端不接受，已先保留在這台裝置，其他紀錄照常同步。');
        }
      }
    })().finally(() => { if (flushing === run) flushing = null; tell(); });
    flushing = run;
    return run;
  }
  function later(e) {
    console.warn('上傳失敗，稍後再試', e);
    fails++;
    tell();
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, Math.min(60000, 2000 * 2 ** (fails - 1)) * (0.8 + Math.random() * 0.4));
  }
  const notice = text => { notices.push(text); tell(); };

  Store.onChange(what => {
    if (what === 'queue' && !flushing && !flushTimer) flushTimer = setTimeout(flush, 1500);
    if (what === 'queue-now' || what === 'clash' || what === 'late') flush();
    if (what.startsWith?.('queue')) tell();
  });
  const wake = () => {
    if (!user || phase === 'denied') return;
    if (phase === 'offline') { clearTimeout(retryTimer); connect(); return; }
    if (phase !== 'ready') return;
    const mine = gen;                                                 // 回到前景：先確認雲端版本
    timeout(fb.F.getDocFromServer(ref('root')), 15000).then(() => { if (mine === gen) { lastSync = Date.now(); flush(); tell(); } }, e => { if (mine === gen) trouble(e); });
  };
  window.addEventListener('online', wake);
  window.addEventListener('offline', () => { live = false; tell(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); else if (Store.account?.queue.length) flush(); });

  // ---------- 登出 ----------
  async function signOut(force) {
    if (!user) return 0;
    if (!force) {
      if (phase === 'ready') await timeout(flush(), 8000).catch(() => {});
      const n = Store.unsent();
      if (n) return n;
    }
    signingOut = true;
    try {
      stop();
      Store.setMode('guest');
      Store.close(true);
      user = null;
      Cloud.holdGuest = false;
      notices.length = 0;
      Store.raw.del('session', ON_KEY);
      Store.raw.del('local', MODE_KEY);
      await fb.A.signOut(fb.auth);
      await fb.A.setPersistence(fb.auth, fb.A.browserSessionPersistence);
    } finally { signingOut = false; setPhase('out'); }
    return 0;
  }

  // ---------- 歷史與備份 ----------
  async function history({ from, to, after, size = 30 }) {
    const { F } = fb, parts = [F.orderBy('doneAt', 'desc')];
    if (from) parts.push(F.where('doneAt', '>=', from));
    if (to) parts.push(F.where('doneAt', '<', to));
    if (after) parts.push(F.startAfter(after));
    const mine = gen, snap = await timeout(F.getDocsFromServer(F.query(F.collection(fb.db, 'ipasUsers', user.uid, 'attempts'), ...parts, F.limit(size))), 15000);
    if (mine !== gen) return { items: [], after: null };
    const items = snap.docs.map(d => ({ attemptId: d.id, ...C.cleanDoc('attempts/' + d.id, d.data()) })).filter(d => d.picks);
    return { items, after: snap.size === size ? snap.docs.at(-1) : null };
  }
  async function attempt(id) {
    const s = await timeout(fb.F.getDocFromServer(ref('attempts/' + id)), 15000);
    return s.exists() ? C.cleanDoc('attempts/' + id, s.data()) : null;
  }
  async function receipt(id) {
    const s = await timeout(fb.F.getDocFromServer(ref('imports/' + id)), 15000);
    return s.exists() ? s.data().sigs || [] : [];
  }
  async function exportAll() {
    const out = { root: (await fb.F.getDocFromServer(ref('root'))).data() };
    for (const name of ['levels', 'attempts', 'review', 'settings', 'imports']) {
      const snap = await fb.F.getDocsFromServer(fb.F.collection(fb.db, 'ipasUsers', user.uid, name));
      snap.forEach(d => { out[name + '/' + d.id] = d.data(); });
    }
    return out;
  }

  /* 頂列和帳號頁的狀態文字 */
  function status() {
    const n = Store.unsent(), clash = Store.clashes().length;
    if (phase === 'denied') return { key: 'denied', icon: '🔒', text: '尚未授權' };
    if (phase === 'loading' || phase === 'checking') return { key: 'busy', icon: '⏳', text: phase === 'checking' ? '正在確認帳號' : '登入準備中' };
    if (!user) return { key: 'out', icon: '👤', text: CONFIG ? 'Google 登入' : '我的紀錄' };
    if (clash || Store.getLate().length) return { key: 'choose', icon: '❗', text: '有紀錄要你選擇' };
    if (phase === 'offline' || !live || navigator.onLine === false) return { key: 'offline', icon: '📴', text: n ? `離線待同步 ${n} 筆` : '離線' };
    if (flushing) return { key: 'busy', icon: '🔄', text: '正在同步' };
    if (fails) return { key: 'failed', icon: '⚠️', text: '同步失敗，重試中' };
    if (n) return { key: 'busy', icon: '🔄', text: `正在同步 ${n} 筆` };
    return { key: 'ok', icon: '✅', text: '已同步' };
  }

  return {
    holdGuest: false,      // 確認身分前選了「先用訪客練習」：連上後不自動切換畫面
    get phase() { return phase; }, get user() { return user && { uid: user.uid, email: user.email, verified: user.emailVerified }; },
    get busy() { return busy; }, get problem() { return problem; }, get lastSync() { return lastSync; }, notices,
    configured: !!CONFIG, hinted, isPrivate, boot, setDevice, signIn, signOut, status, history, attempt, receipt, exportAll,
    syncNow() { if (phase === 'ready') { fails = 0; wake(); return flush(); } if (phase === 'offline') connect(); return Promise.resolve(); },
    recheck() { if (!user) return; setPhase('checking'); connect(); },
    onChange(f) { listeners.add(f); },
  };
})();
