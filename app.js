'use strict';

// 鞋貓劍客 AI 修練場：抽題、作答、計分與本機存檔。題庫在 data/<冊別>.js，用到才載入。
const main = document.getElementById('main');
const mistakeCount = document.getElementById('mistake-count');
const letters = 'ABCD';
const memory = new Map();
const ROUND = 7;          // 每關每輪題數
const FINAL_ROUND = 10;   // 總複習每輪題數
const pins = {
  L1: [[23, 50], [74, 27]],
  L2: [[26, 45], [52, 33], [81, 53]],
};
const examMinutes = { L1: 75, L2: 90 };

// ---------- storage ----------
function read(key, fallback) {
  if (memory.has(key)) return memory.get(key);
  try {
    return JSON.parse(localStorage.getItem('ipas:' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem('ipas:' + key);
    else localStorage.setItem('ipas:' + key, JSON.stringify(value));
  } catch {
    // 私密模式等情況下只留在記憶體
  }
}

// ---------- question bank ----------
const loading = {};
function loadBook(vol) {
  if (window.ipasBank?.[vol]) return Promise.resolve(window.ipasBank[vol]);
  loading[vol] ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `data/${vol}.js`;
    script.onload = () => resolve(window.ipasBank[vol]);
    script.onerror = () => { delete loading[vol]; reject(new Error(vol)); };
    document.head.append(script);
  });
  return loading[vol];
}
const volOf = id => id.match(/L\d\d/)[0];
const byId = id => window.ipasBank?.[volOf(id)]?.find(q => q.id === id);

// ---------- routes ----------
// #home · #L1 · #L1/L11-ch01[/quiz|/results] · #L1/L11-final · #L1/L11-exam-115-4 · #mistakes[/quiz|/results]
function route() {
  const [first, id = '', screen = ''] = location.hash.slice(1).split('/');
  if (first === 'mistakes') return { world: null, special: 'mistakes', id: '', screen: id };
  return { world: worlds[first] ? first : null, special: null, id, screen };
}
const path = (...parts) => '#' + parts.filter(Boolean).join('/');
const worldOfBook = vol => Object.keys(worlds).find(w => worlds[w].books.includes(vol));
const parseLevel = id => {
  const m = id.match(/^(L\d\d)-(ch\d\d|final|exam-(\d{3}-\d))$/);
  if (!m || !books[m[1]]) return null;
  const book = books[m[1]];
  if (m[2] === 'final') return { kind: 'final', book, id };
  if (m[3]) return book.exams.includes(m[3]) ? { kind: 'exam', book, exam: m[3], id } : null;
  const chapter = book.chapters.find(c => c.id === id);
  return chapter ? { kind: 'chapter', book, chapter, id } : null;
};

const record = id => read(id + ':result', null);
const roundSize = level => level.kind === 'chapter' ? Math.min(ROUND, level.chapter.total) : level.kind === 'final' ? FINAL_ROUND : 50;
const passMark = n => Math.ceil(n * 5 / 7);
const mastered = level => { const r = record(level.id); return r && r.best >= passMark(r.total); };
const chapterLevels = book => book.chapters.map(c => parseLevel(c.id));
const bookDone = book => chapterLevels(book).every(l => record(l.id));
const bookBadge = book => chapterLevels(book).every(mastered);

