const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const events = {};
  const storage = new Map();
  const location = {hash: '#home'};
  const main = {
    innerHTML: '',
    addEventListener: (type, handler) => events[type] = handler,
    querySelector: () => null,
    focus() {},
  };
  const timer = {classList: {toggle() {}}};
  let tick;
  let time = 10_000;
  const ctx = vm.createContext({
    crypto: require('node:crypto').webcrypto,
    window: {addEventListener() {}, scrollTo() {}},
    document: {
      addEventListener() {},
      getElementById(id) {
        return id === 'main' ? main : id === 'timer' ? (main.innerHTML.includes('id="timer"') ? timer : null) : {};
      },
      querySelector: () => ({addEventListener() {}}),
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, val) => storage.set(key, val),
      removeItem: key => storage.delete(key),
    },
    location,
    setInterval: fn => (tick = fn, 1),
    clearInterval: () => { tick = undefined; },
    Date: class extends Date { static now() { return time; } },
    confirm: () => true,
  });
  for (const file of ['worlds.js', 'sync-core.js', 'store.js', 'data/L11.js', 'data/L12.js', 'data/L21.js', 'plan.js', 'data/L22.js', 'data/L23.js', 'data/glossary.js', 'glossary.js', 'study.js', 'app.js']) {
    vm.runInContext(fs.readFileSync('site/' + file, 'utf8'), ctx, {filename: file});
  }
  const run = source => vm.runInContext(source, ctx);
  const read = key => JSON.parse(storage.get('ipas:' + key) ?? 'null');
  const click = dataset => events.click({target: {closest: () => ({dataset})}});

  location.hash = '#L1/L11-ch01/quiz';
  await run('render()');
  const chapter = read('L11-ch01:draft');
  for (let i = 0; i < chapter.picks.length; i++) {
    const id = chapter.picks[i];
    const right = run(`byId(${JSON.stringify(id)}).answer`);
    click({choice: String(i === 0 ? (right + 1) % 4 : right)});
    assert.equal(read('mistakes')[chapter.picks[0]], 1);
    click({action: 'next'});
  }
  assert.equal(read('L11-ch01:result').score, 6);
  assert.equal(read('mistakes')[chapter.picks[0]], 1);
  location.hash = '#mistakes/quiz';
  await run('render()');
  click({choice: String(run(`byId(${JSON.stringify(chapter.picks[0])}).answer`))});
  assert.deepEqual(read('mistakes'), {});

  for (const vol of ['L11', 'L12', 'L21', 'L22', 'L23']) {
    ctx.vol = vol;
    run(`books[vol].exams.forEach(exam => {
      const ids = drawRound(parseLevel(vol + '-exam-' + exam), window.ipasBank[vol]);
      if (ids.length !== 50 || ids.some(id => byId(id).src !== 'official')) throw Error(exam);
    })`);
  }
  const newLevels = run("Object.values(books).flatMap(b => b.chapters).filter(c => c.new116)");
  assert.equal(newLevels.length, 7);
  for (const c of newLevels) {
    location.hash = '#L1/' + c.id + '/quiz';
    await run('render()');
    const picks = read(c.id + ':draft').picks;
    assert.equal(new Set(picks).size, 7);
    assert(picks.every(id => id.startsWith('N116-')));
  }
  const id = read('L12-N31:draft').picks[0];
  const flag = {dataset: {action:'flag', id}, setAttribute() {}};
  events.click({target:{closest:()=>flag}});
  ctx.id = id;
  click({choice: String(run('byId(id).answer'))});
  assert.equal(read('unsure')[id], true);
  assert.equal(run("drawRound(parseLevel('L12-final'),window.ipasBank.L12)[0]"), id);
  assert.equal(run("passMark(7)"), 5);
  assert.match(run('workload(1,8,5,books.L11.chapters.concat(books.L12.chapters))'), /每天約 163 題/);
  assert.match(run('workload(1,1,5,[])'), /今天考試/);

  location.hash = '#L2/L22-exam-115-2/quiz';
  await run('render()');
  assert.match(main.innerHTML, /1 \/ 50 題/);
  assert.match(timer.textContent, /90:00/);
  click({action: 'next'});
  await run('render()');
  const exam = read('L22-exam-115-2:draft');
  const examId = exam.picks[exam.index];
  events.click({target:{closest:()=>({
    dataset:{action:'flag', id:examId}, getAttribute:()=> 'false', setAttribute() {}
  })}});
  assert(!read('unsure')[examId]);
  time = exam.started + 90 * 60_000;
  tick();
  assert.equal(location.hash, '#L2/L22-exam-115-2/results');
  assert(read('unsure')[examId]);
  const result = read('L22-exam-115-2:result');
  assert.equal(result.seconds, 5400);
  assert.equal(result.timedOut, true);
  assert.equal(read('L22-exam-115-2:draft'), null);
  await run('render()');
  assert.match(main.innerHTML, /時間到，已自動交卷/);

  location.hash = '#L2/L23-exam-115-2/quiz';
  await run('render()');
  time += 91 * 60_000;
  click({choice: '0'});
  assert.equal(read('L23-exam-115-2:result').answers.length, 0);
  assert.equal(read('L23-exam-115-2:result').timedOut, true);

  // 名詞小教室：先顯示 ★★★、標記懂了、練相關題目、答錯進錯題本
  location.hash = '#terms';
  await run('render()');
  const cards = () => main.innerHTML.match(/class="term" id="term-\d{3}"/g)?.length ?? 0;
  assert.equal(cards(), run('allTerms().filter(t => t.star === 3).length'));
  run("termView.star = 'all'");
  await run('render()');
  assert.equal(cards(), 132);
  const rag = run("allTerms().find(t => t.en === 'RAG').id");
  run(`Store.term('${rag}', true)`);
  assert.deepEqual(read('terms'), [rag]);
  run("termView.star = 'todo'");
  await run('render()');
  assert.equal(cards(), 131);
  run(`openTerm('term-${rag}')`);
  assert.equal(run('termView.star'), 3);
  for (const t of run('allTerms()')) assert.equal(run(`drawRound(parseLevel('term-${t.id}'), []).length`), Math.min(7, t.picks.length));
  location.hash = `#terms/term-${rag}/quiz`;
  await run('render()');
  const practice = read(`term-${rag}:draft`);
  assert.equal(practice.picks.length, 7);
  practice.picks.forEach((id, i) => {
    const right = run(`byId(${JSON.stringify(id)}).answer`);
    click({choice: String(i === 0 ? (right + 1) % 4 : right)});
    click({action: 'next'});
  });
  assert.equal(read(`term-${rag}:result`).score, 6);
  assert.equal(read('mistakes')[practice.picks[0]], 1);
  assert.equal(location.hash, `#terms/term-${rag}/results`);
  await run('render()');
  assert.match(main.innerHTML, /回到這個名詞/);
  run(`Store.term('${rag}', false)`);
  assert.deepEqual(read('terms'), []);
  location.hash = '#terms/advanced';
  await run('render()');
  assert.equal(cards(),36);
  const practiced = new Set();
  for (const [vol, bank] of Object.entries(ctx.window.ipasBank)) {
    for (const q of bank.filter(q => q.src === 'extension')) assert(ctx.window.SyncCore.isQid(q.id));
    const draw = code => run(`drawRound(parseLevel('${vol}-${code}'),window.ipasBank.${vol}).map(byId)`);
    for (let i=vol.startsWith('L1')?75:76; i<=79; i++) {
      const qs = draw('N'+i);
      assert.equal(new Set(qs).size,7);
      assert(qs.every(q=>q.src===['new116','sim','guide','official','extension'][i-75]));
    }
    for (const exam of run(`books.${vol}.exams`)) {
      const qs = draw('exam-'+exam);
      assert.equal(qs.length,50);
      assert(qs.every((q,i)=>q.src==='official' && q.n===i+1 && q.exam===exam));
    }
    if (!['L22','L23'].includes(vol)) continue;
    for (const [i, [,start,end]] of run(`drills.${vol}.entries()`)) {
      const qs = draw('N8'+i);
      assert.equal(qs.length,end-start+1);
      for (const q of qs) {
        assert(['Python','SQL'].includes(q.type));
        practiced.add(q.id);
      }
    }
    for(let i=0;i<100;i++) {
      const qs = draw('exam-000-'+(i%2+1));
      assert.equal(new Set(qs).size,50);
      assert(qs.every(q=>['sim','extension'].includes(q.src)));
      assert.equal(qs.filter(q=>['Python','SQL'].includes(q.type)).length,12+i%2);
      assert(!qs.some(q=>q.src==='sim' && /程式/.test(q.type)));
      const pair = qs.filter(q=>q.src==='extension' && q.group);
      assert.equal(pair.length,2);
      assert.equal(qs.indexOf(pair[1]),qs.indexOf(pair[0])+1);
    }
  }
  assert.equal(practiced.size,60);
  location.hash = '#L2/L23-exam-000-2/quiz';
  await run('render()');
  for (const id of read('L23-exam-000-2:draft').picks) {
    click({choice: String(run(`byId('${id}').answer`))});
    click({action:'next'});
  }
  click({action:'submit'});
  assert.equal(read('L23-exam-000-2:result').score,50);
  await run('render()');
  assert.match(main.innerHTML,/100 分/);
  console.log('Passed: sources, 19 past papers, 60 programs, 200 mock draws and submission.');
  console.log('Passed: glossary filters, learned marks, practice rounds.');
  console.log('Passed: immediate wrong-answer logging, no double count, review, 50 questions, results, timeout, late-click rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });
