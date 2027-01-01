// Firestore 規則測試，在 Emulator 裡執行（tools/test_cloud.ps1 會啟動）。用網站真正的 reduce() 產生要寫的文件。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const need = createRequire(process.env.IPAS_TEST_TOOLS + '/package.json');
const C = createRequire(import.meta.url)('../site/sync-core.js');
const { initializeTestEnvironment, assertSucceeds, assertFails } = need('@firebase/rules-unit-testing');
const F = need('firebase/firestore');
F.setLogLevel('silent');

const env = await initializeTestEnvironment({ projectId: 'demo-ipas-rules', firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 } });
const google = { email: 'someone@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const dbOf = (uid, token = google) => env.authenticatedContext(uid, token).firestore();
await env.clearFirestore();
await env.withSecurityRulesDisabled(async c => {
  await F.setDoc(F.doc(c.firestore(), 'ipasOwners/owner'), { enabled: true });
  await F.setDoc(F.doc(c.firestore(), 'ipasOwners/off'), { enabled: false });
});
const own = dbOf('owner');
const at = (db, uid, p) => F.doc(db, 'ipasUsers', uid, ...(p === 'root' ? [] : p.split('/')));
const send = (op, db = own, uid = 'owner') => F.runTransaction(db, async tx => {
  const got = new Map();
  for (const p of C.pathsOf(op)) { const s = await tx.get(at(db, uid, p)); if (s.exists()) got.set(p, C.cleanDoc(p, s.data())); }
  const out = C.reduce(op, p => got.get(p) || null);
  for (const [p, d] of Object.entries(out.writes)) tx.set(at(db, uid, p), { ...d, updatedAt: F.serverTimestamp() });
  return out;
});
const Q = n => 'SIM-L11101-' + String(n).padStart(3, '0');
const picks = n => Array.from({ length: n }, (_, i) => Q(i + 1));
const round = (id, levelId, n, extra = {}) => ({ id: 'op-' + id, type: 'round', levelId, attemptId: id, init: { picks: picks(n), started: 1e12 }, answers: {}, removed: {}, pending: {}, index: 0, events: {}, clear: 0, at: 1e12, ...extra });
const put = (p, d, db = own, uid = 'owner') => F.setDoc(at(db, uid, p), { ...d, updatedAt: F.serverTimestamp() });
let n = 0;
const ok = async (name, p) => { await assertSucceeds(p).catch(e => { throw new Error(name + '：應該允許\n' + e.message); }); n++; };
const no = async (name, p) => { await assertFails(p).catch(e => { throw new Error(name + '：應該拒絕\n' + e.message); }); n++; };

// 身分
await ok('站主第一次讀（沒有資料）', F.getDoc(at(own, 'owner', 'root')));
await ok('站主建立根文件', send({ id: 'h', type: 'hello' }));
for (const [name, db, uid] of [
  ['未登入', env.unauthenticatedContext().firestore(), 'owner'],
  ['未授權 Gmail', dbOf('stranger'), 'stranger'],
  ['授權停用', dbOf('off'), 'off'],
  ['跨 UID', dbOf('stranger'), 'owner'],
  ['站主讀別人', own, 'stranger'],
  ['信箱未驗證', dbOf('owner', { ...google, email_verified: false }), 'owner'],
  ['不是 Google 登入', dbOf('owner', { ...google, firebase: { sign_in_provider: 'password' } }), 'owner'],
]) {
  await no(name + ' 讀', F.getDoc(at(db, uid, 'root')));
  await no(name + ' 列表', F.getDocs(F.collection(db, 'ipasUsers', uid, 'attempts')));
  await no(name + ' 寫', put('root', { schema: 1, clear: 0, version: uid === 'owner' ? 2 : 1 }, db, uid));
  await no(name + ' 寫標記', put('review/' + Q(1), { clear: 0, tot: 1, cut: 0, unsure: false, version: 1 }, db, uid));
}
await no('自寫授權', F.setDoc(F.doc(dbOf('stranger'), 'ipasOwners/stranger'), { enabled: true }));
await no('站主改授權', F.setDoc(F.doc(own, 'ipasOwners/owner'), { enabled: true }));
await no('讀授權文件', F.getDoc(F.doc(own, 'ipasOwners/owner')));
await no('列出授權文件', F.getDocs(F.collection(own, 'ipasOwners')));
await no('列出所有人', F.getDocs(F.collection(own, 'ipasUsers')));
await no('未列出的路徑', put('other/thing', { version: 1 }));
await no('未列出的頂層路徑', F.setDoc(F.doc(own, 'notes/a'), { a: 1 }));

// 網站真正會送的操作
await ok('開始一輪', send(round('attempt-1', 'L12-N28', 7)));
await ok('答錯一題', send(round('attempt-1', 'L12-N28', 7, { answers: { 0: [null, 1] }, events: { 0: { q: Q(1), wrong: true, pick: 1, seen: 0 } } })));
await ok('刪選項、換題', send(round('attempt-1', 'L12-N28', 7, { removed: { 1: [null, 3] }, index: 1 })));
await ok('答對移出', send(round('attempt-1', 'L12-N28', 7, { answers: { 1: [null, 0] }, events: { 1: { q: Q(2), wrong: false, pick: 0, seen: 0 } } })));
await ok('結算', send(round('attempt-1', 'L12-N28', 7, { finish: { right: Array(7).fill(0), at: 1e12 + 5, timedOut: false } })));
await ok('待複習', send({ id: 'f', type: 'flag', q: Q(3), on: true, clear: 0 }));
await ok('讀書計畫', send({ id: 'p', type: 'plan', value: { year: 2027, round: 1, days: 5, scope: 'both', at: 1e12 } }));
await ok('標記名詞', send({ id: 't1', type: 'term', term: '081', on: true, clear: 0 }));
await ok('再標一個名詞', send({ id: 't2', type: 'term', term: '002', on: true, clear: 0 }));
assert.deepEqual((await F.getDoc(at(own, 'owner', 'settings/terms'))).data().known, ['002', '081']);
await ok('取消到一個都不剩', send({ id: 't3', type: 'term', term: '002', on: false, clear: 0 }).then(() => send({ id: 't4', type: 'term', term: '081', on: false, clear: 0 })));
await ok('標記 200 個名詞', send({ id: 't5', type: 'import', importId: 'guest-terms', clear: 0, items: [{ kind: 'terms', sig: 't:1', ids: Array.from({ length: 200 }, (_, i) => String(i + 1).padStart(3, '0')) }] }));
await ok('名詞練習一輪並結算', send(round('attempt-t', 'term-081', 7, { finish: { right: Array(7).fill(0), at: 1e12 + 6, timedOut: false } })));
await ok('抽題時帶標記的試卷', send(round('attempt-2', 'L11-exam-115-1', 50, { pending: Object.fromEntries(picks(50).map(q => [q, true])) })));
await ok('50 題全錯交卷', send(round('attempt-2', 'L11-exam-115-1', 50, { finish: { right: Array(50).fill(2), at: 1e12 + 9, seconds: 5400, timedOut: true } })));
assert.equal((await F.getDoc(at(own, 'owner', 'review/' + Q(50)))).data().tot, 1);
await ok('不同答案另存', send({ ...round('attempt-2', 'L11-exam-115-1', 50, { answers: { 4: [null, 2] } }), id: 'late-answer' }));
await ok('放棄一輪', send(round('attempt-3', 'L11-ch01', 7, { drop: true })));
await ok('放棄後離線完成仍可保存', send(round('attempt-3', 'L11-ch01', 7, { finish: { right: Array(7).fill(0), at: 1e12 + 9, timedOut: false } })));
const all = C.guestItems({ 'L11-ch02:result': { score: 3, total: 7, best: 5, answers: [0], picks: picks(7), at: 1e12 }, 'L11-ch03:draft': { picks: picks(7), index: 1, answers: [1], removed: [], started: 1e12 },
  mistakes: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [Q(i + 1), 2])), unsure: { [Q(5)]: true }, 'before116:L11': { done: true, badge: true }, studyPlan: { round: 0, days: 1, scope: 'L12' } }).items;