// ---------- small helpers ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const back = (href, label) => `<a class="back" href="${href}">← ${label}</a>`;
const avatar = (size = 34) => `<img class="avatar" src="assets/puss-head.svg" alt="" width="${size}" height="${size}">`;
const say = text => `<p class="puss-line">${avatar()}<span>${text}</span></p>`;
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function mistakes() { return read('mistakes', {}); }
function markMistake(id, wrong) {
  const m = mistakes();
  if (wrong) m[id] = (m[id] || 0) + 1; else delete m[id];
  write('mistakes', m);
  updateMistakeCount();
}
function updateMistakeCount() {
  const n = Object.keys(mistakes()).length;
  mistakeCount.hidden = !n;
  mistakeCount.textContent = n;
}
const sourceLabel = q => q.src === 'official' ? '公告試題' : q.src === 'guide' ? '學習指引' : '模擬題';
const formatTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- screens ----------
function home() {
  return `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow"><span aria-hidden="true">✦</span> iPAS AI 應用規劃師・初級／中級</p>
        <h1 id="hero-title">鞋貓劍客<br><span>AI 修練場</span></h1>
        <p>跟著鞋貓劍客闖關，練習歷屆公告試題、學習指引練習題與模擬題。每題都有解析，錯題自動收進錯題本。</p>
        <button type="button" class="button" data-action="choose-world">選擇修練地圖 <span aria-hidden="true">↓</span></button>
      </div>
      <div class="hero-art"><img src="assets/puss.svg" alt="羊毛氈風格的鞋貓劍客，戴羽毛帽、披紅圍巾，一手舉木劍、一手拿著寫有 AI 的卷軸" width="420" height="500"></div>
    </section>
    <section class="selection" id="worlds" aria-labelledby="worlds-title">
      <div class="section-heading"><h2 id="worlds-title" tabindex="-1">選擇鑑定級別</h2>
        <p>共 ${Object.values(books).reduce((n, b) => n + b.total, 0)} 題</p></div>
      <div class="world-grid">${Object.entries(worlds).map(([key, w]) => `
        <a class="world-card" href="${path(key)}" data-world="${key}">
          <div class="world-copy">
            <span class="pill">${w.label}</span>
            <h3>${w.title}</h3>
            <p>${w.books.map(v => books[v].title).join('・')}</p>
            <span class="world-cta">進入地圖 <i aria-hidden="true">→</i></span>
          </div>
          <img src="assets/${w.image}.svg" alt="" width="1120" height="720">
        </a>`).join('')}
      </div>
    </section>`;
}

function map(key) {
  const w = worlds[key];
  const wb = w.books.map(v => books[v]);
  const badges = wb.filter(bookBadge).length;
  return `
    <article class="inner" data-world="${key}">
      ${back('#home', '鑑定級別')}
      <section class="map-hero">
        <div class="map-title">
          <span class="pill">${w.label}</span><h1>${w.title}</h1>
          <p>${w.intro}</p>
          ${say(key === 'L1' ? '每章都是一座練功場，答對 7 題中的 5 題就算精熟喵！' : '中級題目比較長，記得先看清楚程式和圖表再出劍喵！')}
        </div>
        <div class="map-image">
          <img src="assets/${w.image}.svg" alt="" width="1120" height="720">
          <nav class="map-pins" aria-label="地圖站點">
            ${wb.map((b, i) => `<a class="pin ${bookBadge(b) ? 'earned' : ''}" href="${path(key, 'zone-' + b.id)}" style="left:${pins[key][i][0]}%;top:${pins[key][i][1]}%" aria-label="${b.zone}：${b.title}${bookBadge(b) ? '，已取得徽章' : ''}">${bookBadge(b) ? '★' : i + 1}</a>`).join('')}
          </nav>
        </div>
      </section>
      <details class="guide panel">
        <summary>修練指南</summary>
        <p>每一章是一關，每次從該章題庫隨機抽 7 題（題庫不足 7 題時全部作答），首次作答答對 5／7 以上即精熟。一科的所有章節都精熟就能拿到徽章；所有章節都完成後，會開放該科的「總複習」。「歷屆試卷」可以隨時挑戰，依正式考試的題數與時間計時（初級每科 75 分鐘、中級每科 90 分鐘，每科 70 分及格）。所有紀錄只存在這台電腦的瀏覽器。</p>
      </details>
      <section class="selection" aria-labelledby="stations-title">
        <div class="section-heading">
          <h2 id="stations-title">修練關卡</h2>
          <p class="progress-text">徽章 ${badges} / ${wb.length}</p>
        </div>
        <div class="zones">${wb.map((b, i) => zone(key, b, i)).join('')}</div>
      </section>
    </article>`;
}

