// 用真正的瀏覽器和 Emulator 測試登入與同步，由 tools/test_cloud.ps1 啟動。情境各用不同帳號，同時執行。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(process.env.IPAS_TEST_TOOLS + '/package.json')('playwright-core');
const site = fileURLToPath(new URL('../site/', import.meta.url));
const shots = process.env.IPAS_SHOTS;
const only = process.env.IPAS_ONLY;
const config = `'use strict';\nconst ipasFirebase = { apiKey: 'fake', authDomain: 'demo-ipas.firebaseapp.com', projectId: 'demo-ipas', appId: '1:1:web:1', emulator: true };\n`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const serve = configured => new Promise(done => {
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/iPas\//, '') || 'index.html';
    const file = path.join(site, name);
    if (!q.url.startsWith('/iPas/') || !file.startsWith(site) || !fs.existsSync(file)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    // 一律換掉正式設定，測試不能連到真的專案
    r.end(name !== 'firebase-config.js' ? fs.readFileSync(file) : configured ? config : 'const ipasFirebase = null;');
  }).listen(0, '127.0.0.1', () => done({ server, url: `http://localhost:${server.address().port}/iPas/` }));
});
const on = await serve(true), off = await serve(false);
const browser = await chromium.launch({ channel: 'chrome', headless: true });