for (const op of C.importOps('guest-device-1', all, 0, 1e12)) await ok('匯入批次', send(op));
await ok('清空', send({ id: 'c', type: 'clear', clear: 0 }));
await ok('清空後的新錯題', send(round('attempt-4', 'L11-ch04', 7, { clear: 1, answers: { 0: [null, 1] }, events: { 0: { q: Q(1), wrong: true, pick: 1, seen: 0 } } })));
await ok('列出進行中', F.getDocs(F.query(F.collection(own, 'ipasUsers/owner/attempts'), F.where('status', '==', 'active'))));
await ok('依日期列出歷史', F.getDocs(F.query(F.collection(own, 'ipasUsers/owner/attempts'), F.orderBy('doneAt', 'desc'), F.where('doneAt', '>=', 1), F.limit(30))));

// 非法資料：每次只改壞一個地方
const data = async p => { const { updatedAt, ...d } = (await F.getDoc(at(own, 'owner', p))).data(); return { ...d, version: d.version + 1 }; };
const bad = async (p, label, patch) => no(`${p} ${label}`, put(p, { ...(await data(p)), ...patch }));
await ok('對照：合法的根文件', put('root', await data('root')));
await bad('root', '多餘欄位', { email: 'x' });
await bad('root', '跳版本', { version: 99 });
await bad('root', '清空版本倒退', { clear: 0 });
await bad('root', '清空版本跳號', { clear: 5 });
await no('偽造更新時間', F.setDoc(at(own, 'owner', 'root'), { ...(await data('root')), updatedAt: F.Timestamp.fromMillis(1) }));
const live = 'attempts/attempt-4';
await ok('對照：合法的作答', put(live, await data(live)));
await bad(live, '換關卡', { levelId: 'L11-ch05' });
await bad(live, '換題目', { picks: picks(8).slice(1) });
await bad(live, '改開始時間', { started: 5 });
await bad(live, '答案超出範圍', { answers: [9, null, null, null, null, null, null] });
await bad(live, '答案長度不符', { answers: [1] });
await bad(live, '標記不在本輪', { pending: { [Q(40)]: true } });
await bad(live, '進行中帶成績', { score: 7 });
await bad(live, '題號含 HTML', { picks: ['<img>'] });
await bad('attempts/attempt-1', '改已完成的一輪', { score: 7 });
await bad('attempts/attempt-1', '復活已完成的一輪', { status: 'active' });
await bad('levels/L12-N28', '降低最高分', { best: 0, score: 0 });
await bad('levels/L12-N28', '分數超過題數', { best: 8, score: 8 });
await no('未知關卡', put('levels/L12-zzz', { ...(await data('levels/L12-N28')), version: 1 }));
await bad('review/' + Q(1), '寫回清空前', { clear: 0 });
await bad('review/' + Q(1), '次數為負', { cut: -1 });
await bad('review/' + Q(1), '型別錯誤', { unsure: 'yes' });
await bad('settings/studyPlan', '天數超出', { days: 9 });
await ok('對照：合法的名詞標記', put('settings/terms', await data('settings/terms')));
await bad('settings/terms', '編號格式錯誤', { known: ['<b>'] });
await bad('settings/terms', '編號重複', { known: ['001', '001'] });
await bad('settings/terms', '不是清單', { known: 'x' });
await bad('settings/terms', '多餘欄位', { note: 'x' });
await no('未知名詞關卡', put('levels/term-1', { ...(await data('levels/term-081')), version: 1 }));
await no('未授權者寫名詞標記', put('settings/terms', { known: ['001'], version: 1 }, dbOf('stranger'), 'stranger'));
await bad('settings/legacy', '收回舊徽章', { L11: { done: false, badge: false } });
for (const p of ['root', live, 'levels/L12-N28', 'review/' + Q(1), 'settings/legacy', 'imports/guest-device-1']) await no('刪除 ' + p, F.deleteDoc(at(own, 'owner', p)));
console.log(`規則測試通過：${n} 項`);
await env.cleanup();
process.exit(0);