function zone(key, b, i) {
  const done = chapterLevels(b).filter(l => record(l.id)).length;
  const finalOpen = bookDone(b);
  return `
    <section class="zone" id="zone-${b.id}" tabindex="-1" aria-labelledby="zone-title-${b.id}">
      <div class="zone-head"><span class="landmark" aria-hidden="true">${b.symbol}</span>
        <div><h3 id="zone-title-${b.id}">${i + 1}. ${b.zone}</h3><p>${b.short}・${b.title}</p></div>
        ${bookBadge(b) ? '<span class="earned-label" title="已取得徽章" aria-label="已取得徽章">★</span>' : ''}
      </div>
      <p class="zone-progress">章節 ${done} / ${b.chapters.length}・${b.total} 題</p>
      ${b.chapters.map(c => {
        const r = record(c.id);
        return `<a class="mission-link" href="${path(key, c.id)}">
          <span><strong>第 ${c.number} 章　${esc(c.title)}</strong><small>${c.code}・${c.total} 題</small></span>
          <span class="state">${r ? (mastered(parseLevel(c.id)) ? '★ 精熟' : '✓ 完成') : '→'}</span></a>`;
      }).join('')}
      ${finalOpen ? `<a class="mission-link final" href="${path(key, b.id + '-final')}"><span><strong>🏆 ${b.title}總複習</strong><small>全科隨機 ${FINAL_ROUND} 題</small></span><span class="state">${record(b.id + '-final') ? (mastered(parseLevel(b.id + '-final')) ? '★ 精熟' : '✓ 完成') : '→'}</span></a>`
        : `<div class="locked"><span><strong>🏆 ${b.title}總複習</strong><small>完成全部章節後開放</small></span><span aria-hidden="true">🔒</span></div>`}
      <details class="exams"><summary>📜 歷屆試卷（${b.exams.length} 份）</summary>
        ${b.exams.map(e => {
          const r = record(`${b.id}-exam-${e}`);
          return `<a class="mission-link" href="${path(key, `${b.id}-exam-${e}`)}"><span><strong>${e.replace('-', ' 年第 ')} 次公告試題</strong><small>50 題・${examMinutes[key]} 分鐘</small></span><span class="state">${r ? `最佳 ${r.best * 2} 分` : '→'}</span></a>`;
        }).join('')}
      </details>
    </section>`;
}

function levelTitle(level) {
  if (level.kind === 'chapter') return `第 ${level.chapter.number} 章　${esc(level.chapter.title)}`;
  if (level.kind === 'final') return `${level.book.title}總複習`;
  return `${level.exam.replace('-', ' 年第 ')} 次公告試題・${level.book.title}`;
}

