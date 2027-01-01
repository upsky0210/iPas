'use strict';
/* 同步的核心規則：純函式，不碰畫面、localStorage 或 Firebase，所以可以單獨測試（tools/check_sync.js）。

   雲端文件（都在 ipasUsers/{uid} 之下，路徑在這裡寫成字串）：
     root                    { schema, clear }                    clear＝清空錯題本的次數
     levels/{關卡}           { best, score, total, answers, picks, at, seconds?, timedOut, attemptId }
     attempts/{場次}         一輪作答，status：active 進行中、done 完成、dropped 放棄、copy 未採用的版本
     review/{題號}           { clear, tot, cut, unsure, last? }   答錯次數＝tot − cut；clear 和 root 不同就是清空前的舊資料
     settings/studyPlan      { year, round, days, scope, at }
     settings/terms          { known:[...] }                      名詞小教室標記「懂了」的名詞編號
     settings/legacy         { L11:{done,badge}, L12:{...} }
     imports/{來源}          { sigs:[...] }                       已匯入項目的收據
   每份文件都有 version，每寫一次加 1。

   操作（op）只記「哪一格從什麼變成什麼」。reduce() 把操作套在文件上；本機樂觀畫面和雲端交易用同一個函式，
   而且重送同一個操作結果不變。 */