const DOCS = 'http://127.0.0.1:8080/v1/projects/demo-ipas/databases/(default)/documents/';
const admin = { authorization: 'Bearer owner', 'content-type': 'application/json' };
const unwrap = v => 'mapValue' in v ? fields(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(unwrap) : 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : Object.values(v)[0];
const fields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, unwrap(v)]));
const cloudList = async (uid, name) => ((await (await fetch(`${DOCS}ipasUsers/${uid}/${name}?pageSize=300`, { headers: admin })).json()).documents || []).map(d => ({ id: d.name.split('/').pop(), ...fields(d.fields) }));
const grant = uid => fetch(`${DOCS}ipasOwners/${uid}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ fields: { enabled: { booleanValue: true } } }) }).then(r => assert(r.ok));
const uidOf = async email => {
  const r = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-ipas/accounts:query', { method: 'POST', headers: admin, body: '{}' })).json();
  return r.userInfo.find(x => x.email === email)?.localId;
};

async function device(opts = {}, url = on.url) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
  const d = { context, errors: [], dialogs: [], accept: true };
  d.tab = async (hash = '') => {
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', e => d.errors.push(String(e)));
    p.on('dialog', x => { d.dialogs.push(x.message()); return d.accept ? x.accept() : x.dismiss(); });
    await p.goto(url + hash);
    return d.page = p;
  };
  await d.tab();
  return d;
}
const go = (p, hash) => p.evaluate(h => { location.hash = h; }, hash);
const chip = (p, text) => p.waitForFunction(t => document.getElementById('account-chip').getAttribute('aria-label').includes(t), text)
  .catch(async e => { throw new Error(`等不到「${text}」，目前是 ${await p.evaluate(() => JSON.stringify([Cloud.status(), Cloud.phase, Cloud.problem, Store.mode]))}\n${e.stack}`); });
async function signIn(d, email, { mode = 'private', existing = false, wait = '已同步' } = {}) {
  const p = d.page;
  await go(p, '#account');
  await p.locator('[data-account="sign-in"]:enabled').waitFor();
  if (mode === 'private') { await p.check('input[value=private]'); await p.locator('[data-account="sign-in"]:enabled').waitFor(); }
  const [popup] = await Promise.all([p.waitForEvent('popup'), p.click('[data-account="sign-in"]')]);
  await popup.waitForLoadState('load');
  if (existing) await popup.locator('.js-reuse-account', { hasText: email }).click();
  else {
    await popup.click('.js-new-account');
    await popup.fill('#email-input', email);
    await popup.click('#sign-in');
  }
  await chip(p, wait);
}
/* 第一台：登入後由「管理者」授權 */
async function owner(d, email, opts) {
  await signIn(d, email, { ...opts, wait: '尚未授權' });
  const uid = await uidOf(email);
  await grant(uid);
  await d.page.click('[data-account="recheck"]');
  await chip(d.page, '已同步');
  return uid;
}
const draft = (p, level) => p.evaluate(l => Store.read(l + ':draft', null), level);
const answer = async (p, right = true) => {
  const i = await p.evaluate(r => {
    const id = route().id || 'mistakes', dr = Store.read(id + ':draft', null), a = byId(dr.picks[dr.index]).answer;
    return r ? a : [0, 1, 2, 3].find(x => x !== a && x !== dr.removed[dr.index]);
  }, right);
  await p.click(`[data-choice="${i}"]`);
  return i;
};
const next = p => p.click('[data-action="next"]');
const openQuiz = async (p, hash) => { await go(p, hash); await p.waitForSelector('.quiz'); };
const until = async (what, f) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 150)); } throw new Error('等不到：' + what); };
const shot = async (p, name) => { if (shots) await p.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); };

const scenarios = {
  async '中級延伸題、名詞與模考跨裝置續答'() {
    const d = await device({ viewport: { width: 320, height: 740 } }), p = d.page;
    const email = 'extension@gmail.com';
    const uid = await owner(d, email);
    const fits = async () => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), p.url());
    await go(p, '#plan2'); await p.waitForSelector('#scope');
    await p.selectOption('#round', '1');
    if (await p.evaluate(() => todayTW() < examDay(midRounds[1]))) {
      assert.match(await p.innerText('#workload'), /630 題/);
      await p.selectOption('#scope','L21,L23');
      assert.match(await p.innerText('#workload'), /622 題/);
    }
    await fits();
    await go(p,'#formula'); await p.waitForSelector('.math');
    assert.equal(await p.locator('.math').count(),18); await fits();
    await go(p,'#terms/advanced'); await p.waitForSelector('#term-201');
    assert.equal(await p.locator('.term').count(),36); await fits();
    await p.click('#term-201 [data-action=term-known]');
    await go(p,'#lab'); await p.waitForSelector('[href="#L2/L22-N80"]'); await fits();
    await p.click('[href="#L2/L22-N80"]'); await p.click('a[href$="/quiz"]');
    await p.waitForSelector('.quiz pre'); await fits();
    await answer(p,false); await next(p);
    const before = await draft(p,'L22-N80');
    await go(p,'#lab'); await p.click('[href="#L2/L23-exam-000-1"]'); await p.click('a[href$="/quiz"]');
    await p.waitForSelector('#timer'); await answer(p); await next(p);
    await until('兩份新進度', async () => (await cloudList(uid,'attempts')).filter(a=>a.index===1).length===2);
    const phone = await device(), m = phone.page;
    await signIn(phone,email,{existing:true});
    assert(await m.evaluate(() => Store.read('terms',[]).includes('201')));
    await openQuiz(m,'#L2/L22-N80/quiz');
    assert.deepEqual((await draft(m,'L22-N80')).picks,before.picks);
    assert.equal((await draft(m,'L22-N80')).index,1);
    assert.equal((await draft(m,'L23-exam-000-1')).index,1);
    assert.deepEqual((await draft(m,'L23-exam-000-1')).picks,(await draft(p,'L23-exam-000-1')).picks);
    return [d,phone];
  },
  async '授權、首次匯入、手機續答 L12-N28'() {
    const pc = await device({ viewport: { width: 1280, height: 900 } }), p = pc.page;
    await p.evaluate(() => { localStorage.setItem('ipas:mistakes', JSON.stringify({ 'SIM-L11101-001': 2 })); localStorage.setItem('ipas:before116:L11', JSON.stringify({ done: true, badge: true })); });
    await p.reload();
    const email = 'a@gmail.com';
    await signIn(pc, email, { wait: '尚未授權' });
    const uid = await uidOf(email);
    assert.equal((await cloudList(uid, 'review')).length, 0, '未授權不得上傳');
    assert.match(await p.innerText('#main'), /此帳號尚未啟用同步/);
    await shot(p, 'denied');
    await grant(uid);
    await p.click('[data-account="recheck"]');
    await chip(p, '已同步');
    await p.waitForSelector('[data-account="import"]');
    await shot(p, 'import');
    assert.equal(await p.evaluate(() => Object.keys(Store.read('mistakes', {})).length), 0, '匯入前不混入訪客資料');
    await p.click('[data-account="import"]');
    await until('匯入完成', async () => (await cloudList(uid, 'review')).length === 1);
    assert.equal(await p.evaluate(() => localStorage.getItem('ipas:mistakes')), '{"SIM-L11101-001":2}');
    await p.reload(); await chip(p, '已同步');
    await go(p, '#account'); await p.getByText('這台沒有尚未匯入的訪客紀錄').waitFor();

    await openQuiz(p, '#L1/L12-N28/quiz');
    await answer(p); await next(p); await answer(p); await next(p);
    await p.click('[data-action="hint"]'); await p.click('[data-action="flag"]');
    const before = await draft(p, 'L12-N28');
    await until('上傳', async () => (await cloudList(uid, 'attempts')).some(a => a.index === 2 && a.removed[2] !== null));
    const phone = await device(), m = phone.page;
    await signIn(phone, email, { existing: true });
    await openQuiz(m, '#L1/L12-N28/quiz');
    const same = await draft(m, 'L12-N28');
    assert.deepEqual([same.picks, same.index, same.removed[2], same.attemptId], [before.picks, 2, before.removed[2], before.attemptId]);
    assert.equal(await m.locator('.option.struck').count(), 1);
    assert.equal(await m.getAttribute('[data-action="flag"]', 'aria-pressed'), 'true');
    for (const ok of [true, true, true, false, false]) { await answer(m, ok); await next(m); }
    await m.getByText('恭喜精熟').waitFor();
    assert.match(await m.innerText('.score'), /5 \/ 7/);
    await p.getByText('這一輪已在另一台裝置交卷').waitFor();
    await p.click('[data-account="leave"]');
    await p.getByText('★ 精熟').waitFor();
    assert.equal(await p.evaluate(() => bookBadge(books.L11)), true);
    await go(m, '#history'); await m.locator('a[href^="#history/"]').first().click();
    await m.getByText('檢討答錯的題目').waitFor();
    await shot(m, 'history-detail');
    await go(m, '#plan'); await m.selectOption('#days', '3');
    await until('計畫同步', () => p.evaluate(() => Store.read('studyPlan', {}).days === 3));
    return [pc, phone];
  },
  async '離線練習、關閉重開、補傳'() {
    const d = await device();
    await d.page.evaluate(() => navigator.serviceWorker.ready);
    const uid = await owner(d, 'b@gmail.com');
    await openQuiz(d.page, '#L1/L11-ch01/quiz');
    await until('開始', async () => (await cloudList(uid, 'attempts')).length === 1);
    await d.context.setOffline(true);
    await answer(d.page, false); await next(d.page); await answer(d.page, false);
    await chip(d.page, '離線待同步');
    await d.page.close();
    const p = await d.tab('#L1/L11-ch01/quiz');
    await p.waitForSelector('.feedback.bad');
    assert.equal((await draft(p, 'L11-ch01')).index, 1);
    await chip(p, '離線待同步');
    await shot(p, 'offline');
    await d.context.setOffline(false);
    await chip(p, '已同步');
    const review = await cloudList(uid, 'review');
    assert.deepEqual(review.map(r => r.tot), [1, 1]);
    return [d];
  },
  async '共用電腦：登出保護與不留內容'() {
    const d = await device(), p = d.page;
    await p.evaluate(() => localStorage.setItem('ipas:unsure', '{"SIM-L11101-002":true}')); await p.reload();
    await owner(d, 'c@gmail.com', { mode: 'shared' });
    assert.equal(await p.locator('.account [data-account="import"].button').count(), 0);
    await openQuiz(p, '#L1/L11-ch02/quiz');
    await answer(p, false); await chip(p, '已同步');
    await d.context.setOffline(true); await next(p); await answer(p, false);
    await go(p, '#account'); d.accept = false;
    await p.click('[data-account="sign-out"]');
    await until('提醒', () => d.dialogs.some(x => /沒有上傳成功/.test(x)));
    assert.equal(await p.evaluate(() => Store.mode), 'user', '取消後仍在登入狀態');
    await d.context.setOffline(false); await chip(p, '已同步');
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ipas-u:') || k.startsWith('firebase:')).length), 0);
    assert.deepEqual(await p.evaluate(async () => (await indexedDB.databases()).map(x => x.name).filter(n => /firestore/.test(n))), []);
    await p.click('[data-account="sign-out"]'); await chip(p, 'Google 登入');
    assert.equal(await p.evaluate(() => Object.keys(sessionStorage).filter(k => /ipas-u|firebase:authUser/.test(k)).length), 0);
    for (const act of ['back', 'reload']) {
      if (act === 'back') await p.goBack(); else await p.reload();
      await p.waitForSelector('#main > *');
      assert.deepEqual(await p.evaluate(() => [Store.mode, Object.keys(Store.read('mistakes', {})).length, Store.read('unsure', {})]), ['guest', 0, { 'SIM-L11101-002': true }]);
    }
    await owner(d, 'c2@gmail.com', { mode: 'shared' });
    assert.deepEqual(await p.evaluate(() => [Store.read('mistakes', {}), Store.read('L11-ch02:draft', null)]), [{}, null]);
    return [d];
  },
  async '試卷：時鐘快 10 分鐘的裝置、衝突、同時逾時交卷'() {
    const a = await device(), email = 'd@gmail.com', uid = await owner(a, email);
    const b = await device(); await b.context.addInitScript(() => { const real = Date.now; Date.now = () => real() + 600000; }); await b.page.reload();
    await signIn(b, email, { existing: true });
    await openQuiz(a.page, '#L1/L11-exam-115-1/quiz');
    await a.page.click('[data-choice="0"]'); await chip(a.page, '已同步');
    await until('上傳', async () => (await cloudList(uid, 'attempts'))[0]?.answers[0] === 0);
    await openQuiz(b.page, '#L1/L11-exam-115-1/quiz');
    const left = async p => { const [m, s] = (await p.innerText('#timer')).match(/\d+/g).map(Number); return m * 60 + s; };
    const [x, y] = await Promise.all([left(a.page), left(b.page)]);
    assert(Math.abs(x - y) <= 3, `倒數不同：${x} / ${y}`);
    await b.context.setOffline(true); await b.page.click('[data-choice="2"]');
    await a.page.click('[data-choice="1"]');
    await until('上傳', async () => (await cloudList(uid, 'attempts'))[0].answers[0] === 1);
    await b.context.setOffline(false);
    await b.page.getByText('兩台裝置的答案不同').waitFor();
    assert.equal((await cloudList(uid, 'attempts'))[0].answers[0], 1, '選擇前不能覆寫');
    await go(b.page, '#account'); await shot(b.page, 'clash');
    await b.page.click('[data-account="clash"][data-mine]'); await chip(b.page, '已同步');
    const list = await cloudList(uid, 'attempts');
    assert.deepEqual(list.map(r => [r.status, r.answers[0]]).sort(), [['active', 2], ['copy', 1]]);
    const live = list.find(r => r.status === 'active');
    await a.page.click('[data-account="reload-round"]');
    await openQuiz(b.page, '#L1/L11-exam-115-1/quiz');
    // 把開始時間改到快截止，兩台一起到時
    const url = `${DOCS}ipasUsers/${uid}/attempts/${live.id}`, started = Date.now() - 75 * 60000 + 5000;
    await fetch(`${url}?updateMask.fieldPaths=started&updateMask.fieldPaths=version`, { method: 'PATCH', headers: admin, body: JSON.stringify({ fields: { started: { integerValue: String(started) }, version: { integerValue: String(live.version + 1) } } }) });
    for (const d of [a, b]) { await until('新時間', () => d.page.evaluate(([id, s]) => Store.account.confirmed.get('attempts/' + id)?.started === s, [live.id, started])); await d.page.evaluate(() => render('route')); }
    await Promise.all([a, b].map(d => d.page.waitForURL(/results|115-1$/, { timeout: 15000 })));
    await until('結算', async () => (await cloudList(uid, 'attempts')).some(r => r.status === 'done'));
    for (const d of [a, b]) await chip(d.page, '已同步');
    const done = (await cloudList(uid, 'attempts')).filter(r => r.status === 'done');
    assert.equal(done.length, 1); assert.equal(done[0].timedOut, true); assert.equal(done[0].seconds, 4500);
    assert.equal(Math.max(...(await cloudList(uid, 'review')).map(r => r.tot)), 1);
    return [a, b];
  },
  async '手機清空錯題，舊平板離線後上線；兩分頁同時作答'() {
    const a = await device(), email = 'e@gmail.com', uid = await owner(a, email);
    const b = await device(); await signIn(b, email, { existing: true });
    await openQuiz(a.page, '#L1/L11-ch03/quiz'); await answer(a.page, false); await chip(a.page, '已同步');
    await until('平板收到', () => b.page.evaluate(() => Object.keys(Store.read('mistakes', {})).length === 1));
    await openQuiz(b.page, '#L1/L11-ch04/quiz'); await b.context.setOffline(true); await answer(b.page, false);
    await go(a.page, '#mistakes'); await a.page.click('[data-action="clear-mistakes"]');
    await until('清空', async () => (await (await fetch(`${DOCS}ipasUsers/${uid}`, { headers: admin })).json()).fields.clear.integerValue === '1');
    await b.context.setOffline(false); await chip(b.page, '有紀錄要你選擇');
    assert.equal(await b.page.evaluate(() => Object.keys(Store.read('mistakes', {})).length), 0);
    await go(b.page, '#account'); await shot(b.page, 'late');
    await b.page.click('[data-account="late"][data-keep]'); await chip(b.page, '已同步');
    await until('加回', () => a.page.evaluate(() => Object.keys(Store.read('mistakes', {})).length === 1));
    const t1 = a.page, t2 = await a.tab('#L2/L21-ch01/quiz'); await t2.waitForSelector('.quiz'); await chip(t2, '已同步');
    await openQuiz(t1, '#L2/L22-ch01/quiz');
    await Promise.all([answer(t1, false), answer(t2, false)]);
    await until('兩分頁都上傳', async () => (await cloudList(uid, 'attempts')).filter(r => /^L2/.test(r.levelId) && r.logged[0]).length === 2);
    return [a, b];
  },
  async '名詞小教室：篩選、搜尋、標記與練題同步、離線、版面'() {
    const pc = await device({ viewport: { width: 1280, height: 900 } }), p = pc.page, email = 'terms@gmail.com', uid = await owner(pc, email);
    const phone = await device(); await signIn(phone, email, { existing: true });
    await go(p, '#terms'); await p.waitForSelector('.term');
    assert.equal(await p.locator('.term').count(), 29, '先顯示 ★★★');
    await shot(p, 'terms-1280');
    await p.click('[data-star="all"]'); assert.equal(await p.locator('.term').count(), 132);
    await p.locator('#term-search').pressSequentially('召回');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'term-search');
    const recall = p.locator('.term', { has: p.locator('h3', { hasText: '召回率' }) });
    await recall.locator('[data-action="term-known"]').click();
    assert.equal(await recall.locator('[data-action="term-known"]').getAttribute('aria-pressed'), 'true');
    assert.match(await p.innerText('#term-progress'), /已懂 1 \/ 132/);
    await until('標記上傳', async () => (await cloudList(uid, 'settings')).some(d => d.id === 'terms' && d.known.length === 1));
    await new Promise(r => setTimeout(r, 600));
    assert(!(await p.innerText('body')).includes('其他裝置有新的紀錄'), '自己的標記不該跳提示');
    await go(phone.page, '#terms'); await phone.page.click('[data-star="all"]');
    await phone.page.click('.term [data-action="term-known"][aria-pressed="false"]'); await until('手機的標記出現在電腦畫面', async () => /已懂 2 \/ 132/.test(await p.innerText('#term-progress')));
    await phone.page.click('.term [data-action="term-known"][aria-pressed="true"]'); await until('取消也會出現', async () => /已懂 1 \/ 132/.test(await p.innerText('#term-progress')));
    await until('手機收到標記', () => phone.page.evaluate(() => Store.read('terms', []).length === 1));
    await p.locator('.term-mix a', { hasText: 'MSE' }).or(recall.locator('.term-mix a')).first().click();
    await p.waitForFunction(() => document.activeElement?.classList.contains('term'));
    const id = await recall.getAttribute('id').catch(() => null) || await p.evaluate(() => 'term-' + allTerms().find(t => t.name === '召回率').id);
    await openQuiz(p, `#terms/${id}/quiz`); await answer(p, false); await next(p); await answer(p);
    await until('練習上傳', async () => (await cloudList(uid, 'attempts')).some(r => r.levelId === id && r.logged[1]));
    const q = phone.page; await openQuiz(q, `#terms/${id}/quiz`);
    assert.deepEqual(await draft(q, id).then(d => d.answers), await draft(p, id).then(d => d.answers), '手機接續同一輪');
    await next(q);
    for (;;) { await answer(q); const last = await q.evaluate(l => { const d = Store.read(l + ':draft', null); return d.index === d.picks.length - 1; }, id); await next(q); if (last) break; await q.waitForSelector('[data-choice]:enabled'); }
    await q.waitForSelector('.results'); await shot(q, 'terms-results');
    await until('結果同步', async () => (await cloudList(uid, 'levels')).some(r => r.id === id));
    await until('錯題同步', () => p.evaluate(() => Object.keys(Store.read('mistakes', {})).length === 1));
    await go(q, '#history'); await q.getByText('名詞・召回率').waitFor();
    await go(q, '#terms'); await q.waitForSelector('.term'); await shot(q, 'terms-390');
    for (const width of [320, 390, 768, 1280]) {
      await q.setViewportSize({ width, height: 740 });
      assert(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `名詞頁寬度 ${width} 超出畫面`);
    }
    await q.evaluate(() => navigator.serviceWorker.ready);
    await phone.context.setOffline(true); await q.reload();
    await q.waitForSelector('.term');
    assert(await q.evaluate(() => Store.read('terms', []).length === 1), '離線重開仍看得到標記');
    return [pc, phone];
  },
  async '訪客：未設定、模組被擋、關閉登入視窗、版面'() {
    const plainSite = await device({}, off.url), p0 = plainSite.page;
    await openQuiz(p0, '#L1/L11-ch01/quiz'); await answer(p0, false);
    await go(p0, '#account'); await p0.getByText('雲端同步尚未設定').waitFor();
    for (let i = 0; i < 7; i++) { await openQuiz(p0, '#L1/L11-ch01/quiz'); if (i) await answer(p0); await next(p0); if (i < 6) await p0.waitForSelector('.quiz'); }
    await p0.waitForSelector('.results');
    await go(p0, '#history'); assert.equal(await p0.locator('a[href^="#history/"]').count(), 1); await shot(p0, 'history');
    const blocked = await device({ serviceWorkers: 'block' });
    await blocked.context.route('**/vendor/**', r => r.abort());
    await blocked.page.evaluate(() => localStorage.setItem('ipas:device-mode', 'private')); await blocked.page.reload();
    await blocked.page.getByText('目前無法確認登入身分').waitFor();
    await openQuiz(blocked.page, '#L1/L12-ch01/quiz'); await answer(blocked.page, true);
    const d = await device({ viewport: { width: 360, height: 740 } }), p = d.page;
    await go(p, '#account'); await p.locator('[data-account="sign-in"]:enabled').waitFor(); await shot(p, 'login-360');
    const [popup] = await Promise.all([p.waitForEvent('popup'), p.click('[data-account="sign-in"]')]);
    await popup.close(); await p.locator('[data-account="sign-in"]:enabled').waitFor({ timeout: 20000 });
    for (const width of [320, 360, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 740 });
      const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, book: document.querySelector('a[href="#mistakes"]').getBoundingClientRect().right <= innerWidth }));
      assert(r.over <= 0 && r.book, `寬度 ${width} 超出畫面`);
    }
    await go(p, '#home'); await shot(p, 'home-1280');
    return [plainSite, blocked, d];
  },
};
const started = Date.now();
const results = await Promise.all(Object.entries(scenarios).filter(([name]) => !only || name.includes(only)).map(async ([name, run]) => {
  try {
    const devices = await run();
    for (const d of devices) assert.deepEqual(d.errors, [], '頁面錯誤');
    console.log(`✓ ${name}（${Math.round((Date.now() - started) / 1000)} 秒）`);
    return true;
  } catch (e) { console.error(`✗ ${name}\n`, e.stack || e); return false; }
}));
await browser.close(); on.server.close(); off.server.close();
console.log(results.every(Boolean) ? `瀏覽器測試 ${results.length} 項通過` : '瀏覽器測試有失敗');
process.exit(results.every(Boolean) ? 0 : 1);