function intro(key, level) {
  const draft = read(level.id + ':draft', null);
  const r = record(level.id);
  const n = roundSize(level);
  const c = level.chapter;
  const desc = level.kind === 'chapter'
    ? `本章題庫共 ${c.total} 題：公告試題 ${c.official} 題、學習指引 ${c.guide} 題、模擬題 ${c.sim} 題。每次隨機抽 ${n} 題，答對 ${passMark(n)} 題以上即精熟。`
    : level.kind === 'final'
      ? `從《${level.book.title}》全部 ${level.book.total} 題中隨機抽 ${n} 題，答對 ${passMark(n)} 題以上即精熟。`
      : `50 題單選、限時 ${examMinutes[key]} 分鐘、每題 2 分，單科 70 分及格。時間到自動交卷，交卷後可看成績與解析。`;
  return `
    <article class="inner narrow" data-world="${key}">
      ${back(path(key), worlds[key].title)}
      <section class="panel mission-panel">
        <span class="pill">${level.book.short}・${level.kind === 'chapter' ? level.chapter.code : level.kind === 'final' ? '總複習' : '歷屆試卷'}</span>
        <h1>${levelTitle(level)}</h1>
        <p>${desc}</p>
        ${say(level.kind === 'exam' ? '這是正式比試！不會提示，交卷後我再陪你檢討喵。' : '卡住的時候可以叫我出劍，幫你刪掉一個錯誤選項喵！')}
        ${r ? `<p class="notice">最佳成績 ${level.kind === 'exam' ? `${r.best * 2} 分` : `${r.best} / ${r.total}${mastered(level) ? '・★ 精熟' : ''}`}</p>` : ''}
        <div class="actions">
          <a class="button" href="${path(key, level.id, 'quiz')}">${draft ? '繼續作答' : r ? '再挑戰一次' : '開始挑戰'} →</a>
          ${r ? `<a class="secondary" href="${path(key, level.id, 'results')}">上次結果</a>` : ''}
          ${draft ? `<button type="button" class="secondary" data-action="restart">重新抽題</button>` : ''}
        </div>
      </section>
    </article>`;
}

// ---------- drawing a round ----------
function drawRound(level, bank) {
  if (level.kind === 'exam') {
    return bank.filter(q => q.exam === level.exam).sort((a, b) => a.n - b.n).map(q => q.id);
  }
  const pool = level.kind === 'chapter' ? bank.filter(q => q.ch === level.id) : bank;
  const n = roundSize(level);
  const official = shuffle(pool.filter(q => q.src === 'official'));
  const others = shuffle(pool.filter(q => q.src !== 'official'));
  const wantOthers = Math.min(others.length, Math.max(n - official.length, Math.round(n * 3 / 7)));
  const picks = [...others.slice(0, wantOthers), ...official.slice(0, n - wantOthers)];
  return shuffle(picks).map(q => q.id);
}

function startDraft(key, level, bank) {
  const draft = { picks: drawRound(level, bank), index: 0, answers: [], removed: [], started: Date.now() };
  write(level.id + ':draft', draft);
  return draft;
}

function currentDraft(level, bank) {
  const d = read(level.id + ':draft', null);
  if (d && d.picks.every(id => bank.some(q => q.id === id))) return d;
  return null;
}

// ---------- question rendering ----------
function questionBody(q) {
  return `${q.group ? `<div class="group-context"><p class="group-label">題組情境</p>${q.group}</div>` : ''}
    <div class="stem" tabindex="-1">${q.stem}</div>`;
}

function feedback(q, picked) {
  const ok = picked === q.answer;
  return `<div class="feedback ${ok ? 'good' : 'bad'}" aria-live="polite" tabindex="-1">
    <strong>${ok ? '答對了，好劍法！' : `正確答案是 (${letters[q.answer]})`}</strong>
    <div class="explain">${q.explain}</div>
    <p class="source">出處：${esc(q.ref)}${q.section ? `・對應教材 ${esc(q.section)}` : ''}${q.topic ? `・考點：${esc(q.topic)}` : ''}</p>
  </div>`;
}

