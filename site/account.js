'use strict';
/* 帳號、同步狀態、首次匯入、兩台不同時的選擇、歷史紀錄的畫面。連線在 cloud.js，存檔在 store.js。 */
const Account = (() => {
  const C = window.SyncCore;
  const chip = document.getElementById('account-chip'), bar = document.getElementById('sync-bar');
  let pending = null;            // 準備匯入的內容 { importId, items, skipped, from }
  let receipts = null;           // 這台訪客紀錄已匯入過的收據
  let message = '', remoteNews = false, renderTimer = 0;
  const skipKey = uid => 'ipas-u:' + uid + ':skip';
  const button = (act, label, cls = 'secondary', extra = '') => `<button type="button" class="${cls}" data-account="${act}" ${extra}>${label}</button>`;
  const clock = t => t ? new Date(t).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  const signedIn = () => Store.mode === 'user';
  const titleOf = levelId => {
    if (levelId === 'mistakes') return '錯題練習';
    if (levelId.startsWith('term-')) { const t = termOf(levelId.slice(5)); return t ? `名詞・${esc(t.name)}` : '名詞練習'; }
    const level = parseLevel(levelId);
    return level ? `${level.book.short}・${levelTitle(level)}` : esc(levelId) + '（已下架關卡）';
  };
  const scoreOf = a => a.score === null || a.score === undefined ? '' : a.levelId.includes('-exam-') ? `${a.score * 2} 分` : `${a.score} / ${a.total}`;
  const count = s => `成績 ${s.results} 筆、進行中 ${s.drafts} 輪、錯題 ${s.mistakes} 題、待複習 ${s.unsure} 題${s.terms ? `、已懂名詞 ${s.terms} 個` : ''}${s.badges ? '、舊徽章與已開放的總複習' : ''}`;
  const mine = () => ({ results: Store.account ? [...Store.account.view.keys()].filter(p => p.startsWith('levels/')).length : 0,
    mistakes: Object.keys(Store.read('mistakes', {})).length, unsure: Object.keys(Store.read('unsure', {})).length });

  // ---------- 頂列 ----------
  function drawChip() {
    const s = Cloud.status(), guestHere = Cloud.user && !signedIn() && s.key !== 'denied' && s.key !== 'busy';
    chip.innerHTML = `<span aria-hidden="true">${s.icon}</span><span>${guestHere ? '訪客模式' : s.text}</span>`;
    chip.setAttribute('aria-label', '我的紀錄與同步：' + s.text);
    chip.dataset.state = s.key;
  }
  function drawBar() {
    const items = [];
    const add = (text, ...buttons) => items.push(`<p class="notice"><span>${text}</span>${buttons.join('')}</p>`);
    if (Store.stale === 'ended') add('這一輪已在另一台裝置交卷或重抽。', button('leave', '離開這一輪'));
    if (Store.stale === 'changed') add('另一台裝置更新了這一輪的作答。', button('reload-round', '載入最新進度'));
    if (Cloud.phase === 'denied') add('此帳號尚未啟用同步，目前顯示這台裝置的訪客紀錄，沒有上傳任何資料。', '<a class="secondary" href="#account">查看</a>');
    if (Cloud.phase === 'failed' && Cloud.hinted()) add('目前無法確認登入身分，先顯示訪客紀錄。尚未同步的帳號紀錄仍保留在這台。', button('retry-sdk', '重試'));
    if (Cloud.holdGuest && Cloud.phase === 'ready' && !signedIn()) add('已連上你的帳號，目前是訪客模式。', button('enter', '切換到帳號紀錄'));
    if (signedIn()) {
      for (const c of Store.clashes()) add(`${titleOf(c.levelId)}：兩台裝置的答案不同。`, '<a class="secondary" href="#account">選擇版本</a>');
      if (Store.getLate().length) add('錯題本清空後，才收到這台較早的錯題。', '<a class="secondary" href="#account">決定是否保留</a>');
      if (Store.account.volatile) add('瀏覽器空間不足，未同步的紀錄只在這個分頁，請先連線同步再關閉。');
      if (pending?.auto && !location.hash.startsWith('#account')) add(`這台有尚未匯入的訪客紀錄（${count(C.summary(pending.items))}）。`, '<a class="secondary" href="#account">決定是否合併</a>');
    }
    if (remoteNews) add('其他裝置有新的紀錄。', button('refresh', '更新畫面'));
    for (const [i, text] of Cloud.notices.entries()) add(esc(text), button('dismiss', '知道了', 'secondary', `data-i="${i}"`));
    bar.innerHTML = items.join('');
    bar.hidden = !items.length;
  }
  function drawStatus() {
    drawChip();
    drawBar();
    const el = document.getElementById('sync-status');
    if (el) el.innerHTML = statusLine();
  }
  const statusLine = () => `${Cloud.status().icon} ${Cloud.status().text}${Cloud.lastSync ? `<br><small>最後成功：${clock(Cloud.lastSync)}</small>` : ''}`;

  // ---------- 帳號頁 ----------
  const waitPage = () => `<section class="panel"><p class="loading" role="status">${avatar()} 正在確認登入身分……</p>
    <p>確認完成前不會顯示任何紀錄。離線或等太久時，可以先用訪客練習，帳號的待同步資料會保留。</p>
    <div class="actions">${button('guest', '先用訪客練習')}</div></section>`;

  function signInPanel() {
    const isPrivate = Cloud.isPrivate(), off = Cloud.busy || Cloud.phase !== 'out';
    return `<h2>登入後接續作答</h2>
      <p>用同一個 Google 帳號，在手機、平板和電腦接著練習。不登入也能使用全部題目。</p>
      <fieldset class="device"><legend>這台裝置是</legend>
        <label><input type="radio" name="device" value="shared" ${isPrivate ? '' : 'checked'} ${off ? 'disabled' : ''}><span><strong>共用電腦</strong>學校或別人也會用。關閉分頁後不留登入與紀錄。</span></label>
        <label><input type="radio" name="device" value="private" ${isPrivate ? 'checked' : ''} ${off ? 'disabled' : ''}><span><strong>私人裝置，記住我</strong>只有自己使用。離線作答也會保存，連線後補傳。</span></label>
      </fieldset>
      ${Cloud.problem ? `<p class="notice" role="alert">${esc(Cloud.problem)}</p>` : ''}
      <div class="actions">${Cloud.phase === 'failed' ? button('retry-sdk', '登入功能載入失敗，重試') : button('sign-in', Cloud.phase === 'loading' || Cloud.phase === 'idle' ? '登入準備中…' : Cloud.busy ? '登入中…' : '使用 Google 登入', 'button', off ? 'disabled' : '')}</div>`;
  }
  function userPanel() {
    const who = Cloud.user;
    return `<p class="who">目前帳號<br><strong>${esc(who.email || '')}</strong></p>
      <p class="notice" id="sync-status" role="status">${statusLine()}</p>
      ${Cloud.isPrivate() ? '' : '<p>共用電腦：離開前請等到「已同步」，按「登出」，再關閉分頁。這裡的登出不會登出瀏覽器裡的 Google 帳號，共用電腦請另外登出 Google。</p>'}
      <div class="actions">${button('sync', '立即同步', 'button')}${Cloud.phase === 'ready' && signedIn() ? button('export', '下載帳號備份') : ''}${button('sign-out', '登出')}</div>`;
  }
  function deniedPanel() {
    return `<h2>此帳號尚未啟用同步</h2>
      <p>目前帳號：<strong>${esc(Cloud.user.email || '')}</strong></p>
      <p>這個網站只開放站主的帳號同步。你仍可用訪客身分練習全部題目，紀錄存在這台裝置，沒有上傳。</p>
      <details class="guide"><summary>我是站主</summary><p>在 Firebase Console 的 Firestore 建立文件 <code>ipasOwners/${esc(Cloud.user.uid)}</code>，欄位 <code>enabled</code>（boolean）設為 <code>true</code>，再按「重新確認」。</p></details>
      <div class="actions">${button('recheck', '重新確認', 'button')}${button('sign-out', '登出')}</div>`;
  }
  function importPanel() {
    if (!signedIn() || Cloud.phase !== 'ready') return '';
    if (!pending) return receipts ? `<h2>訪客紀錄</h2><p>這台沒有尚未匯入的訪客紀錄。</p>` : '';
    const s = C.summary(pending.items);
    return `<h2>${pending.from === 'file' ? '備份檔的紀錄' : '這台裝置的訪客紀錄'}</h2>
      <p>尚未匯入：${count(s)}。${pending.skipped ? `另有 ${pending.skipped} 筆無法辨識，會略過。` : ''}</p>
      <p>雲端目前：${(m => `成績 ${m.results} 關、錯題 ${m.mistakes} 題、待複習 ${m.unsure} 題`)(mine())}。</p>
      <p>${Cloud.isPrivate() ? '' : '這是共用電腦，紀錄可能是別人的，確定是自己的再合併。'}合併時最高分取較高的，同一題的錯誤次數取較高的，待複習取聯集。訪客原檔會保留，同一份紀錄不會重複匯入。</p>
      <div class="actions">${button('import', '合併這台的紀錄', Cloud.isPrivate() ? 'button' : 'secondary')}${button('skip-import', '只使用雲端', Cloud.isPrivate() ? 'secondary' : 'button')}${button('later-import', '取消')}</div>`;
  }
  function choicePanel() {
    if (!signedIn()) return '';
    const letter = v => v === null ? '未答' : letters[v];
    const clashes = Store.clashes().map(c => `<section class="notice"><strong>${titleOf(c.levelId)}：同一輪在兩台選了不同答案</strong>
        <ul>${c.slots.map(s => `<li>第 ${s.i + 1} 題：這台 ${letter(s.mine)}，雲端 ${letter(s.cloud)}</li>`).join('')}</ul>
        <p>沒選的版本會存進歷史紀錄。${c.finished ? '選雲端版本會回到作答中。' : ''}</p>
        <div class="actions">${button('clash', '用這台的答案', 'secondary', `data-id="${esc(c.attemptId)}" data-mine="1"`)}${button('clash', '用雲端的答案', 'secondary', `data-id="${esc(c.attemptId)}"`)}</div></section>`).join('');
    const late = Store.getLate();
    return clashes + (late.length ? `<section class="notice"><strong>這台有 ${new Set(late.map(i => i.q)).size} 題較早的錯題或標記</strong>
        <p>錯題本已在另一台清空，無法判斷這些題目是清空前或清空後作答的。</p>
        <div class="actions">${button('late', '加回錯題本', 'secondary', 'data-keep="1"')}${button('late', '不要保留')}</div></section>` : '');
  }
  async function page() {
    if (Cloud.phase === 'idle') Cloud.boot();
    const top = !Cloud.configured ? '<p class="notice">雲端同步尚未設定，目前以訪客模式使用，紀錄只存在這台裝置。</p>'
      : Cloud.phase === 'denied' ? deniedPanel() : Cloud.user ? userPanel() : signInPanel();
    return `<article class="inner narrow">${back('#home', '首頁')}
      <section class="panel mission-panel account"><span class="pill">${signedIn() ? '帳號紀錄' : '訪客紀錄'}</span><h1>我的紀錄</h1>
        ${message ? `<p class="notice" role="status">${esc(message)}</p>` : ''}
        ${choicePanel()}${top}${importPanel()}
        <h2>作答歷史</h2><p>依日期和科目查看每一輪，重新檢討答錯的題目。</p>
        <div class="actions"><a class="secondary" href="#history">查看作答歷史 →</a></div>
        <h2>備份</h2><p>下載這台裝置的訪客紀錄。${signedIn() ? '也可以把訪客備份檔匯入目前帳號。' : '登入後可以把備份檔匯入帳號。'}</p>
        <div class="actions">${button('backup', '下載訪客備份')}${signedIn() && Cloud.phase === 'ready' ? '<label class="secondary file">匯入備份檔<input type="file" accept="application/json,.json" data-account-file></label>' : ''}</div>
      </section></article>`;
  }

  function rivalPage(levelId, home) {
    return `<article class="inner narrow">${back(home, '返回')}<section class="panel mission-panel"><h1>選擇要繼續的一輪</h1>
      <p>${titleOf(levelId)}在不同裝置各開了一輪。沒選的那一輪會停止，已經記錄的錯題不受影響。</p>
      <div class="review">${Store.rivals(levelId).map(a => `<p class="notice"><span>${clock(a.started) || '較早的紀錄'} 開始・已答 ${a.answers.filter(x => x !== null).length} / ${a.picks.length} 題</span>${button('rival', '繼續這一輪', 'secondary', `data-id="${esc(a.attemptId)}" data-level="${esc(levelId)}"`)}</p>`).join('')}</div>
    </section></article>`;
  }

  // ---------- 歷史 ----------
  const filter = { vol: '', from: '', to: '' };
  let list = { items: [], after: null, key: '' };
  const day = (text, plus = 0) => text ? Date.parse(text + 'T00:00:00+08:00') + plus * 86400000 : 0;
  const match = a => (!filter.vol || (filter.vol === 'mistakes' ? a.levelId === 'mistakes' : a.levelId.startsWith(filter.vol)))
    && (!filter.from || a.doneAt >= day(filter.from)) && (!filter.to || a.doneAt < day(filter.to, 1));
  const guestRounds = () => C.guestItems({ history: Store.readGuest('history', []), ...Object.fromEntries(Object.entries(Store.guestData()).filter(([k]) => k.endsWith(':result'))) }).items
    .filter((it, i, all) => all.findIndex(x => x.attemptId === it.attemptId) === i)
    .map(it => ({ attemptId: it.attemptId, levelId: it.levelId, status: 'done', ...it.result, doneAt: it.result.at })).sort((a, b) => b.doneAt - a.doneAt);
  async function loadMore(reset) {
    if (reset) list = { items: [], after: null, key: JSON.stringify(filter) + Store.mode, error: '' };
    if (!signedIn()) { list.items = guestRounds(); return; }
    const byId = new Map(list.items.map(a => [a.attemptId, a]));
    try {
      if (Cloud.phase !== 'ready') throw new Error('offline');
      const want = [...byId.values()].filter(match).length + 20;
      do {
        const got = await Cloud.history({ from: day(filter.from), to: day(filter.to, 1), after: list.after });
        for (const a of got.items) byId.set(a.attemptId, a);
        list.after = got.after;
      } while (list.after && [...byId.values()].filter(match).length < want);
    } catch { list.error = '目前連不上雲端，只列出這台剛完成的紀錄。'; }
    for (const a of Store.ended()) if (!list.after || a.doneAt >= Math.min(...[...byId.values()].map(x => x.doneAt))) byId.set(a.attemptId, a);
    list.items = [...byId.values()].sort((a, b) => b.doneAt - a.doneAt);
  }
  async function historyPage(id) {
    await loadGlossary().catch(() => {});                              // 名詞練習的標題；載不到就只顯示「名詞練習」
    if (id) return detailPage(id);
    await loadMore(true);
    return historyList();
  }
  function historyList() {
    const shown = list.items.filter(match);
    const option = (v, t) => `<option value="${v}" ${filter.vol === v ? 'selected' : ''}>${t}</option>`;
    return `<article class="inner narrow">${back('#account', '我的紀錄')}<section class="panel mission-panel"><span class="pill">${signedIn() ? '帳號紀錄' : '訪客紀錄'}</span><h1>作答歷史</h1>
      <div class="plan-fields" data-history-filter><label>科目<select name="vol">${option('', '全部')}${Object.values(books).map(b => option(b.id, `${b.short}・${b.title}`)).join('')}${option('term-', '名詞練習')}${option('mistakes', '錯題練習')}</select></label>
        <label>從<input type="date" name="from" value="${filter.from}"></label><label>到<input type="date" name="to" value="${filter.to}"></label></div>
      ${list.error ? `<p class="notice">${list.error}</p>` : ''}
      ${shown.length ? shown.map(a => `<a class="mission-link" href="#history/${esc(a.attemptId)}"><span><strong>${titleOf(a.levelId)}</strong><small>${clock(a.doneAt) || '較早的紀錄'}${a.status === 'copy' ? '・未採用的版本' : a.timedOut ? '・時間到自動交卷' : ''}</small></span><span class="state">${scoreOf(a) || '→'}</span></a>`).join('') : '<p class="notice">這個範圍沒有紀錄。</p>'}
      ${list.after ? `<div class="actions">${button('more', '載入更早的紀錄')}</div>` : ''}
      <p class="muted">完成的每一輪從這一版開始保留。更早的作答只有每關最近一次的結果。</p></section></article>`;
  }
  async function detailPage(id) {
    let a = (signedIn() ? [...Store.ended(), ...list.items] : guestRounds()).find(x => x.attemptId === id);
    if (!a && signedIn() && /^[A-Za-z0-9_-]{6,80}$/.test(id) && Cloud.phase === 'ready') a = await Cloud.attempt(id).catch(() => null);
    if (!a || !a.picks) return `<article class="inner narrow">${back('#history', '作答歷史')}<section class="panel"><h1>找不到這筆紀錄</h1></section></article>`;
    await Promise.all([...new Set(a.picks.map(volOf))].filter(v => books[v]).map(loadBook));
    const review = reviewList(a), gone = a.picks.filter(q => !byId(q)).length;
    return `<article class="inner narrow">${back('#history', '作答歷史')}<section class="panel results"><span class="pill">${titleOf(a.levelId)}</span>
      <h1>${clock(a.doneAt) || '較早的紀錄'}</h1><p class="score">${scoreOf(a) || '未採用的版本'}</p>
      ${a.seconds === undefined ? '' : `<p class="muted">用時 ${formatTime(a.seconds)}${a.timedOut ? '，時間到自動交卷' : ''}</p>`}
      ${gone ? `<p class="notice">有 ${gone} 題已下架，無法顯示。</p>` : ''}
      ${review ? `<section class="review"><h2>檢討答錯的題目</h2>${review}</section>` : '<p class="notice">沒有答錯的題目。</p>'}</section></article>`;
  }

  // ---------- 匯入與備份 ----------
  async function findGuest(ask) {
    pending = null;
    if (!signedIn() || Cloud.phase !== 'ready') return;
    const uid = Cloud.user.uid, data = Store.guestData();
    if (!C.guestItems(data).items.length) { receipts = []; return; }
    const importId = Store.guestId();
    const got = await Cloud.receipt(importId).catch(() => null);
    if (!got || Cloud.user?.uid !== uid) return;                       // 讀不到收據就先不問，不能猜
    receipts = got;
    const { items, skipped } = C.guestItems(data, got);
    if (!items.some(i => !['plan', 'legacy'].includes(i.kind)) && !items.some(i => i.kind === 'legacy')) return;
    const mark = C.hash(JSON.stringify(items.map(i => i.sig)));
    const skipped1 = Store.raw.get('local', skipKey(uid)) === mark || Store.raw.get('session', skipKey(uid)) === mark;
    pending = { importId, items, skipped, from: 'device', mark, auto: ask && Cloud.isPrivate() && !skipped1 };
  }
  function runImport() {
    const before = mine(), s = C.summary(pending.items);
    Store.importItems(pending.importId, pending.items);
    const after = mine();
    message = `已合併 ${count(s)}。合併前：成績 ${before.results} 關、錯題 ${before.mistakes} 題、待複習 ${before.unsure} 題；合併後：成績 ${after.results} 關、錯題 ${after.mistakes} 題、待複習 ${after.unsure} 題。`;
    if (pending.from === 'device') receipts = [...(receipts || []), ...pending.items.map(i => i.sig)];
    pending = null;
  }
  function download(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  async function readFile(file) {
    try {
      if (file.size > 20e6) throw new Error('size');
      const d = JSON.parse(await file.text());
      if (d?.app !== 'ipas-guest' || !d.data || !/^[A-Za-z0-9_-]{6,80}$/.test(d.guestId)) throw new Error('format');
      const got = await Cloud.receipt(d.guestId);
      const { items, skipped } = C.guestItems(d.data, got);
      if (items.length) { pending = { importId: d.guestId, items, skipped, from: 'file' }; message = ''; } else message = '這份備份已經匯入過，沒有新的紀錄。';
    } catch (e) { message = e.code ? '目前連不上雲端，請稍後再匯入。' : '這不是 iPas 訪客備份檔，沒有匯入任何資料。'; }
    redraw();
  }

  // ---------- 操作 ----------
  const onAccount = () => location.hash.startsWith('#account');
  const redraw = () => { drawStatus(); if (onAccount()) render(); };
  const actions = {
    'sign-in': () => { message = ''; Cloud.signIn(); },          // 直接在點擊事件裡開視窗
    'retry-sdk': () => location.reload(),                       // 載入失敗的模組要重新整理才會再抓一次
    async 'sign-out'() {
      const n = await Cloud.signOut(false);
      if (n && confirm(`還有 ${n} 筆紀錄沒有上傳成功。\n\n按「取消」留在這裡，等同步完成再登出。\n按「確定」捨棄這些紀錄並登出，無法復原。`)) await Cloud.signOut(true);
    },
    sync() { Cloud.syncNow(); drawStatus(); },
    recheck: () => Cloud.recheck(),
    guest() { Cloud.holdGuest = true; Store.setMode('guest'); },
    enter() { Cloud.holdGuest = false; Store.setMode('user'); findGuest(true).then(redraw); },
    leave() { Store.release(); location.hash = location.hash.replace(/\/quiz$/, ''); },
    'reload-round'() { Store.release(); render('.stem'); },
    refresh() { remoteNews = false; drawBar(); render(); },
    dismiss(b) { Cloud.notices.splice(Number(b.dataset.i), 1); drawBar(); },
    import() { runImport(); redraw(); },
    'skip-import'() {
      if (pending.from === 'device') Store.raw.set(Cloud.isPrivate() ? 'local' : 'session', skipKey(Cloud.user.uid), pending.mark);
      pending = null; message = '這台的訪客紀錄沒有匯入，仍保留在這台裝置。'; redraw();
    },
    'later-import'() { pending = null; message = ''; redraw(); },
    clash(b) { Store.resolveClash(b.dataset.id, !!b.dataset.mine); redraw(); },
    late(b) { Store.resolveLate(!!b.dataset.keep); redraw(); },
    rival(b) { Store.choose(b.dataset.level, b.dataset.id); render('route'); },
    async more() { await loadMore(false); if (location.hash === '#history') main.innerHTML = historyList(); },
    backup: () => download(`ipas-訪客備份-${today()}.json`, { app: 'ipas-guest', v: 1, guestId: Store.guestId(), at: Date.now(), data: Store.guestData() }),
    async export() {
      try { download(`ipas-帳號備份-${today()}.json`, { app: 'ipas-account', v: 1, at: Date.now(), docs: await Cloud.exportAll() }); }
      catch { message = '目前連不上雲端，請稍後再下載帳號備份。'; redraw(); }
    },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-account]');
    if (b && !b.disabled) actions[b.dataset.account]?.(b);
  });
  document.addEventListener('change', e => {
    if (e.target.name === 'device') Cloud.setDevice(e.target.value);
    if (e.target.matches?.('[data-account-file]') && e.target.files[0]) readFile(e.target.files[0]);
    if (e.target.closest?.('[data-history-filter]')) { filter[e.target.name] = e.target.value; render(); }
  });

  // ---------- 事件 ----------
  let lastPhase = Cloud.phase, lastBusy = false;
  Cloud.onChange(() => {
    drawStatus();
    const changed = Cloud.phase !== lastPhase, busy = Cloud.busy !== lastBusy;
    lastPhase = Cloud.phase; lastBusy = Cloud.busy;
    if (changed && ['out', 'failed'].includes(Cloud.phase)) {
      pending = receipts = null;
      if (Cloud.phase === 'out') message = '';
      if (Store.mode === 'wait') Store.setMode('guest');
    }
    if (changed && Cloud.phase === 'ready' && signedIn()) findGuest(true).then(redraw);
    if ((changed || busy) && onAccount()) render();
  });
  Store.onChange(what => {
    if (what === 'mode') {
      remoteNews = false; message = '';
      list = { items: [], after: null, key: '' };
      render('route');
      drawStatus();
      return;
    }
    if (what === 'remote' || what === 'ack') {
      updateMistakeCount();
      if (what === 'remote' && signedIn()) {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(() => {
          const quiz = /\/quiz$/.test(location.hash), { special, world } = route();
          if (quiz || !signedIn()) return;
          if (world === 'terms') refreshTerms();                                                       // 搜尋和閱讀位置不動，只更新標記
          else if (!special || special === 'account') render(); else { remoteNews = true; drawBar(); }   // 展開中的檢討不打斷
        }, 250);
      }
    }
    drawStatus();
  });
  window.addEventListener('hashchange', () => { remoteNews = false; if (!onAccount()) message = ''; drawBar(); });
  // 登出後按上一頁、從瀏覽器的頁面快取回來：重新畫一次，不留前一個人的內容
  window.addEventListener('pageshow', e => { if (e.persisted) { render('route'); drawStatus(); } });

  if (Cloud.hinted()) { Store.setMode('wait'); setTimeout(() => Cloud.boot(), 0); }
  document.addEventListener('DOMContentLoaded', drawStatus);
  return { page, historyPage, rivalPage, waitPage };
})();
