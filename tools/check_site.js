// Checks the generated site data. Run: node tools/check_site.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const site = path.join(__dirname, '..', 'site');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(site, 'worlds.js'), 'utf8') + '\nthis.worlds = worlds; this.books = books;', ctx);
const { worlds, books } = ctx;
let total = 0;
for (const [key, w] of Object.entries(worlds)) {
  for (const vol of w.books) {
    assert(books[vol], `${key} 缺少 ${vol}`);
    vm.runInContext(fs.readFileSync(path.join(site, 'data', vol + '.js'), 'utf8'), ctx);
    const bank = ctx.window.ipasBank[vol];
    const ids = new Set();
    for (const q of bank) {
      const label = `${vol} ${q.id}`;
      assert(!ids.has(q.id), `${label} 重複`);
      ids.add(q.id);
      assert(books[vol].chapters.some(c => c.id === q.ch), `${label} 章節不存在`);
      assert.equal(q.options.length, 4, label);
      assert(q.options.every(o => o.trim()), `${label} 有空白選項`);
      assert.equal(new Set(q.options.map(o => o.trim())).size, 4, `${label} 選項重複`);
      assert(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, label);
      assert(q.stem.trim() && q.explain.trim(), `${label} 缺題幹或解析`);
      assert(!/題目<\/p>|《以下空白》/.test(q.stem + q.options.join('') + (q.group || '')), `${label} 殘留轉檔文字`);
      for (const src of (q.stem + q.options.join('') + (q.group || '') + q.explain).matchAll(/src="([^"]+)"/g)) {
        assert(fs.existsSync(path.join(site, src[1])), `${label} 找不到圖片 ${src[1]}`);
      }
    }
    for (const c of books[vol].chapters) {
      assert.equal(bank.filter(q => q.ch === c.id).length, c.total, `${c.id} 題數不符`);
    }
    for (const exam of books[vol].exams) {
      const paper = bank.filter(q => q.exam === exam).map(q => q.n).sort((a, b) => a - b);
      assert.equal(paper.join(","), Array.from({ length: 50 }, (_, i) => i + 1).join(","), `${vol} ${exam} 不是完整 50 題`);
    }
    total += bank.length;
  }
}
console.log(`檢查通過：${Object.keys(books).length} 科、${total} 題`);