function quiz(key, level, bank) {
  const draft = currentDraft(level, bank) || startDraft(key, level, bank);
  const total = draft.picks.length;
  const q = byId(draft.picks[draft.index]);
  const picked = draft.answers[draft.index];
  const exam = level.kind === 'exam';
  const answered = picked !== undefined && picked !== null && !exam;
  const removed = draft.removed[draft.index] ?? -1;
  return `
    <article class="inner narrow" data-world="${key}">
      ${back(path(key, level.id), '關卡首頁')}
      <section class="panel quiz">
        <span class="pill">${levelTitle(level)}</span>
        <div class="question-top"><span>第 ${draft.index + 1} / ${total} 題</span>
          ${exam ? '<span class="timer" id="timer"></span>' : ''}
          <span class="tag">${sourceLabel(q)}${q.type && q.src === 'sim' ? '・' + esc(q.type) : ''}</span></div>
        <progress value="${exam ? draft.answers.filter(a => a !== undefined && a !== null).length : draft.index + Number(answered)}" max="${total}" aria-label="作答進度"></progress>
        ${questionBody(q)}
        <div class="options">${q.options.map((html, i) => {
          const cls = answered ? (i === q.answer ? 'right' : i === picked ? 'wrong' : '') : exam && i === picked ? 'chosen' : '';
          const gone = !answered && !exam && i === removed;
          return `<button class="option ${cls} ${gone ? 'struck' : ''}" data-choice="${i}" type="button" ${answered || gone ? 'disabled' : ''} aria-pressed="${exam ? i === picked : 'false'}">
            <strong>${letters[i]}</strong><span class="option-text">${html}</span>
            ${answered && i === q.answer ? '<span class="answer-icon" aria-label="正確答案">✓</span>' : answered && i === picked ? '<span class="answer-icon" aria-label="你的答案">×</span>' : ''}
            ${gone ? '<span class="sr-only">（鞋貓已刪除這個選項）</span>' : ''}
          </button>`;
        }).join('')}</div>
        ${answered ? feedback(q, picked) : ''}
        <div class="quiz-actions">
          ${exam ? `
            <button type="button" class="secondary" data-action="prev" ${draft.index === 0 ? 'disabled' : ''}>← 上一題</button>
            ${draft.index < total - 1 ? `<button type="button" class="button" data-action="next">下一題 →</button>` : ''}
            <button type="button" class="${draft.index === total - 1 ? 'button' : 'secondary'}" data-action="submit">交卷</button>
            <details class="jump"><summary>題號總覽</summary><div class="jump-grid">${draft.picks.map((_, i) => `<button type="button" data-jump="${i}" class="${draft.answers[i] !== undefined && draft.answers[i] !== null ? 'done' : ''} ${i === draft.index ? 'here' : ''}">${i + 1}</button>`).join('')}</div></details>`
          : answered ? `<button type="button" class="button" data-action="next">${draft.index === total - 1 ? '查看結果' : '下一題'} →</button>`
            : `<button type="button" class="secondary" data-action="hint" ${removed >= 0 ? 'disabled' : ''}>${removed >= 0 ? '已刪去一個錯誤選項' : '🗡 請鞋貓刪一個錯誤選項'}</button>`}
        </div>
      </section>
    </article>`;
}

function results(key, level) {
  const r = record(level.id);
  if (!r) return null;
  const exam = level.kind === 'exam';
  const review = r.picks.map((id, i) => {
    const q = byId(id);
    if (!q || r.answers[i] === q.answer) return '';
    return `<details><summary>${i + 1}. ${esc(q.ref)}${r.answers[i] === undefined || r.answers[i] === null ? '（未作答）' : ''}</summary>
      ${questionBody(q)}
      <ol class="review-options" type="A">${q.options.map((o, j) => `<li class="${j === q.answer ? 'right' : j === r.answers[i] ? 'wrong' : ''}">${o}</li>`).join('')}</ol>
      ${feedback(q, r.answers[i])}</details>`;
  }).join('');
  const score = exam ? r.score * 2 : r.score;
  const passed = exam ? score >= 70 : r.score >= passMark(r.total);
  return `
    <article class="inner narrow" data-world="${key}">
      ${back(path(key), worlds[key].title)}
      <section class="panel results">
        <span class="pill">${levelTitle(level)}</span>
        <img class="result-art" src="assets/puss.svg" alt="" width="140" height="167">
        <h1>${passed ? (exam ? '及格！劍術大成！' : '恭喜精熟！') : '修練完成！'}</h1>
        <p class="score">${exam ? `${score} 分` : `${r.score} / ${r.total}`}</p>
        <p class="muted">${exam ? `${r.timedOut ? '時間到，已自動交卷。' : ''}答對 ${r.score} / 50 題，用時 ${formatTime(r.seconds || 0)}，最佳 ${r.best * 2} 分。${passed ? '' : '70 分及格，再練一下就到了！'}` : `本次答對 ${r.score} 題，最佳 ${r.best} 題。${passed ? '' : `答對 ${passMark(r.total)} 題以上就能精熟。`}`}答錯的題目已收進錯題本。</p>
        <div class="actions">
          <a class="button" href="${path(key)}">回到地圖 →</a>
          <a class="secondary" href="${path(key, level.id, 'quiz')}" data-action="again">再次挑戰</a>
        </div>
        ${review ? `<section class="review"><h2>檢討答錯的題目</h2>${review}</section>` : '<p class="notice">全部答對，太厲害了喵！</p>'}
      </section>
    </article>`;
}

