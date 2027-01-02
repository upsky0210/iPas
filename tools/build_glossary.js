// 由 tools/glossary.js 和初級題庫產生 site/data/glossary.js。執行：node tools/build_glossary.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { groups, pairs } = require('./glossary.js');

const data = path.join(__dirname, '..', 'site', 'data');
global.window = {};
for (const vol of ['L11', 'L12']) (0, eval)(fs.readFileSync(path.join(data, vol + '.js'), 'utf8'));
const text = parts => parts.map(s => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')).join('\n');
const bank = ['L11', 'L12'].flatMap(vol => window.ipasBank[vol]).map(q => ({
  id: q.id,
  core: text([q.topic, q.stem, q.options[q.answer]]),
  all: text([q.stem, ...q.options, q.explain, q.topic]),
}));

const out = groups.map(([title, terms]) => ({ title, terms: terms.map(([id, name, en, rule, plain, example]) => {
  const hits = bank.filter(q => rule.test(q.all));
  const core = hits.filter(q => rule.test(q.core));         // 考點、題幹或正解就提到，比只當錯誤選項的更切題
  const picks = core.length >= 3 ? core : hits;
  return { id, name, en, plain, example, seen: hits.length, star: hits.length >= 20 ? 3 : hits.length >= 8 ? 2 : 1, picks: picks.map(q => q.id) };
}) }));
const middle = ['L21','L22','L23'].flatMap(vol => {
  (0, eval)(fs.readFileSync(path.join(data, vol + '.js'), 'utf8'));
  return window.ipasBank[vol].map(q => ({id:q.id, text:text([q.stem,q.topic,q.options[q.answer],q.explain])}));
});
for (const [title, entries] of require('./middle_terms.js')) {
  const terms = entries.map(([n,name,en,rule,plain,example,contrast],i) => {
    const picks = middle.filter(q => rule.test(q.text)).map(q => q.id);
    if (i%2) pairs.push([String(entries[i-1][0]),String(n),entries[i-1][6],contrast]);
    const seen = picks.length;
    return {id:String(n),name,en,plain,example,picks,seen,star:seen>=20?3:seen>=8?2:1};
  });
  out.push({title,terms,middle:true});
}
const all = out.flatMap(g => g.terms), ids = new Set(all.map(t => t.id));
assert.equal(ids.size, all.length, '編號重複');
for (const [a, b] of pairs) assert(ids.has(a) && ids.has(b) && a !== b, `比較的編號不存在：${a} ${b}`);
for (const t of all) {
  assert(/^\d{3}$/.test(t.id) && t.plain && t.example, t.name);
  assert(t.picks.length, t.name + ' 沒有相關題目');
  assert(pairs.some(p => p[0] === t.id || p[1] === t.id), t.name + ' 沒有比較');
}
fs.writeFileSync(path.join(data, 'glossary.js'), `// 由 tools/build_glossary.js 產生，請勿直接修改\nwindow.ipasGlossary = ${JSON.stringify({ groups: out, pairs })};\n`);
console.log(`${all.length} 個名詞、${pairs.length} 組比較；★★★ ${all.filter(t => t.star === 3).length}、★★ ${all.filter(t => t.star === 2).length}、★ ${all.filter(t => t.star === 1).length}；題目最少 ${Math.min(...all.map(t => t.picks.length))} 題`);
console.log('題目少於 3 題：' + all.filter(t => t.picks.length < 3).map(t => t.name + t.picks.length).join('、'));
