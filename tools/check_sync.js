// 合併、去重、時間、帳號切換的測試，不需要 Firebase。執行：node tools/check_sync.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const C = require('../site/sync-core.js');

const site = path.join(__dirname, '..', 'site');
const plain = x => JSON.parse(JSON.stringify(x));
const Q = n => 'SIM-L11101-' + String(n).padStart(3, '0');
const picks = n => Array.from({ length: n }, (_, i) => Q(i + 1));
function cloud() {
  const docs = new Map();
  return {
    docs, get: p => docs.get(p) || null,
    send(op) {
      op = plain(op);
      const declared = new Set(C.pathsOf(op));
      const out = C.reduce(op, p => { assert(declared.has(p), '交易沒有先讀 ' + p); return docs.get(p) || null; });
      for (const [p, d] of Object.entries(out.writes)) {
        assert.equal(d.version, (docs.get(p)?.version || 0) + 1, p);
        assert.deepEqual(plain(C.cleanDoc(p, d)), plain(d), '整理後不該變樣 ' + p);
        docs.set(p, plain(d));
      }
      return out;
    },
  };
}
// 一台裝置：真正的 store.js，接到模擬雲端
function device(server, { uid = 'owner', isPrivate = true, storage = new Map(), session = new Map(), clock = 1_800_000_000_000 } = {}) {
  const wrap = m => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } });
  const time = { now: clock };
  const ctx = vm.createContext({ window: { crypto: require('node:crypto').webcrypto }, localStorage: wrap(storage), sessionStorage: wrap(session), console, setTimeout: f => { f(); return 0; }, clearTimeout() {},
    Date: class extends Date { static now() { return time.now; } } });
  ctx.window.window = ctx.window;
  for (const f of ['sync-core.js', 'store.js']) vm.runInContext(fs.readFileSync(path.join(site, f), 'utf8') + (f === 'store.js' ? '\nwindow.Store = Store;' : ''), ctx);
  const S = ctx.window.Store;
  const d = { S, storage, session, time, events: [] };
  S.onChange(w => d.events.push(w));
  d.login = (id = uid) => { S.open(id, isPrivate); S.setGranted(); S.setMode('user'); d.pull(); };
  d.pull = () => {
    const all = Object.fromEntries([...server.docs].map(([p, x]) => [p, plain(x)]));
    for (const prefix of ['root', 'levels/', 'review/', 'settings/']) S.remote(prefix, Object.fromEntries(Object.entries(all).filter(([p]) => p.startsWith(prefix))));
    S.remote('attempts/', Object.fromEntries(Object.entries(all).filter(([p, x]) => p.startsWith('attempts/') && x.status === 'active')));
  };
  d.flush = ({ loseAck = false } = {}) => {
    for (;;) {
      const stuck = new Set(S.account.queue.filter(o => o.stuck).map(o => o.attemptId));
      const op = S.account.queue.find(o => !stuck.has(o.attemptId));
      if (!op) return;
      op.sent = true;
      const out = server.send(op);
      if (loseAck) return;
      if (out.clash.length) S.stick(op, [...out.clash], server.get('attempts/' + op.attemptId)); else S.ack(op, out);
    }
  };
  d.sync = () => { d.flush(); d.pull(); };
  d.answer = (level, i, pick, right, exam = false) => {
    const r = S.read(level + ':draft', null);
    r.answers[i] = pick; r.index = i;
    if (!exam) r.logged[i] = true;
    S.progress(level, r, exam ? null : { i, q: r.picks[i], wrong: pick !== right, pick });
  };
  d.start = (level, n = 7) => S.start(level, { picks: picks(n), index: 0, answers: [], removed: [] });
  d.finish = (level, right, extra = {}) => S.finish(level, S.read(level + ':draft', null), { right, at: S.now(), timedOut: false, ...extra });
  return d;
}
const R0 = n => Array(n).fill(0);
const tests = {
  '換機續答、選項 A、刪除選項與同一份結果'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login();
    a.start('L12-N28');
    for (const [i, p] of [[0, 0], [1, 1]]) a.answer('L12-N28', i, p, 0);
    const r = a.S.read('L12-N28:draft'); r.index = 2; r.removed[2] = 3; a.S.progress('L12-N28', r);
    a.S.flag(Q(3), true);
    a.sync(); b.pull();
    const got = plain(b.S.read('L12-N28:draft'));
    assert.equal(got.index, 2); assert.equal(got.removed[2], 3); assert.equal(got.answers[0], 0); assert.equal(got.answers[2], null);
    assert.deepEqual(plain(b.S.read('mistakes')), { [Q(2)]: 1 });
    for (const i of [2, 3, 4, 5]) b.answer('L12-N28', i, 0, 0);
    b.answer('L12-N28', 6, 2, 0);
    b.finish('L12-N28', R0(7)); b.sync(); a.pull(); a.S.release();
    assert.equal(a.S.read('L12-N28:result').best, 5);
    assert.equal(a.S.read('L12-N28:draft', null), null);
    assert.deepEqual(plain(a.S.read('L12-N28:result')), plain(b.S.read('L12-N28:result')));
    assert.deepEqual(plain(a.S.read('mistakes')), { [Q(2)]: 1, [Q(7)]: 1 });
    assert.equal(a.S.read('unsure')[Q(3)], true, '答對不能清掉待複習');
  },
  '回應遺失後重送，不重複記錯也不重複結算'() {
    const s = cloud(), a = device(s);
    a.login(); a.start('L11-ch01');
    a.answer('L11-ch01', 0, 1, 0);
    a.flush({ loseAck: true });
    a.answer('L11-ch01', 1, 1, 0);
    a.flush(); a.pull();
    assert.deepEqual(plain(a.S.read('mistakes')), { [Q(1)]: 1, [Q(2)]: 1 });
    a.finish('L11-ch01', R0(7));
    const before = s.docs.get('root');
    a.flush({ loseAck: true }); a.flush();
    assert.equal(s.docs.get('root'), before);
    assert.equal([...s.docs].filter(([p, d]) => p.startsWith('attempts/') && d.status === 'done').length, 1);
    assert.equal(s.get('review/' + Q(1)).tot, 1); assert.equal(s.get('review/' + Q(7)).tot, 1);
  },
  '上傳途中又答題，只清掉已確認的'() {
    const s = cloud(), a = device(s);
    a.login(); a.start('L11-ch01'); a.flush();
    a.answer('L11-ch01', 0, 1, 0);
    const op = a.S.account.queue[0]; op.sent = true;
    const out = s.send(op);
    a.answer('L11-ch01', 1, 1, 0);
    a.S.ack(op, out);
    assert.equal(a.S.account.queue.length, 1);
    a.flush(); a.pull();
    assert.deepEqual(plain(s.get('attempts/' + a.S.read('L11-ch01:draft').attemptId).answers.slice(0, 2)), [1, 1]);
    assert.equal(a.S.stale, null);
  },
  '離線關閉再重開後補傳；兩個分頁各自的佇列都不漏'() {
    const s = cloud(), disk = new Map(), a = device(s, { storage: disk });
    a.login(); a.sync(); a.start('L11-ch01'); a.answer('L11-ch01', 0, 1, 0);
    const tab = device(s, { storage: disk });                    // 第一個分頁已關閉：接手佇列
    tab.login();
    assert.equal(tab.S.read('L11-ch01:draft').answers[0], 1);
    tab.S.flag(Q(9), true);
    tab.sync();
    assert.equal(s.get('review/' + Q(1)).tot, 1); assert.equal(s.get('review/' + Q(9)).unsure, true);
    assert.equal(tab.S.unsent(), 0);
  },
  '同一輪兩台選不同答案：不覆寫，選擇後兩份都留著'() {
    for (const useMine of [true, false]) {
      const s = cloud(), a = device(s), b = device(s);
      a.login(); b.login(); a.start('L11-exam-115-1', 50); a.sync(); b.pull();
      a.answer('L11-exam-115-1', 3, 0, 0, true); b.answer('L11-exam-115-1', 3, 2, 0, true); b.answer('L11-exam-115-1', 4, 1, 0, true);
      a.sync(); b.flush();
      assert.deepEqual(plain(b.S.clashes()[0].slots), [{ i: 3, mine: 2, cloud: 0 }]);
      assert.equal(s.get('attempts/' + b.S.clashes()[0].attemptId).answers[3], 0, '選擇前不能覆寫');
      b.S.resolveClash(b.S.clashes()[0].attemptId, useMine);
      b.sync(); a.pull();
      assert.equal(b.S.clashes().length, 0);
      const live = [...s.docs.values()].find(d => d.status === 'active'), copy = [...s.docs.values()].find(d => d.status === 'copy');
      assert.equal(live.answers[3], useMine ? 2 : 0); assert.equal(live.answers[4], 1); assert.equal(copy.answers[3], useMine ? 0 : 2);
    }
  },
  '不同題各答一題可以直接合併'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login(); a.start('L11-exam-115-1', 50); a.sync(); b.pull();
    a.answer('L11-exam-115-1', 1, 1, 0, true); b.answer('L11-exam-115-1', 2, 2, 0, true);
    a.sync(); b.sync(); a.pull();
    assert.deepEqual(plain([...s.docs.values()].find(d => d.status === 'active').answers.slice(0, 3)), [null, 1, 2]);
    assert.equal(b.S.clashes().length, 0);
  },
  '兩台同時交卷只入帳一次；不同答案另存'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login(); a.start('L11-exam-115-1', 50);
    const r = a.S.read('L11-exam-115-1:draft'); r.pending = { [Q(5)]: true }; a.S.progress('L11-exam-115-1', r);
    a.answer('L11-exam-115-1', 0, 0, 0, true); a.sync(); b.pull();
    assert.deepEqual(plain(b.S.read('unsure')), {}, '交卷前不公開標記');
    b.answer('L11-exam-115-1', 1, 0, 0, true);
    a.finish('L11-exam-115-1', R0(50), { seconds: 10 }); b.finish('L11-exam-115-1', R0(50), { seconds: 12 });
    a.sync(); b.sync(); a.pull();
    const done = [...s.docs.values()].filter(d => d.status === 'done');
    assert.equal(done.length, 1); assert.equal(done[0].score, 1); assert.equal(done[0].seconds, 10);
    assert.equal([...s.docs.values()].filter(d => d.status === 'copy').length, 1);
    assert.equal(Math.max(...[...s.docs].filter(([p]) => p.startsWith('review/')).map(([, d]) => d.tot)), 1);
    assert.equal(a.S.read('unsure')[Q(5)], true);
    assert.equal(b.S.read('L11-exam-115-1:draft', null), null, '不能復活');
  },
  '兩輪不同成績：最高分和最近一次分開'() {
    const s = cloud(), a = device(s), b = device(s, { clock: 1_800_000_100_000 });
    a.login(); b.login();
    a.start('L11-ch01'); b.start('L11-ch01');
    for (let i = 0; i < 7; i++) { a.answer('L11-ch01', i, 0, 0); b.answer('L11-ch01', i, i < 3 ? 0 : 1, 0); }
    b.finish('L11-ch01', R0(7)); a.finish('L11-ch01', R0(7));
    b.sync(); a.sync(); b.pull();
    const r = b.S.read('L11-ch01:result');
    assert.equal(r.best, 7); assert.equal(r.score, 3);
    assert.equal([...s.docs.values()].filter(d => d.status === 'done').length, 2);
  },
  '兩台各開一輪：列出兩輪給本人選'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login(); a.start('L11-ch01'); b.start('L11-ch01');
    a.sync(); b.sync(); b.S.release();
    const two = b.S.rivals('L11-ch01');
    assert.equal(two.length, 2);
    b.S.choose('L11-ch01', two[1].attemptId); b.sync(); a.pull();
    assert.equal(b.S.rivals('L11-ch01').length, 0);
    assert.equal(b.S.read('L11-ch01:draft').attemptId, two[1].attemptId);
  },
  '作答中不會被遠端更新換題'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login(); a.start('L11-exam-115-1', 50); a.sync(); b.pull(); b.S.hold('L11-exam-115-1');
    a.answer('L11-exam-115-1', 9, 1, 0, true); a.sync(); b.pull();
    assert.equal(b.S.read('L11-exam-115-1:draft').index, 0); assert.equal(b.S.stale, 'changed');
    a.finish('L11-exam-115-1', R0(50)); a.sync(); b.pull();
    assert.equal(b.S.stale, 'ended');
    b.S.release(); assert.equal(b.S.read('L11-exam-115-1:draft', null), null);
  },
  '兩台獨立答錯會累計；答對只移除看得到的錯誤'() {
    const s = cloud(), a = device(s), b = device(s);
    a.login(); b.login(); a.start('L11-ch01'); b.start('L11-ch02');
    a.answer('L11-ch01', 0, 1, 0); b.answer('L11-ch02', 0, 2, 0);
    a.sync(); b.sync(); a.pull();
    assert.equal(a.S.read('mistakes')[Q(1)], 2);
    a.start('mistakes', 1); a.answer('mistakes', 0, 0, 0);          // a 離線答對
    b.start('L11-ch03'); b.answer('L11-ch03', 0, 3, 0); b.sync();   // b 又答錯一次
    a.sync();
    assert.equal(a.S.read('mistakes')[Q(1)], 1);
  },
  '清空後：舊裝置的舊錯題不復活，由本人決定；新作答有效'() {
    for (const keep of [false, true]) {
      const s = cloud(), phone = device(s), old = device(s);
      phone.login(); old.login();
      phone.start('L11-ch01'); phone.answer('L11-ch01', 0, 1, 0); phone.sync(); old.pull();
      old.start('L11-ch02'); old.answer('L11-ch02', 1, 1, 0); old.S.flag(Q(4), true);
      phone.S.clearReview(); phone.sync();
      phone.answer('L11-ch01', 2, 1, 0); phone.sync();
      old.sync(); phone.pull();
      assert.deepEqual(plain(old.S.read('mistakes')), { [Q(3)]: 1 }); assert.deepEqual(plain(phone.S.read('unsure')), {});
      assert.equal(old.S.getLate().length, 2);
      old.S.resolveLate(keep); old.sync();
      assert.deepEqual(plain(old.S.read('mistakes')), keep ? { [Q(2)]: 1, [Q(3)]: 1 } : { [Q(3)]: 1 });
      assert.deepEqual(plain(old.S.read('unsure')), keep ? { [Q(4)]: true } : {});
      assert.equal(s.get('root').clear, 1);
    }
  },
  '首次匯入：舊格式、重複匯入、中斷再試、空白裝置'() {
    const s = cloud(), g = device(s);
    const put = (k, v) => g.storage.set('ipas:' + k, JSON.stringify(v));
    const old = { score: 4, total: 7, best: 6, answers: [0, 1, 0, 0, 0, 2], picks: picks(7), at: 1_700_000_000_000, timedOut: false };
    put('L11-ch01:result', old); put('L12-N28:draft', { picks: picks(7), index: 2, answers: [0, null, 1], removed: [], started: 1_700_000_000_001, logged: [true] });
    put('mistakes', { [Q(1)]: 3, 壞掉: 1 }); put('lastWrong', { [Q(1)]: 0 }); put('unsure', { [Q(2)]: true });
    put('before116:L11', { done: true, badge: false }); put('studyPlan', { round: 1, days: 3, scope: 'L11' }); put('L99-x:result', { nope: 1 });
    const file = plain([...g.storage]);
    const importOnce = () => {
      const { items, skipped } = C.guestItems(plain(g.S.guestData()), s.get('imports/' + g.S.guestId())?.sigs);
      assert.equal(skipped, 2);
      g.S.importItems(g.S.guestId(), items);
      return items.length;
    };
    g.login(); assert(importOnce() > 0);
    g.flush({ loseAck: true }); g.sync();
    const read = k => plain(g.S.read(k));
    assert.equal(read('L11-ch01:result').best, 6); assert.equal(read('L11-ch01:result').score, 4);
    assert.equal(read('L12-N28:draft').answers[0], 0); assert.equal(read('L12-N28:draft').started, 1_700_000_000_001);
    assert.deepEqual(read('mistakes'), { [Q(1)]: 3 }); assert.equal(read('lastWrong')[Q(1)], 0);
    assert.equal(read('before116:L11').done, true); assert.equal(read('studyPlan').round, 1);
    assert.equal(importOnce(), 0);
    g.S.clearReview(); g.sync(); assert.equal(importOnce(), 0); g.sync();
    assert.deepEqual(read('mistakes'), {}, '同一份備份再匯入不能復活已清空的錯題');
    for (const [k, v] of file) assert.equal(g.storage.get(k), v, '訪客原檔不變');
    const empty = device(s); empty.login(); empty.sync();
    assert.equal(empty.S.read('L11-ch01:result').best, 6); assert.equal(C.guestItems(plain(empty.S.guestData())).items.length, 0);
  },
  '離線時用錯的時鐘開始試卷，校正後剩餘時間不變'() {
    const s = cloud(), a = device(s, { clock: 1_800_000_000_000 - 600_000 });
    a.login(); a.start('L11-exam-115-1', 50);
    a.time.now += 60_000;
    const used = () => a.S.now() - a.S.read('L11-exam-115-1:draft').started;
    assert.equal(used(), 60_000);
    a.S.setClock(600_000);
    assert.equal(used(), 60_000);
    a.sync();
    assert.equal(a.S.read('L11-exam-115-1:draft').started, 1_800_000_000_000);
    const b = device(s, { clock: 1_800_000_060_000 }); b.login();
    assert.equal(b.S.now() - b.S.read('L11-exam-115-1:draft').started, 60_000, '換機倒數不重置');
  },
  '登出與換帳號：不留內容，訪客資料不動'() {
    const s = cloud(), a = device(s);
    a.storage.set('ipas:mistakes', JSON.stringify({ [Q(8)]: 1 })); a.storage.set('other-project', 'keep');
    a.login(); a.start('L11-ch01'); a.answer('L11-ch01', 0, 1, 0);
    assert.equal(a.S.read('mistakes')[Q(8)], undefined);
    assert.equal(a.S.unsent(), 1);
    a.S.setMode('guest'); a.S.close(true);
    assert(![...a.storage.keys()].some(k => k.startsWith('ipas-u:')));
    assert.deepEqual(plain(a.S.read('mistakes')), { [Q(8)]: 1 }); assert.equal(a.storage.get('other-project'), 'keep');
    const other = cloud(), b = device(other, { storage: a.storage }); b.login('someone');
    assert.deepEqual(plain(b.S.read('mistakes')), {});
  },
  '共用電腦：本機硬碟不留帳號資料'() {
    const s = cloud(), a = device(s, { isPrivate: false });
    a.login(); a.start('L11-ch01'); a.answer('L11-ch01', 0, 1, 0);
    assert.equal([...a.storage.keys()].filter(k => k.startsWith('ipas-u:')).length, 0);
    assert([...a.session.keys()].some(k => k.startsWith('ipas-u:owner:q:')));
  },
  '更新前就開始的訪客草稿：完成後有歷史，匯入只算一輪'() {
    const s = cloud(), g = device(s);
    g.storage.set('ipas:L11-ch01:draft', JSON.stringify({ picks: picks(7), index: 6, answers: [0, 0, 0, 0, 0, 0, 1], removed: [], started: 1_700_000_000_000, logged: Array(7).fill(true) }));
    const before = C.guestItems(plain(g.S.guestData())).items[0].attemptId;
    g.finish('L11-ch01', R0(7));
    const { items, skipped } = C.guestItems(plain(g.S.guestData()));
    assert.equal(skipped, 0); assert.equal(items[0].attemptId, before); assert.equal(C.summary(items).results, 1);
    g.login(); g.S.importItems(g.S.guestId(), items); g.sync();
    assert.equal([...s.docs.keys()].filter(p => p.startsWith('attempts/')).length, 1); assert.equal(g.S.read('L11-ch01:result').best, 6);
  },
  '名詞標記：兩台各標各的會合併，訪客標記可匯入，練習一輪'() {
    const s = cloud(), a = device(s), b = device(s);
    a.S.term('005', true); a.S.term('007', true); a.S.term('007', false);
    assert.deepEqual(plain(a.S.read('terms', [])), ['005']);
    const { items } = C.guestItems(plain(a.S.guestData()));
    assert.equal(C.summary(items).terms, 1);
    a.login(); b.login();
    assert.deepEqual(plain(a.S.read('terms', [])), [], '匯入前不混入訪客標記');
    a.S.importItems(a.S.guestId(), items); a.sync(); b.pull();
    a.S.term('010', true); b.S.term('001', true); b.S.term('005', false);
    a.flush(); b.flush(); a.pull(); b.pull();
    assert.deepEqual(plain(a.S.read('terms', [])), ['001', '010']);
    assert.deepEqual(plain(b.S.read('terms', [])), ['001', '010']);
    assert.deepEqual(C.cleanDoc('settings/terms', { known: ['002', '<b>', '002', 3, '001'] }).known, ['001', '002']);
    a.S.start('term-081', { picks: picks(7), index: 0, answers: [], removed: [] });
    a.finish('term-081', R0(7)); a.sync(); b.pull();
    assert.equal(b.S.read('term-081:result').total, 7);
  },
  '壞資料與讀書計畫'() {
    assert.equal(C.cleanDoc('levels/L11-ch01', { picks: ['<img src=x>'], score: 1 }), null);
    assert.equal(C.cleanDoc('levels/<b>', { picks: picks(1), score: 1 }), null);
    const s = cloud();
    const plan = (round, at) => s.send({ id: 'x' + at, type: 'plan', value: { year: 2027, round, days: 5, scope: 'both', at } });
    plan(2, 200); plan(1, 100);
    assert.equal(s.get('settings/studyPlan').round, 2, '較早的選擇晚到，不蓋掉最後的選擇');
  },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log('✓ ' + name); } catch (e) { failed++; console.error('✗ ' + name + '\n', e); }
}
console.log(failed ? `${failed} 項失敗` : `全部 ${Object.keys(tests).length} 項通過`);
process.exitCode = failed ? 1 : 0;