// ---------- mistakes ----------
function mistakesPage() {
  const m = mistakes();
  const ids = Object.keys(m);
  const perBook = Object.values(books).map(b => ({ b, n: ids.filter(id => volOf(id) === b.id).length }));
  return `
    <article class="inner narrow">
      ${back('#home', '首頁')}
      <section class="panel mission-panel">
        <span class="pill">錯題本</span>
        <h1>鞋貓的錯題本</h1>
        <p>闖關答錯時立即記錄，歷屆試卷在交卷時記錄。練習答對就會移出。目前共 ${ids.length} 題。</p>
        <ul class="book-counts">${perBook.map(({ b, n }) => `<li><span>${b.short}・${b.title}</span><strong>${n} 題</strong></li>`).join('')}</ul>
        <div class="actions">
          ${ids.length ? `<a class="button" href="#mistakes/quiz">練習錯題（每次最多 10 題）→</a>` : say('目前沒有錯題，去地圖闖關吧喵！')}
          ${ids.length ? '<button type="button" class="secondary" data-action="clear-mistakes">清空錯題本</button>' : ''}
        </div>
      </section>
    </article>`;
}
const mistakeLevel = { kind: 'mistakes', id: 'mistakes' };

function mistakeQuiz() {
  let d = read('mistakes:draft', null);
  if (!d || !d.picks.every(byId)) {
    const ids = shuffle(Object.keys(mistakes())).slice(0, 10);
    if (!ids.length) return mistakesPage();
    d = { picks: ids, index: 0, answers: [], removed: [] };
    write('mistakes:draft', d);
  }
  const q = byId(d.picks[d.index]);
  const picked = d.answers[d.index];
  const answered = picked !== undefined && picked !== null;
  const removed = d.removed[d.index] ?? -1;
  return `
    <article class="inner narrow">
      ${back('#mistakes', '錯題本')}
      <section class="panel quiz">
        <span class="pill">錯題練習・${books[volOf(q.id)].title}</span>
        <div class="question-top"><span>第 ${d.index + 1} / ${d.picks.length} 題</span><span class="tag">${sourceLabel(q)}</span></div>
        <progress value="${d.index + Number(answered)}" max="${d.picks.length}" aria-label="作答進度"></progress>
        ${questionBody(q)}
        <div class="options">${q.options.map((html, i) => {
          const cls = answered ? (i === q.answer ? 'right' : i === picked ? 'wrong' : '') : '';
          const gone = !answered && i === removed;
          return `<button class="option ${cls} ${gone ? 'struck' : ''}" data-choice="${i}" type="button" ${answered || gone ? 'disabled' : ''}>
            <strong>${letters[i]}</strong><span class="option-text">${html}</span>
            ${answered && i === q.answer ? '<span class="answer-icon" aria-label="正確答案">✓</span>' : answered && i === picked ? '<span class="answer-icon" aria-label="你的答案">×</span>' : ''}</button>`;
        }).join('')}</div>
        ${answered ? feedback(q, picked) : ''}
        <div class="quiz-actions">
          ${answered ? `<button type="button" class="button" data-action="next">${d.index === d.picks.length - 1 ? '完成' : '下一題'} →</button>`
            : `<button type="button" class="secondary" data-action="hint" ${removed >= 0 ? 'disabled' : ''}>${removed >= 0 ? '已刪去一個錯誤選項' : '🗡 請鞋貓刪一個錯誤選項'}</button>`}
        </div>
      </section>
    </article>`;
}

