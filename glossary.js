'use strict';
/* 名詞小教室：#terms 是名詞卡片，#terms/term-001 直接看某一張，#terms/term-001/quiz 練相關題目。
   資料在 data/glossary.js（由 tools/build_glossary.js 產生），用到才載入。作答、錯題和同步沿用 app.js 與 store.js。 */
const termView = { middle:false, star: 3, text: '' };      // star：3、2、1、all 全部、todo 還沒懂
let glossaryLoading = null;
function loadGlossary() {
  if (window.ipasGlossary) return Promise.resolve(window.ipasGlossary);
  glossaryLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'data/glossary.js';
    script.onload = () => resolve(window.ipasGlossary);
    script.onerror = () => { glossaryLoading = null; reject(new Error('glossary')); };
    document.head.append(script);
  });
  return glossaryLoading;
}
function setTermTrack(id) {
  const middle = id === 'advanced' || (id.startsWith('term-') && Number(id.slice(5)) >= 201);
  if (middle !== termView.middle) Object.assign(termView, {middle, star: middle ? 'all' : 3, text:''});
}
const termGroups = () => window.ipasGlossary?.groups.filter(g => !!g.middle === termView.middle) ?? [];
const allTerms = () => termGroups().flatMap(g => g.terms);
const termOf = id => window.ipasGlossary?.groups.flatMap(g => g.terms).find(t => t.id === id);
const knownTerms = () => new Set(read('terms', []));
const starText = n => '★'.repeat(n);

function termShown(t, known) {
  const text = termView.text.trim().toLowerCase();
  if (text) return [t.name, t.en, t.plain].some(s => s.toLowerCase().includes(text));   // 搜尋時不管重要度，全部都找
  return termView.star === 'all' || (termView.star === 'todo' ? !known.has(t.id) : t.star === termView.star);
}

const knownButton = (t, on) => `<button type="button" class="secondary unsure" data-action="term-known" data-id="${t.id}" aria-pressed="${on}" aria-label="${esc(t.name)}：${on ? '已懂，按一下取消' : '標記為懂了'}">${on ? '★ 懂了' : '☆ 標記懂了'}</button>`;

function termCard(t, known) {
  const level = parseLevel('term-' + t.id), r = record(level.id), draft = read(level.id + ':draft', null);
  const mixups = window.ipasGlossary.pairs.filter(p => p[0] === t.id || p[1] === t.id).map(p => {
    const [other, mine, theirs] = p[0] === t.id ? [p[1], p[2], p[3]] : [p[0], p[3], p[2]];
    const o = termOf(other);
    return `<li><span><b>${esc(t.name)}</b>：${esc(mine)}</span><span><a href="#terms/term-${o.id}">${esc(o.name)}</a>：${esc(theirs)}</span></li>`;
  }).join('');
  return `<article class="term" id="term-${t.id}" tabindex="-1" aria-labelledby="term-name-${t.id}">
    <header><h3 id="term-name-${t.id}">${esc(t.name)}</h3><span class="tag" title="約 ${t.seen} 題提到"><span class="sr-only">重要度 ${t.star} 顆星，</span><span aria-hidden="true">${starText(t.star)}</span>・${t.seen} 題提到</span></header>
    ${t.en ? `<p class="term-en">${esc(t.en)}</p>` : ''}
    <p class="term-plain">${esc(t.plain)}</p>
    <p class="term-example"><strong>例子</strong>${esc(t.example)}</p>
    <div class="term-mix"><strong>容易搞混</strong><ul>${mixups}</ul></div>
    <div class="actions"><a class="button" href="${path('terms', level.id, 'quiz')}" aria-label="${draft ? '繼續練' : '練'}「${esc(t.name)}」的相關題目">${draft ? '繼續練題' : `練 ${roundSize(level)} 題`} →</a>
      ${knownButton(t, known.has(t.id))}
      ${r ? `<a class="term-last" href="${path('terms', level.id, 'results')}">上次 ${r.score} / ${r.total}</a>` : ''}</div>
  </article>`;
}