(function (root) {
  const LEVEL = /^(L\d\d-(ch\d\d|N\d\d|final|exam-\d{3}-\d)|term-\d{3}|mistakes)$/;
  const TERM = /^\d{3}$/;
  const QID = /^[A-Z0-9][A-Z0-9.-]*L\d\d[A-Z0-9.-]*$/;
  const ID = /^[A-Za-z0-9_-]{6,80}$/;
  const isLevel = id => typeof id === 'string' && LEVEL.test(id);
  const isQid = id => typeof id === 'string' && id.length <= 32 && QID.test(id);
  const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const int = (x, lo, hi, fallback) => Number.isInteger(x) && x >= lo && x <= hi ? x : fallback;
  const MAX_TIME = 4102444800000;   // 2100 年
  const time = x => Number.isFinite(x) && x > 0 && x < MAX_TIME ? Math.round(x) : 0;
  const choice = x => int(x, 0, 3, null);

  // 內容雜湊：給舊紀錄固定的識別，同一份資料算出來永遠一樣
  function hash(text) {
    let out = '';
    for (const seed of [0, 7]) {
      let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 2654435761);
        b = Math.imul(b ^ c, 1597334677);
      }
      a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
      b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
      out += (b >>> 0).toString(36).padStart(7, '0') + (a >>> 0).toString(36).padStart(7, '0');
    }
    return out;
  }
  const newId = () => {
    const bytes = new Uint8Array(15);
    (root.crypto || globalThis.crypto).getRandomValues(bytes);
    return [...bytes].map(b => (b % 36).toString(36)).join('') + Date.now().toString(36);
  };

  // ---------- 資料檢查：雲端、快取、匯入檔都先整理成固定形狀，壞掉的那一筆回傳 null ----------
  function cleanRound(d) {
    if (!isObj(d) || !Array.isArray(d.picks) || !d.picks.length || d.picks.length > 50) return null;
    if (!d.picks.every(isQid) || new Set(d.picks).size !== d.picks.length) return null;
    const n = d.picks.length;
    const row = (list, fix) => Array.from({ length: n }, (_, i) => fix(Array.isArray(list) ? list[i] : undefined));
    const pending = {};
    if (isObj(d.pending)) for (const [q, on] of Object.entries(d.pending)) if (d.picks.includes(q)) pending[q] = on === true;
    return {
      picks: [...d.picks], index: int(d.index, 0, n - 1, 0),
      answers: row(d.answers, choice), removed: row(d.removed, choice), logged: row(d.logged, x => x === true),
      pending, started: time(d.started),
    };
  }
  function cleanResult(d) {
    const r = cleanRound(d);
    if (!r) return null;
    const total = r.picks.length, score = int(d.score, 0, total, null);
    if (score === null) return null;
    const out = { score, total, best: Math.max(score, int(d.best, 0, total, 0)), answers: r.answers, picks: r.picks, at: time(d.at), timedOut: d.timedOut === true };
    if (int(d.seconds, 0, 86400, null) !== null) out.seconds = d.seconds;
    if (typeof d.attemptId === 'string' && ID.test(d.attemptId)) out.attemptId = d.attemptId;
    return out;
  }
  function cleanPlan(d) {
    if (!isObj(d)) return null;
    const p = { year: int(d.year, 2020, 2100, 2027), round: int(d.round, 0, 9, null), days: int(d.days, 1, 7, null),
      scope: ['both', 'L11', 'L12'].includes(d.scope) ? d.scope : 'both', at: time(d.at) };
    return p.round === null || p.days === null ? null : p;
  }
  const cleanTerms = list => [...new Set(Array.isArray(list) ? list.filter(t => typeof t === 'string' && TERM.test(t)) : [])].sort();
  const setTerm = (list, id, on) => cleanTerms(on ? [...cleanTerms(list), id] : cleanTerms(list).filter(t => t !== id));
  const cleanEarned = d => ({ done: d?.done === true, badge: d?.badge === true });

  function cleanDoc(path, d) {
    if (!isObj(d)) return null;
    const version = int(d.version, 1, 1e9, 1);
    const [kind, id] = path.split('/');
    if (path === 'root') return { schema: int(d.schema, 1, 99, 1), clear: int(d.clear, 0, 1e9, 0), version };
    if (kind === 'levels') {
      const r = isLevel(id) && cleanResult(d);
      return r ? { ...r, version } : null;
    }
    if (kind === 'attempts') {
      const r = ID.test(id) && isLevel(d.levelId) && cleanRound(d);
      if (!r || !['active', 'done', 'dropped', 'copy', 'ended'].includes(d.status)) return null;
      const out = { levelId: d.levelId, status: d.status, ...r, version };
      if (time(d.doneAt)) {
        out.doneAt = time(d.doneAt);
        out.score = int(d.score, 0, r.picks.length, null);
        out.total = r.picks.length;
        out.timedOut = d.timedOut === true;
        if (int(d.seconds, 0, 86400, null) !== null) out.seconds = d.seconds;
      }
      return out;
    }
    if (kind === 'review') {
      if (!isQid(id)) return null;
      const tot = int(d.tot, 0, 1e6, 0);
      const out = { clear: int(d.clear, 0, 1e9, 0), tot, cut: int(d.cut, 0, tot, 0), unsure: d.unsure === true, version };
      if (d.last === null || choice(d.last) !== null) out.last = d.last;
      return out;
    }
    if (path === 'settings/studyPlan') {
      const p = cleanPlan(d);
      return p && { ...p, version };
    }
    if (path === 'settings/terms') return { known: cleanTerms(d.known), version };
    if (path === 'settings/legacy') return { L11: cleanEarned(d.L11), L12: cleanEarned(d.L12), version };
    if (kind === 'imports') return Array.isArray(d.sigs) ? { sigs: d.sigs.filter(s => typeof s === 'string'), version } : null;
    return null;
  }

  // ---------- 操作 ----------
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* 一輪作答的變化：before 是這台剛才看到的樣子，after 是作答後的樣子。 */
  function diffRound(before, after) {
    const b = before && cleanRound(before), a = cleanRound(after);
    const cells = key => {
      const out = {};
      a[key].forEach((v, i) => { const old = b ? b[key][i] : null; if (v !== old) out[i] = [old, v]; });
      return out;
    };
    const pending = {};
    for (const [q, on] of Object.entries(a.pending)) if (!b || b.pending[q] !== on) pending[q] = on;
    return { answers: cells('answers'), removed: cells('removed'), pending, index: a.index };
  }

  /* 合併連續的作答操作，少寫幾次雲端。不能合併就回傳 null。 */
  function coalesce(a, b) {
    if (a.type !== 'round' || b.type !== 'round' || a.attemptId !== b.attemptId || a.clear !== b.clear || a.finish || a.drop || a.stuck || a.sent) return null;
    const out = { ...clone(a), index: b.index, pending: { ...a.pending, ...b.pending }, events: { ...a.events, ...b.events } };
    for (const key of ['answers', 'removed']) {
      for (const [i, [prev, next]] of Object.entries(b[key])) out[key][i] = [a[key][i] ? a[key][i][0] : prev, next];
    }
    if (b.finish) out.finish = clone(b.finish);
    if (b.drop) out.drop = true;
    return out;
  }

  // 沒被採用的版本另存的位置；由操作 ID 決定，重送也只會有一份
  const copyPath = op => 'attempts/' + op.attemptId.slice(0, 40) + '-' + hash(op.id).slice(0, 12);

  /* 這個操作要先讀哪些文件 */
  function pathsOf(op) {
    if (op.type === 'round') {
      const qs = new Set(Object.values(op.events).map(e => e.q));
      if (op.finish) for (const q of op.init.picks) qs.add(q);
      const list = ['root', 'attempts/' + op.attemptId, copyPath(op), ...[...qs].map(q => 'review/' + q)];
      if (op.finish && op.levelId !== 'mistakes') list.push('levels/' + op.levelId);
      return list;
    }
    if (op.type === 'flag') return ['root', 'review/' + op.q];
    if (op.type === 'copy') return ['root', 'attempts/' + op.attemptId];
    if (op.type === 'plan') return ['root', 'settings/studyPlan'];
    if (op.type === 'term') return ['root', 'settings/terms'];
    if (op.type === 'import') {
      const list = new Set(['root', 'imports/' + op.importId]);
      for (const it of op.items) {
        if (it.kind === 'result') { list.add('attempts/' + it.attemptId); if (it.levelId !== 'mistakes') list.add('levels/' + it.levelId); }
        if (it.kind === 'draft') list.add('attempts/' + it.attemptId);
        if (it.kind === 'mistake' || it.kind === 'unsure') list.add('review/' + it.q);
        if (it.kind === 'legacy') list.add('settings/legacy');
        if (it.kind === 'plan') list.add('settings/studyPlan');
        if (it.kind === 'terms') list.add('settings/terms');
      }
      return [...list];
    }
    return ['root'];   // hello、clear
  }

  /* 把操作套在文件上。get(path) 讀目前的文件（沒有就 null）。
     回傳 { writes: 要寫的文件, clash: 兩台答案不同的題序, late: 清空後才送到的舊錯題, notice }
     mine＝true：兩台答案不同時先用這台的（只用在本機畫面，等本人選擇）。 */
  function reduce(op, get, mine = false) {
    const writes = {}, late = [];
    const now = path => writes[path] || get(path) || null;
    const put = (path, doc) => {
      const old = get(path);
      const { version, ...body } = doc;
      if (old) { const { version: _, ...was } = old; if (!writes[path] && same(was, body)) return; }
      writes[path] = { ...body, version: (old ? old.version : 0) + 1 };
    };
    const clear = (now('root') || {}).clear || 0;
    const reviewOf = q => { const d = now('review/' + q); return d && d.clear === clear ? { ...d } : { clear, tot: 0, cut: 0, unsure: false }; };
    const stale = op.clear !== undefined && op.clear < clear;     // 這個操作發生時還不知道錯題本被清空過

    const wrong = (q, pick) => {
      if (stale) { late.push({ kind: 'mistake', q, count: 1, last: pick }); return; }
      const d = reviewOf(q);
      d.tot++;
      d.last = pick;
      put('review/' + q, d);
    };
    const right = (q, pick, seen) => {
      if (stale) return;
      const d = reviewOf(q);
      d.cut = Math.max(d.cut, Math.min(d.tot, seen));             // 只移除作答當下看得到的錯誤，另一台的新錯誤留著
      if (d.unsure) d.last = pick; else if (d.tot === d.cut) delete d.last;
      if (now('review/' + q)) put('review/' + q, d);
    };
    const flag = (q, on) => {
      if (stale) { if (on) late.push({ kind: 'unsure', q }); return; }
      const d = reviewOf(q);
      if (d.unsure === on) return;
      d.unsure = on;
      put('review/' + q, d);
    };
    const settle = (levelId, r) => {
      if (levelId === 'mistakes') return;
      const old = now('levels/' + levelId);
      const best = Math.max(old ? old.best : 0, r.best ?? 0, r.score);
      const { version, ...was } = old || {};
      const newer = !old || r.at > old.at || (r.at === old.at && r.attemptId >= (old.attemptId || ''));
      put('levels/' + levelId, { ...(newer ? r : was), best: Math.min(best, newer ? r.total : old.total) });
    };

    if (op.type === 'hello') {
      const old = now('root');
      put('root', { schema: 1, clear: old ? old.clear : 0 });
      if (!writes.root) writes.root = { ...old, version: old.version + 1 };     // 每次連線寫一次，用來取得伺服器時間
    }

    if (op.type === 'clear') {
      if (clear === op.clear) put('root', { schema: 1, clear: clear + 1 });     // 已經有人清過就不再清，免得刪掉之後的新錯題
    }

    if (op.type === 'flag') flag(op.q, op.on);

    if (op.type === 'plan') {
      const old = now('settings/studyPlan');
      if (!old || op.value.at >= old.at) put('settings/studyPlan', op.value);
    }

    if (op.type === 'term') put('settings/terms', { known: setTerm(now('settings/terms')?.known, op.term, op.on) });   // 只動這一個名詞，兩台各標各的會合在一起

    if (op.type === 'round') {
      const path = 'attempts/' + op.attemptId;
      const old = now(path);
      const a = clone(old) || { levelId: op.levelId, status: 'active', ...cleanRound({ picks: op.init.picks, started: op.init.started }) };
      const clash = [], differs = [];
      for (const [i, [prev, next]] of Object.entries(op.answers)) {
        const cur = a.answers[i];
        if (cur === next) continue;
        differs.push(Number(i));
        if (cur !== null && cur !== prev) clash.push(Number(i));
      }
      const merged = [...a.answers];
      for (const i of differs) merged[i] = op.answers[i][1];
      const scoreOf = answers => op.finish.right.filter((r, i) => answers[i] === r).length;
      const end = (answers, status) => ({ status, answers, score: scoreOf(answers), total: a.picks.length, doneAt: op.finish.at, timedOut: op.finish.timedOut,
        ...(op.finish.seconds === undefined ? {} : { seconds: op.finish.seconds }) });

      if (['done', 'copy', 'ended'].includes(a.status)) {
        // 已經結算：不能復活也不再記錯題。答案不一樣就另存一份，不默默丟掉
        if (!differs.length) return { writes, late, clash: [] };
        const { version, score, total, seconds, ...base } = a;
        const copy = op.finish ? end(merged, 'copy') : { status: 'copy', answers: merged, doneAt: op.at, score: null, total: a.picks.length, timedOut: false };
        put(copyPath(op), { ...base, ...copy });
        return { writes, late, clash: [], notice: 'ended' };
      }
      if (clash.length && !mine && !op.drop) return { writes: {}, late: [], clash };

      a.answers = merged;
      for (const [i, [, next]] of Object.entries(op.removed)) a.removed[i] ??= next;
      Object.assign(a.pending, op.pending);
      a.index = op.index;
      for (const [i, e] of Object.entries(op.events)) {
        if (a.logged[i]) continue;                                // 這一題已經記過，重送不加次數
        a.logged[i] = true;
        if (e.wrong) wrong(e.q, e.pick); else right(e.q, e.pick, e.seen);
      }
      if (op.finish) {
        for (const [q, on] of Object.entries(a.pending)) flag(q, on);
        a.picks.forEach((q, i) => {
          if (a.logged[i]) return;
          a.logged[i] = true;
          if (a.answers[i] !== op.finish.right[i]) wrong(q, a.answers[i]);
        });
        Object.assign(a, end(a.answers, 'done'));
        settle(op.levelId, { score: a.score, total: a.total, answers: a.answers, picks: a.picks, at: a.doneAt, timedOut: a.timedOut, attemptId: op.attemptId,
          ...(a.seconds === undefined ? {} : { seconds: a.seconds }) });
      } else if (op.drop) a.status = 'dropped';
      put(path, a);
    }

    if (op.type === 'copy') put('attempts/' + op.attemptId, op.doc);

    if (op.type === 'import') {
      const receipt = now('imports/' + op.importId);
      const sigs = new Set(receipt ? receipt.sigs : []);
      for (const it of op.items) {
        if (sigs.has(it.sig)) continue;                           // 匯入過的不再匯入
        sigs.add(it.sig);
        if (it.kind === 'result') {
          const path = 'attempts/' + it.attemptId, old = now(path);
          const { best, ...r } = it.result;
          if (!old || ['active', 'dropped'].includes(old.status)) {
            put(path, { levelId: it.levelId, status: 'done', ...cleanRound({ ...r, started: old ? old.started : it.started }),
              logged: r.picks.map(() => true), score: r.score, total: r.total, doneAt: r.at || 1, timedOut: r.timedOut,
              ...(r.seconds === undefined ? {} : { seconds: r.seconds }) });
          }
          settle(it.levelId, { ...it.result, attemptId: it.attemptId });
        }
        if (it.kind === 'draft') {
          const path = 'attempts/' + it.attemptId, old = now(path);
          if (!old) put(path, { levelId: it.levelId, status: 'active', ...it.round });
          else if (old.status === 'active') {
            put(path, { ...old, answers: old.answers.map((v, i) => v ?? it.round.answers[i]), removed: old.removed.map((v, i) => v ?? it.round.removed[i]),
              logged: old.logged.map((v, i) => v || it.round.logged[i]), pending: { ...it.round.pending, ...old.pending }, index: Math.max(old.index, it.round.index) });
          }
        }
        if (stale && (it.kind === 'mistake' || it.kind === 'unsure')) { late.push(it); continue; }
        if (it.kind === 'mistake') {
          const d = reviewOf(it.q);
          if (d.tot - d.cut < it.count) d.tot = d.cut + it.count;  // 舊錯題只有總數：同題取較高的
          if (d.last === undefined && it.last !== undefined) d.last = it.last;
          put('review/' + it.q, d);
        }
        if (it.kind === 'unsure') {
          const d = reviewOf(it.q);
          put('review/' + it.q, { ...d, unsure: true, ...(d.last === undefined && it.last !== undefined ? { last: it.last } : {}) });
        }
        if (it.kind === 'legacy') {
          const d = now('settings/legacy') || { L11: cleanEarned(), L12: cleanEarned() };
          const was = d[it.vol];
          put('settings/legacy', { L11: d.L11, L12: d.L12, [it.vol]: { done: was.done || it.value.done, badge: was.badge || it.value.badge } });
        }
        if (it.kind === 'terms') put('settings/terms', { known: cleanTerms([...(now('settings/terms')?.known || []), ...it.ids]) });
        if (it.kind === 'plan' && !now('settings/studyPlan')) put('settings/studyPlan', it.value);
      }
      put('imports/' + op.importId, { sigs: [...sigs] });
    }
    return { writes, late, clash: [] };
  }

  // ---------- 訪客紀錄轉成匯入項目 ----------
  const roundId = (levelId, r) => 'g-' + hash(JSON.stringify([levelId, r.picks, r.started || 0, r.at || 0]));
  const attemptIdOf = (levelId, raw, r) => typeof raw.attemptId === 'string' && ID.test(raw.attemptId) ? raw.attemptId : roundId(levelId, r);

  /* data：訪客的 { 鍵（不含 ipas:）: 值 }。壞掉或看不懂的項目數在 skipped，不影響其他項目。 */
  function guestItems(data, done = []) {
    const seen = new Set(done), items = [];
    let skipped = 0;
    const add = it => { if (!seen.has(it.sig)) { seen.add(it.sig); items.push(it); } };
    const last = isObj(data.lastWrong) ? data.lastWrong : {};
    const lastOf = q => last[q] === null ? null : choice(last[q]) ?? undefined;
    for (const h of Array.isArray(data.history) ? data.history : []) {
      const r = isLevel(h?.levelId) && cleanResult(h);
      if (r && r.attemptId) add({ kind: 'result', sig: 'r:' + r.attemptId, levelId: h.levelId, attemptId: r.attemptId, started: time(h.started), result: { ...r, best: r.score } });
      else skipped++;
    }
    for (const [key, raw] of Object.entries(data)) {
      const [levelId, kind] = key.split(':');
      if (raw === null || (kind !== 'result' && kind !== 'draft') || levelId === 'before116') continue;
      const r = isLevel(levelId) && (kind === 'result' ? cleanResult(raw) : cleanRound(raw));
      if (!r) { skipped++; continue; }
      const attemptId = attemptIdOf(levelId, raw, r);
      if (kind === 'result') {
        // 同一輪可能已經在 history，仍要帶入歷史最佳成績
        add({ kind: 'result', sig: 'b:' + attemptId + ':' + r.best, levelId, attemptId, started: 0, result: { ...r, attemptId } });
      } else add({ kind: 'draft', sig: 'd:' + attemptId + ':' + hash(JSON.stringify(r)).slice(0, 10), levelId, attemptId, round: r });
    }
    for (const [q, n] of Object.entries(isObj(data.mistakes) ? data.mistakes : {})) {
      if (isQid(q) && int(n, 1, 1e5, null)) add({ kind: 'mistake', sig: 'm:' + q + ':' + n, q, count: n, last: lastOf(q) }); else skipped++;
    }
    for (const [q, on] of Object.entries(isObj(data.unsure) ? data.unsure : {})) {
      if (isQid(q) && on) add({ kind: 'unsure', sig: 'u:' + q, q, last: lastOf(q) }); else skipped++;
    }
    for (const vol of ['L11', 'L12']) {
      const e = cleanEarned(data['before116:' + vol]);
      if (e.done || e.badge) add({ kind: 'legacy', sig: 'l:' + vol + Number(e.done) + Number(e.badge), vol, value: e });
    }
    const terms = cleanTerms(data.terms);
    if (terms.length) add({ kind: 'terms', sig: 't:' + hash(terms.join()).slice(0, 10), ids: terms });
    const plan = cleanPlan(data.studyPlan);
    if (plan) add({ kind: 'plan', sig: 'p:' + hash(JSON.stringify(plan)).slice(0, 10), value: plan });
    return { items, skipped };
  }
  const summary = items => {
    const of = kind => items.filter(i => i.kind === kind);
    return { results: new Set(of('result').map(i => i.attemptId)).size, drafts: of('draft').length, mistakes: of('mistake').length, unsure: of('unsure').length, badges: of('legacy').length, terms: Math.max(0, ...of('terms').map(i => i.ids.length)) };
  };
  /* 分批，每批是一個可以重送的操作；中斷後剩下的批次照樣接著送 */
  function importOps(importId, items, clear, at, size = 40) {
    const ops = [];
    for (let i = 0; i < items.length; i += size) ops.push({ id: newId(), type: 'import', importId, items: items.slice(i, i + size), clear, at });
    return ops;
  }

  root.SyncCore = { LEVEL, QID, isLevel, isQid, clone, hash, newId, cleanRound, cleanResult, cleanPlan, cleanTerms, setTerm, cleanEarned, cleanDoc, diffRound, coalesce, pathsOf, reduce, attemptIdOf, guestItems, summary, importOps };
  if (typeof module !== 'undefined') module.exports = root.SyncCore;
})(typeof window === 'undefined' ? globalThis : window);