// ---------- render ----------
let timerHandle = null;
let renderVersion = 0;
async function render(focus = null) {
  const version = ++renderVersion;
  const hash = location.hash;
  clearInterval(timerHandle);
  updateMistakeCount();
  const { world, special, id, screen } = route();
  try {
    if (special) {
      if (screen === 'quiz') {
        const picks = read('mistakes:draft', null)?.picks ?? [];
        const volumes = new Set([...Object.keys(mistakes()), ...picks].map(volOf));
        await Promise.all([...volumes].map(loadBook));
        if (version !== renderVersion || hash !== location.hash) return;
      }
      main.innerHTML = screen === 'quiz' ? mistakeQuiz() : mistakesPage();
    } else if (!world) {
      main.innerHTML = home();
    } else {
      const level = parseLevel(id);
      if (!level || worldOfBook(level.book.id) !== world || (level.kind === 'final' && !bookDone(level.book))) {
        main.innerHTML = map(world);
      } else if (screen === 'quiz' || screen === 'results') {
        main.innerHTML = `<p class="loading">${avatar()} 鞋貓正在搬題庫……</p>`;
        const bank = await loadBook(level.book.id);
        if (version !== renderVersion || hash !== location.hash) return;
        main.innerHTML = screen === 'quiz' ? quiz(world, level, bank) : (results(world, level) ?? intro(world, level));
      } else {
        main.innerHTML = intro(world, level);
      }
    }
  } catch {
    if (version !== renderVersion || hash !== location.hash) return;
    main.innerHTML = `<section class="panel"><h1>題庫載入失敗</h1><p>請確認 data 資料夾和網頁放在一起，再重新整理一次。</p></section>`;
  }
  startTimer();
  if (focus === 'route') {
    const target = id && id.startsWith('zone-') ? document.getElementById(id) : null;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  } else if (focus) {
    const el = main.querySelector(focus);
    el?.focus({ preventScroll: focus === '.feedback' ? false : true });
    if (focus === '.stem') window.scrollTo(0, main.querySelector('.quiz')?.offsetTop - 12 || 0);
    if (focus === '.feedback') el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function startTimer() {
  const el = document.getElementById('timer');
  if (!el) return;
  const hash = location.hash;
  const { world, id } = route();
  const level = parseLevel(id);
  const tick = () => {
    if (location.hash !== hash) return;
    const draft = read(id + ':draft', null);
    if (!draft) return;
    const left = Math.ceil((examDeadline(world, draft) - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(timerHandle);
      finish(world, level, draft, true);
      return;
    }
    el.textContent = `剩餘 ${formatTime(left)}`;
    el.classList.toggle('urgent', left <= 300);
  };
  timerHandle = setInterval(tick, 1000);
  tick();
}

function examDeadline(key, draft) {
  return draft.started + examMinutes[key] * 60_000;
}

function finish(key, level, draft, timedOut = false) {
  const picks = draft.picks.map(byId);
  const score = picks.filter((q, i) => draft.answers[i] === q.answer).length;
  const prev = record(level.id);
  const exam = level.kind === 'exam';
  picks.forEach((q, i) => {
    if (draft.answers[i] !== q.answer && (exam || !draft.logged?.[i])) markMistake(q.id, true);
  });
  write(level.id + ':result', {
    score, total: picks.length, best: Math.max(prev?.best ?? 0, score),
    answers: draft.answers, picks: draft.picks, at: Date.now(),
    seconds: exam ? Math.min(examMinutes[key] * 60, Math.round((Date.now() - draft.started) / 1000)) : undefined,
    timedOut,
  });
  write(level.id + ':draft', null);
  location.hash = path(key, level.id, 'results');
}

main.addEventListener('click', event => {
  const target = event.target.closest('[data-action],[data-choice],[data-jump]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'choose-world') {
    document.getElementById('worlds-title').focus({ preventScroll: true });
    document.getElementById('worlds').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  if (action === 'clear-mistakes') {
    if (confirm('確定要清空錯題本嗎？')) { write('mistakes', {}); write('mistakes:draft', null); render(); }
    return;
  }
  const { world, special, id } = route();

  if (special) {
    const d = read('mistakes:draft', null);
    if (!d) return;
    const q = byId(d.picks[d.index]);
    if (target.dataset.choice !== undefined && d.answers[d.index] == null) {
      d.answers[d.index] = Number(target.dataset.choice);
      markMistake(q.id, d.answers[d.index] !== q.answer);
      write('mistakes:draft', d);
      render('.feedback');
    } else if (action === 'hint') {
      d.removed[d.index] = pickWrong(q, d.removed[d.index]);
      write('mistakes:draft', d);
      render();
    } else if (action === 'next') {
      if (d.index === d.picks.length - 1) {
        write('mistakes:draft', null);
        location.hash = '#mistakes';
      } else {
        d.index++;
        write('mistakes:draft', d);
        render('.stem');
      }
    }
    return;
  }

  const level = parseLevel(id);
  if (!level) return;
  if (action === 'restart' || action === 'again') {
    write(level.id + ':draft', null);
    if (action === 'restart') location.hash = path(world, level.id, 'quiz');
    return;
  }
  const draft = read(level.id + ':draft', null);
  if (!draft) return;
  const q = byId(draft.picks[draft.index]);
  const exam = level.kind === 'exam';
  if (exam && Date.now() >= examDeadline(world, draft)) {
    finish(world, level, draft, true);
    return;
  }

  if (target.dataset.choice !== undefined) {
    if (!exam && draft.answers[draft.index] != null) return;
    draft.answers[draft.index] = Number(target.dataset.choice);
    if (!exam) {
      markMistake(q.id, draft.answers[draft.index] !== q.answer);
      (draft.logged ??= [])[draft.index] = true;
    }
    write(level.id + ':draft', draft);
    render(exam ? null : '.feedback');
  } else if (target.dataset.jump !== undefined) {
    draft.index = Number(target.dataset.jump);
    write(level.id + ':draft', draft);
    render('.stem');
  } else if (action === 'hint' && !exam) {
    draft.removed[draft.index] = pickWrong(q, draft.removed[draft.index]);
    write(level.id + ':draft', draft);
    render();
  } else if (action === 'prev' && draft.index > 0) {
    draft.index--;
    write(level.id + ':draft', draft);
    render('.stem');
  } else if (action === 'next') {
    if (!exam && draft.index === draft.picks.length - 1) {
      finish(world, level, draft);
    } else if (draft.index < draft.picks.length - 1) {
      draft.index++;
      write(level.id + ':draft', draft);
      render('.stem');
    }
  } else if (action === 'submit') {
    const blank = draft.picks.filter((_, i) => draft.answers[i] == null).length;
    const submitted = !blank || confirm(`還有 ${blank} 題沒有作答，確定要交卷嗎？`);
    const timedOut = Date.now() >= examDeadline(world, draft);
    if (submitted || timedOut) finish(world, level, draft, timedOut);
  }
});

function pickWrong(q, current) {
  if (current !== undefined && current !== null && current >= 0) return current;
  const wrong = [0, 1, 2, 3].filter(i => i !== q.answer);
  return wrong[Math.floor(Math.random() * wrong.length)];
}

document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', () => render('route'));
render(location.hash ? 'route' : null);