function termList() {
  const known = knownTerms();
  let n = 0;
  const html = termGroups().map(g => {
    const terms = g.terms.filter(t => termShown(t, known)).sort((a, b) => b.seen - a.seen);
    n += terms.length;
    return terms.length ? `<section class="term-group"><h2>${esc(g.title)}</h2><div class="term-grid">${terms.map(t => termCard(t, known)).join('')}</div></section>` : '';
  }).join('');
  return `<p class="muted" role="status">${termView.text.trim() ? `從全部名詞找到 ${n} 個` : `目前顯示 ${n} 個`}</p>
    ${html || `<p class="notice">${termView.text.trim() ? '找不到這個名詞，換個字試試看。' : '這裡的名詞都懂了，太厲害了喵！'}</p>`}`;
}

const termProgress = () => {
  const known = knownTerms(), all = allTerms();
  const count = list => `${list.filter(t => known.has(t.id)).length} / ${list.length}`;
  return `已懂 ${count(all)}・其中 ★★★ ${count(all.filter(t => t.star === 3))}`;
};

function termsPage() {
  const all = allTerms(), of = n => all.filter(t => t.star === n).length;
  const tab = (value, label) => `<button type="button" class="secondary" data-action="term-filter" data-star="${value}" aria-pressed="${termView.star === value}">${label}</button>`;
  const tier = termView.middle ? 'L2' : 'L1';
  return `<article class="inner" data-world="${tier}">
    ${back('#'+tier, worlds[tier].title)}
    <section class="panel mission-panel">
      <span class="pill">${termView.middle?'中級三科':'初級兩科'}・${all.length} 個名詞</span>
      <h1>名詞小教室</h1>
      <a class="secondary" href="${termView.middle?'#terms':'#terms/advanced'}">切換到${termView.middle?'初級':'中級'}名詞 →</a>
      <p>先看白話解釋和例子，再分清楚容易搞混的名詞，最後練題。能用自己的話講出來，才標記「懂了」。</p>
      <p class="progress-text" id="term-progress" role="status">${termProgress()}</p>
      <div class="term-tools">
        <div class="term-tabs" role="group" aria-label="依重要度篩選">${tab(3, `★★★ 先學（${of(3)}）`)}${tab(2, `★★（${of(2)}）`)}${tab(1, `★（${of(1)}）`)}${tab('all', '全部')}${tab('todo', '還沒懂')}</div>
        <label>搜尋名詞<input type="search" id="term-search" value="${esc(termView.text)}" placeholder="例如 RAG、召回率" autocomplete="off"></label>
      </div>
      <details class="guide"><summary>星號和解釋是怎麼來的</summary><p>星號依本級題庫中提到這個名詞的題數：★★★ 20 題以上、★★ 8–19 題、★ 7 題以下。題數包含只出現在錯誤選項或解析的情形，不等於考了幾題。白話解釋刻意簡化，不是法規或教科書的正式定義。</p></details>
    </section>
    <div id="term-list">${termList()}</div>
  </article>`;
}

/* 從別處連到某個名詞：不在目前的篩選裡就換到看得到它的那一頁 */
function openTerm(levelId) {
  const t = termOf(levelId.slice(5));
  if (t && !termShown(t, knownTerms())) { termView.text = ''; termView.star = t.star; }
}

const drawTermList = () => { document.getElementById('term-list').innerHTML = termList(); };
function termAction(target) {
  if (target.dataset.action === 'term-filter') {
    const star = target.dataset.star;
    termView.star = Number(star) || star;
    termView.text = '';
    document.getElementById('term-search').value = '';
    for (const b of main.querySelectorAll('[data-action="term-filter"]')) b.setAttribute('aria-pressed', String(b === target));
    drawTermList();
    return;
  }
  const t = termOf(target.dataset.id), on = !knownTerms().has(t.id);
  Store.term(t.id, on);
  target.outerHTML = knownButton(t, on);
  main.querySelector(`[data-action="term-known"][data-id="${t.id}"]`)?.focus({ preventScroll: true });
  const progress = document.getElementById('term-progress');
  if (progress) progress.textContent = termProgress();
}
/* 另一台改了標記：只換按鈕和進度，不重畫卡片 */
function refreshTerms() {
  const known = knownTerms();
  for (const b of main.querySelectorAll('[data-action="term-known"]')) {
    const on = known.has(b.dataset.id);
    if (b.getAttribute('aria-pressed') !== String(on)) b.outerHTML = knownButton(termOf(b.dataset.id), on);
  }
  const progress = document.getElementById('term-progress');
  if (progress) progress.textContent = termProgress();
}
document.addEventListener('input', event => {
  if (event.target.id !== 'term-search') return;
  termView.text = event.target.value;
  drawTermList();
});
