'use strict';

// 鞋貓劍客 AI 修練場：抽題、作答、計分與本機存檔。題庫在 data/<冊別>.js，用到才載入。
const main = document.getElementById('main');
const mistakeCount = document.getElementById('mistake-count');
const letters = 'ABCD';
const ROUND = 7;          // 每關每輪題數
const FINAL_ROUND = 10;   // 總複習每輪題數
const pins = {
  L1: [[23, 50], [74, 27]],
  L2: [[26, 45], [52, 33], [81, 53]],
};
const examMinutes = { L1: 75, L2: 90 };

// ---------- storage ----------
// 訪客和登入帳號的切換、存檔與同步都在 store.js
const read = (key, fallback) => Store.read(key, fallback);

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
// #home · #terms[/term-001[/quiz|/results]] · #L1 · #L1/L11-ch01[/quiz|/results] · #L1/L11-final · #L1/L11-exam-115-4 · #mistakes[/quiz|/results]
function route() {
  const [first, id = '', screen = ''] = location.hash.slice(1).split('/');
  if (['formula','lab','plan2'].includes(first)) return {special:first,id:''};
  if (first === 'plan') return { special: 'plan', id: '' };
  if (typeof Account !== 'undefined' && (first === 'account' || first === 'history')) return { special: first, id };
  if (first === 'mistakes') return { world: null, special: 'mistakes', id: '', screen: id };
  return { world: worlds[first] || first === 'terms' ? first : null, special: null, id, screen };
}
const path = (...parts) => '#' + parts.filter(Boolean).join('/');
const worldOfBook = vol => Object.keys(worlds).find(w => worlds[w].books.includes(vol));
const parseLevel = id => {
  if (id?.startsWith('term-')) {
    const term = termOf(id.slice(5));
    return term ? { kind: 'term', term, id } : null;
  }
  const m = id.match(/^(L\d\d)-(ch\d\d|N\d\d|final|exam-(\d{3}-\d))$/);
  if (!m || !books[m[1]]) return null;
  const book = books[m[1]];
  const special = specialLevel(book, m[2]);
  if (special) return { ...special, book, id };
  if (m[2] === 'final') return { kind: 'final', book, id };
  if (m[3]) return book.exams.includes(m[3]) ? { kind: 'exam', book, exam: m[3], id } : null;
  const chapter = book.chapters.find(c => c.id === id);
  return chapter ? { kind: 'chapter', book, chapter, id } : null;
};

const record = id => read(id + ':result', null);
const roundSize = level => level.kind === 'practice' ? (level.size || ROUND) : level.kind === 'term' ? Math.min(ROUND, level.term.picks.length) : level.kind === 'chapter' ? Math.min(ROUND, level.chapter.total) : level.kind === 'final' ? FINAL_ROUND : 50;
const passMark = n => Math.ceil(n * 5 / 7);
const mastered = level => { const r = record(level.id); return r && r.best >= passMark(r.total); };
const chapterLevels = book => book.chapters.map(c => parseLevel(c.id));
// Preserve progress already earned on the original map, once per browser. 只記在訪客資料，帳號的舊徽章由匯入帶入。
function keepEarned() {
  if (Store.mode !== 'guest') return;
  for (const b of [books.L11, books.L12]) {
    const key = 'before116:' + b.id;
    if (read(key, null)) continue;
    const old = chapterLevels(b).filter(l => !l.chapter.new116);
    Store.writeGuest(key, { done: old.every(l => record(l.id)), badge: old.every(mastered) });
  }
}
const bookDone = book => read("before116:" + book.id, {})?.done || chapterLevels(book).every(l => record(l.id));
const bookBadge = book => read("before116:" + book.id, {})?.badge || chapterLevels(book).every(mastered);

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
const flags = () => read('unsure', {});
const reviewIds = () => [...new Set([...Object.keys(flags()), ...Object.keys(mistakes())])];
function updateMistakeCount() {
  const n = reviewIds().length;
  mistakeCount.hidden = !n;
  mistakeCount.textContent = n;
}
const sourceLabel = q => q.src === 'extension' ? '範圍延伸・自編' + (q.type === '情境與觀念' ? '' : '・' + q.type) : q.src === 'new116' ? '116 新綱自編題' : q.src === 'official' ? '公告試題' : q.src === 'guide' ? '學習指引' : '模擬題';
const formatTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- screens ----------
function home() {
  return `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow"><span aria-hidden="true">✦</span> iPAS AI 應用規劃師・初級／中級</p>
        <h1 id="hero-title">鞋貓劍客<br><span>AI 修練場</span></h1>
        <p>跟著鞋貓劍客闖關，練習歷屆公告試題、學習指引、模擬題與 116 新綱自編題。每題都有解析，錯題自動收進錯題本。</p>
        <button type="button" class="button" data-action="choose-world">選擇修練地圖 <span aria-hidden="true">↓</span></button>
        <a class="secondary planner-link" href="#plan">116 初級考程與讀書計畫 →</a>
      </div>
      <div class="hero-art"><img src="assets/puss.svg" alt="鞋貓劍客，戴羽毛帽、披紅圍巾，一手舉木劍、一手拿著寫有 AI 的卷軸" width="420" height="500"></div>
    </section>
    <a class="term-banner panel" href="#terms"><span aria-hidden="true">📖</span><span><strong>名詞小教室</strong><small>初級 132 個、中級 36 個名詞・白話解釋、例子、易混淆比較，看完馬上練題</small></span><i aria-hidden="true">→</i></a>
    <div class="quick-study"><a href="#lab">中級程式與模考</a><a href="#formula">公式速查</a><a href="#plan2">中級讀書計畫</a></div>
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
      <details class="guide panel"><summary>加入手機主畫面與離線練習</summary>
        <p>iPhone 或 iPad 用 Safari 點「分享」→「加入主畫面」。Android 用 Chrome 選單選「安裝應用程式」或「加入主畫面」。第一次請保持連線，等題庫下載完成。</p>
        <p id="offline" role="status">正在確認離線題庫…</p>
        <p>未登入時，進度只存在目前瀏覽器，清除網站資料會移除進度。可到<a href="#account">我的紀錄</a>下載備份或登入同步。</p>
      </details>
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
      ${key === 'L1' ? '<a class="secondary planner-link" href="#plan">116 考程、考綱對照與讀書計畫 →</a> <a class="secondary planner-link" href="#terms">📖 名詞小教室 →</a>' : advancedNav()}
      <details class="guide panel">
        <summary>修練指南</summary>
        <p>每一章是一關，每次從該章題庫隨機抽 7 題（題庫不足 7 題時全部作答），一輪答對 5／7 以上即精熟。一科的所有章節都精熟就能拿到徽章；所有章節都完成後，會開放該科的「總複習」。「歷屆試卷」可以隨時挑戰，依正式考試的題數與時間計時（初級每科 75 分鐘、中級每科 90 分鐘，每科 70 分及格）。未登入時，紀錄只存在此裝置的瀏覽器。新增關卡後，已取得的徽章及已開放的總複習會保留。</p>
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
          <span><strong>${chapterTitle(c)}</strong><small>${c.new116 ? '自編補充題' : (key === 'L1' ? '舊綱 ' : '') + c.code}・${c.total} 題</small></span>
          <span class="state">${r ? (mastered(parseLevel(c.id)) ? '★ 精熟' : '✓ 完成') : '→'}</span></a>`;
      }).join('')}
      ${finalOpen ? `<a class="mission-link final" href="${path(key, b.id + '-final')}"><span><strong>🏆 ${b.title}總複習</strong><small>全科 ${FINAL_ROUND} 題・待複習優先</small></span><span class="state">${record(b.id + '-final') ? (mastered(parseLevel(b.id + '-final')) ? '★ 精熟' : '✓ 完成') : '→'}</span></a>`
        : `<div class="locked"><span><strong>🏆 ${b.title}總複習</strong><small>完成全部章節後開放</small></span><span aria-hidden="true">🔒</span></div>`}
      ${sourceMenu(key,b)}
      <details class="exams"><summary>📜 歷屆試卷（${b.exams.length} 份）</summary>
        ${b.exams.map(e => {
          const r = record(`${b.id}-exam-${e}`);
          return `<a class="mission-link" href="${path(key, `${b.id}-exam-${e}`)}"><span><strong>${e.replace('-', ' 年第 ')} 次公告試題</strong><small>50 題・${examMinutes[key]} 分鐘</small></span><span class="state">${r ? `最佳 ${r.best * 2} 分` : '→'}</span></a>`;
        }).join('')}
      </details>
    </section>`;
}

const chapterTitle = c => c.new116 ? `${c.code}　${esc(c.title)}` : `第 ${c.number} 章　${esc(c.title)}`;
function levelTitle(level) {
  if (level.mock) return `${level.book.short} · 模擬考 ${level.mock === 12 ? 'A' : 'B'}`;
  if (level.kind === 'practice') return level.title;
  if (level.kind === 'chapter') return chapterTitle(level.chapter);
  if (level.kind === 'term') return `名詞・${esc(level.term.name)}`;
  if (level.kind === 'final') return `${level.book.title}總複習`;
  return `${level.exam.replace('-', ' 年第 ')} 次公告試題・${level.book.id === 'L12' ? '生成式 AI 應用與規劃' : level.book.title}`;
}

function intro(key, level) {
  const draft = read(level.id + ':draft', null);
  const r = record(level.id);
  const n = draft?.picks.length || roundSize(level);
  const c = level.chapter;
  const desc = level.kind === 'practice'
    ? `本輪 ${n} 題，答對 ${passMark(n)} 題即精熟。${level.first ? '依序判讀程式，題組共用情境。' : '依題源隨機抽題。'}本練習不影響章節徽章。`
    : level.kind === 'chapter'
    ? `本章題庫共 ${c.total} 題：${c.new116 ? '116 新綱自編補充題，非官方試題' : `公告試題 ${c.official} 題、學習指引 ${c.guide} 題、模擬題 ${c.sim} 題、範圍延伸 ${c.extension || 0} 題`}。每次隨機抽 ${n} 題，答對 ${passMark(n)} 題以上即精熟。`
    : level.kind === 'final'
      ? `從《${level.book.title}》全部 ${level.book.total} 題中優先抽待複習題，隨機補滿 ${n} 題，答對 ${passMark(n)} 題以上即精熟。`
      : `${level.mock ? '非官方模擬卷，含 ' + level.mock + ' 題程式。' : ''}50 題單選、限時 ${examMinutes[key]} 分鐘、每題 2 分，單科 70 分及格。時間到自動交卷，交卷後可看成績與解析。`;
  return `
    <article class="inner narrow" data-world="${key}">
      ${level.first || level.mock ? back('#lab','程式判讀與模擬考') : back(path(key), worlds[key].title)}
      <section class="panel mission-panel">
        <span class="pill">${level.book.short}・${level.mock ? '模擬考' : level.kind === 'practice' ? '專題練習' : level.kind === 'chapter' ? level.chapter.code : level.kind === 'final' ? '總複習' : '歷屆試卷'}</span>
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
  if (level.mock) return drawMock(level, bank);
  if (level.kind === 'practice') return drawPractice(level, bank);
  if (level.kind === 'exam') {
    return bank.filter(q => q.src === 'official' && q.exam === level.exam).sort((a, b) => a.n - b.n).map(q => q.id);
  }
  if (level.kind === 'term') return shuffle(level.term.picks).slice(0, roundSize(level));
  const priority = level.kind === 'final' ? flags() : {};
  const first = shuffle(bank.filter(q => priority[q.id])).slice(0, roundSize(level));
  const pool = level.kind === 'chapter' ? bank.filter(q => q.ch === level.id) : bank.filter(q => !priority[q.id]);
  const n = roundSize(level) - first.length;
  const official = shuffle(pool.filter(q => q.src === 'official'));
  const others = shuffle(pool.filter(q => q.src !== 'official'));
  const wantOthers = Math.min(others.length, Math.max(n - official.length, Math.round(n * 3 / 7)));
  const picks = [...others.slice(0, wantOthers), ...official.slice(0, n - wantOthers)];
  return [...first, ...shuffle(picks)].map(q => q.id);
}

function startDraft(key, level, bank) {
  return Store.start(level.id, { picks: drawRound(level, bank), index: 0, answers: [], removed: [] });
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

function flagButton(q, examDraft) {
  const on = examDraft?.pending?.[q.id] ?? !!flags()[q.id];
  return `<button type="button" class="secondary unsure" data-action="flag" data-id="${esc(q.id)}" aria-pressed="${on}">${on ? '★ 已列入待複習' : '☆ 這題我不確定'}</button>`;
}

function coachButton(q, picked) {
  const choice = picked === null ? 'blank' : picked ?? 'unknown';
  return `<div class="coach"><button type="button" class="secondary" data-action="coach" data-id="${esc(q.id)}" data-picked="${choice}">複製給 AI 教練</button>
    <span role="status"></span></div>`;
}

function asText(html) {
  const el = document.createElement('template');
  el.innerHTML = html;
  for (const img of el.content.querySelectorAll('img')) img.replaceWith(`[${img.alt || '附圖'}]`);
  for (const br of el.content.querySelectorAll('br,p,li,tr,pre')) br.after('\n');
  for (const cell of el.content.querySelectorAll('td,th')) cell.after('\t');
  return el.content.textContent.trim();
}

async function copyCoach(btn) {
  const q = byId(btn.dataset.id);
  const pick = btn.dataset.picked;
  const answer = pick === 'blank' ? '未作答' : pick === 'unknown' ? '無作答紀錄' : letters[pick];
  const image = /<img/i.test([q.stem, q.group, ...q.options, q.explain].join(''));
  const prompt = [
    `我是 iPAS ${books[volOf(q.id)].track.slice(0, 2)}考生。請用生活例子解釋觀念，說明正解與易錯處，若我選錯也請指出原因，再出一題同觀念的練習題考我。`,
    q.ref, asText(q.group || ''), asText(q.stem),
    ...q.options.map((o, i) => letters[i] + '. ' + asText(o)),
    '我的答案：' + answer, '正解：' + letters[q.answer], '解析：' + asText(q.explain),
    image ? '本題含圖，請搭配截圖判讀。' : ''
  ].filter(Boolean).join('\n');
  const status = btn.nextElementSibling;
  try {
    await navigator.clipboard.writeText(prompt);
    status.textContent = '已複製' + (image ? '，請另附題目截圖' : '，可貼到 AI 對話');
  } catch {
    status.textContent = '請手動複製下方文字';
    const field = document.createElement('textarea');
    field.setAttribute('aria-label', 'AI 教練提示詞');
    field.readOnly = true;
    field.value = prompt;
    status.append(field);
    field.select();
  }
}

function feedback(q, picked) {
  const ok = picked === q.answer;
  return `<div class="feedback ${ok ? 'good' : 'bad'}" aria-live="polite" tabindex="-1">
    <strong>${ok ? '答對了，好劍法！' : `正確答案是 (${letters[q.answer]})`}</strong>
    <div class="explain">${q.explain}</div>
    <p class="source">出處：${esc(q.ref)}${q.section ? `・主題 ${esc(q.section)}` : ''}${q.topic ? `・考點：${esc(q.topic)}` : ''}</p>
  </div>`;
}

function quiz(key, level, bank) {
  const draft = currentDraft(level, bank) || startDraft(key, level, bank);
  Store.hold(level.id);
  const total = draft.picks.length;
  const q = byId(draft.picks[draft.index]);
  const picked = draft.answers[draft.index];
  const exam = level.kind === 'exam';
  const answered = picked !== undefined && picked !== null && !exam;
  const removed = draft.removed[draft.index] ?? -1;
  return `
    <article class="inner narrow" data-world="${key}">
      ${back(path(key, level.id), level.kind === 'term' ? '名詞小教室' : '關卡首頁')}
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
        ${flagButton(q, exam ? draft : null)}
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

function reviewList(r) {
  return r.picks.map((id, i) => {
    const q = byId(id);
    if (!q || r.answers[i] === q.answer) return '';
    return `<details><summary>${i + 1}. ${esc(q.ref)}${r.answers[i] === undefined || r.answers[i] === null ? '（未作答）' : ''}</summary>
      ${questionBody(q)}
      <ol class="review-options" type="A">${q.options.map((o, j) => `<li class="${j === q.answer ? 'right' : j === r.answers[i] ? 'wrong' : ''}">${o}</li>`).join('')}</ol>
      ${feedback(q, r.answers[i])}${coachButton(q, r.answers[i] ?? null)}</details>`;
  }).join('');
}

function results(key, level) {
  const r = record(level.id);
  if (!r) return null;
  const exam = level.kind === 'exam';
  const review = reviewList(r);
  const score = exam ? r.score * 2 : r.score;
  const passed = exam ? score >= 70 : r.score >= passMark(r.total);
  const term = level.term, home = term ? path(key, level.id) : level.first || level.mock ? '#lab' : path(key);
  return `
    <article class="inner narrow" data-world="${key}">
      ${back(home, term ? '名詞小教室' : home === '#lab' ? '程式判讀與模擬考' : worlds[key].title)}
      <section class="panel results">
        <span class="pill">${levelTitle(level)}</span>
        <img class="result-art" src="assets/puss.svg" alt="" width="140" height="167">
        <h1>${passed ? (exam ? '及格！劍術大成！' : '恭喜精熟！') : '修練完成！'}</h1>
        <p class="score">${exam ? `${score} 分` : `${r.score} / ${r.total}`}</p>
        <p class="muted">${exam ? `${r.timedOut ? '時間到，已自動交卷。' : ''}答對 ${r.score} / 50 題，用時 ${formatTime(r.seconds || 0)}，最佳 ${r.best * 2} 分。${passed ? '' : '70 分及格，再練一下就到了！'}` : `本次答對 ${r.score} 題，最佳 ${r.best} 題。${passed ? '' : `答對 ${passMark(r.total)} 題以上就能精熟。`}`}答錯的題目已收進錯題本。</p>
        <div class="actions">
          <a class="button" href="${home}">${term ? '回到這個名詞' : home === '#lab' ? '回練習專區' : '回到地圖'} →</a>
          <a class="secondary" href="${path(key, level.id, 'quiz')}" data-action="again">再次挑戰</a>
          ${term ? knownButton(term, knownTerms().has(term.id)) : ''}
        </div>
        ${review ? `<section class="review"><h2>檢討答錯的題目</h2>${review}</section>` : '<p class="notice">全部答對，太厲害了喵！</p>'}
      </section>
    </article>`;
}

// ---------- mistakes ----------
function mistakesPage() {
  const m = mistakes();
  const ids = reviewIds().filter(byId);
  const pending = flags();
  const last = read('lastWrong', {});
  function list(title, items) {
    if (!items.length) return '';
    return `<section class="review"><h2>${title} · ${items.length}</h2>${items.map(id => {
      const q = byId(id);
      return `<details><summary>${esc(asText(q.stem).slice(0, 60))}${m[id] ? `（答錯 ${m[id]} 次）` : ''}</summary>
        ${questionBody(q)}
        <ol class="review-options" type="A">${q.options.map((o, i) => `<li class="${i === q.answer ? 'right' : i === last[id] ? 'wrong' : ''}">${o}</li>`).join('')}</ol>
        <p>正解 ${letters[q.answer]}${last[id] != null ? '・上次選擇 ' + letters[last[id]] : ''}</p>
        <div class="explain">${q.explain}</div>
        ${coachButton(q, last[id])}
        ${pending[id] ? `<button type="button" class="secondary" data-action="learned" data-id="${esc(id)}">我會了，移出待複習</button>` : ''}
      </details>`;
    }).join('')}</section>`;
  }
  const perBook = Object.values(books).map(b => ({ b, n: ids.filter(id => volOf(id) === b.id).length }));
  return `
    <article class="inner narrow">
      ${back('#home', '首頁')}
      <section class="panel mission-panel">
        <span class="pill">錯題本</span>
        <h1>鞋貓的錯題本</h1>
        <p>闖關答錯時立即記錄，歷屆試卷在交卷時記錄。練習答對會清除錯誤紀錄。「不確定」即使答對仍保留，直到手動取消。目前共 ${ids.length} 題。</p>
        <ul class="book-counts">${perBook.map(({ b, n }) => `<li><span>${b.short}・${b.title}</span><strong>${n} 題</strong></li>`).join('')}</ul>
        <div class="actions">
          ${ids.length ? `<a class="button" href="#mistakes/quiz">練習錯題與待複習（每次最多 10 題）→</a>` : say('目前沒有錯題，去地圖闖關吧喵！')}
          ${ids.length ? '<button type="button" class="secondary" data-action="clear-mistakes">清空錯題本</button>' : ''}
        </div>
        ${list('待複習', ids.filter(id => pending[id]))}
        ${list('其他錯題', ids.filter(id => !pending[id]))}
      </section>
    </article>`;
}
const mistakeLevel = { kind: 'mistakes', id: 'mistakes' };

function mistakeQuiz() {
  let d = read('mistakes:draft', null);
  if (!d || !d.picks.every(byId)) {
    const ids = shuffle(reviewIds().filter(byId)).slice(0, 10);
    if (!ids.length) return mistakesPage();
    d = Store.start('mistakes', { picks: ids, index: 0, answers: [], removed: [] });
  }
  Store.hold('mistakes');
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
        ${flagButton(q)}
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
  if (focus === 'route') Store.release();
  if (Store.mode === 'wait') {
    updateMistakeCount();
    main.innerHTML = Account.waitPage();
    return;
  }
  keepEarned();
  updateMistakeCount();
  const { world, special, id, screen } = route();
  try {
    if (special === 'lab') {
      main.innerHTML = labPage();
    } else if (special === 'formula') {
      main.innerHTML = formulaPage();
    } else if (special === 'plan2') {
      main.innerHTML = middlePlanPage();
      refreshPlan();
    } else if (special === 'plan') {
      main.innerHTML = planPage();
      refreshPlan();
    } else if (special === 'account' || special === 'history') {
      const html = await (special === 'account' ? Account.page() : Account.historyPage(id));
      if (version !== renderVersion || hash !== location.hash) return;
      main.innerHTML = html;
    } else if (special && screen === 'quiz' && Store.rivals('mistakes').length) {
      main.innerHTML = Account.rivalPage('mistakes', '#mistakes');
    } else if (special) {
      const picks = read('mistakes:draft', null)?.picks ?? [];
      const volumes = new Set([...reviewIds(), ...picks].map(volOf));
      await Promise.all([...volumes].map(loadBook));
      if (version !== renderVersion || hash !== location.hash) return;
      main.innerHTML = screen === 'quiz' ? mistakeQuiz() : mistakesPage();
    } else if (world === 'terms') {
      await loadGlossary();
      if (version !== renderVersion || hash !== location.hash) return;
      setTermTrack(id);
      const level = parseLevel(id);
      if (level && screen && Store.rivals(level.id).length && screen !== 'results') {
        main.innerHTML = Account.rivalPage(level.id, path('terms', level.id));
      } else if (level && (screen === 'quiz' || screen === 'results')) {
        const saved = read(id + (screen === 'quiz' ? ':draft' : ':result'), null);
        const volumes = new Set([...level.term.picks, ...(saved?.picks || [])].map(volOf));
        const bank = (await Promise.all([...volumes].map(loadBook))).flat();
        if (version !== renderVersion || hash !== location.hash) return;
        main.innerHTML = (screen === 'quiz' ? quiz(world, level, bank) : results(world, level)) ?? termsPage();
      } else {
        if (version !== renderVersion || hash !== location.hash) return;
        if (level && focus === 'route') openTerm(id);
        main.innerHTML = termsPage();
      }
    } else if (!world) {
      main.innerHTML = home();
      showOfflineStatus();
    } else {
      const level = parseLevel(id);
      if (!level || worldOfBook(level.book.id) !== world || (level.kind === 'final' && !bookDone(level.book))) {
        main.innerHTML = map(world);
      } else if (screen !== 'results' && Store.rivals(level.id).length) {
        main.innerHTML = Account.rivalPage(level.id, path(world));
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
    const target = id && (id.startsWith('zone-') || (id.startsWith('term-') && !screen)) ? document.getElementById(id) : null;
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
    const left = Math.ceil((examDeadline(world, draft) - Store.now()) / 1000);
    if (left <= 0) {
      clearInterval(timerHandle);
      if (Store.stale === 'ended') return render('route');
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
  const exam = level.kind === 'exam';
  const at = Store.now();
  Store.finish(level.id, draft, {
    right: draft.picks.map(id => byId(id).answer), at, timedOut,
    seconds: exam ? Math.max(0, Math.min(examMinutes[key] * 60, Math.round((at - draft.started) / 1000))) : undefined,
  });
  location.hash = path(key, level.id, 'results');
}

main.addEventListener('click', event => {
  const target = event.target.closest('[data-action],[data-choice],[data-jump]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'coach') return copyCoach(target);
  if (action === 'term-filter' || action === 'term-known') return termAction(target);
  if (Store.stale === 'ended') return render('route');   // 這輪已在另一台裝置交卷或重抽
  if (action === 'flag' || action === 'learned') {
    const id = target.dataset.id;
    const pending = flags();
    const routeId = route().id;
    if (parseLevel(routeId)?.kind === 'exam') {
      // Commit exam flags only on submission so review cannot reveal the answer early.
      const draft = read(routeId + ':draft', null);
      if (!draft) return;
      const on = target.getAttribute('aria-pressed') !== 'true';
      (draft.pending ??= {})[id] = on;
      Store.progress(routeId, draft);
      target.setAttribute('aria-pressed', String(on));
      target.textContent = on ? '★ 交卷後待複習' : '☆ 這題我不確定';
      return;
    }
    const on = action !== 'learned' && !pending[id];
    Store.flag(id, on);
    updateMistakeCount();
    if (action === 'learned') {
      Store.abandon('mistakes');
      render();
    } else {
      target.textContent = on ? '★ 已列入待複習' : '☆ 這題我不確定';
      target.setAttribute('aria-pressed', String(on));
    }
    return;
  }
  if (action === 'choose-world') {
    document.getElementById('worlds-title').focus({ preventScroll: true });
    document.getElementById('worlds').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  if (action === 'clear-mistakes') {
    const scope = Store.mode === 'user' ? '清空會同步到你登入的所有裝置，歷史成績不受影響。\n' : '';
    if (confirm(scope + '確定要清空所有錯題及待複習標記嗎？')) { Store.clearReview(); render(); }
    return;
  }
  const { world, special, id } = route();

  if (special) {
    const d = read('mistakes:draft', null);
    if (!d) return;
    const q = byId(d.picks[d.index]);
    if (target.dataset.choice !== undefined && d.answers[d.index] == null) {
      const pick = d.answers[d.index] = Number(target.dataset.choice);
      (d.logged ??= [])[d.index] = true;
      Store.progress('mistakes', d, { i: d.index, q: q.id, wrong: pick !== q.answer, pick });
      updateMistakeCount();
      render('.feedback');
    } else if (action === 'hint') {
      d.removed[d.index] = pickWrong(q, d.removed[d.index]);
      Store.progress('mistakes', d);
      render();
    } else if (action === 'next') {
      if (d.index === d.picks.length - 1) {
        Store.finish('mistakes', d, { right: d.picks.map(x => byId(x).answer), at: Store.now(), timedOut: false });
        location.hash = '#mistakes';
      } else {
        d.index++;
        Store.progress('mistakes', d);
        render('.stem');
      }
    }
    return;
  }

  const level = parseLevel(id);
  if (!level) return;
  if (action === 'restart' || action === 'again') {
    Store.abandon(level.id);
    if (action === 'restart') location.hash = path(world, level.id, 'quiz');
    return;
  }
  const draft = read(level.id + ':draft', null);
  if (!draft) return;
  const q = byId(draft.picks[draft.index]);
  const exam = level.kind === 'exam';
  if (exam && Store.now() >= examDeadline(world, draft)) {
    finish(world, level, draft, true);
    return;
  }

  if (target.dataset.choice !== undefined) {
    if (!exam && draft.answers[draft.index] != null) return;
    const pick = draft.answers[draft.index] = Number(target.dataset.choice);
    if (!exam) (draft.logged ??= [])[draft.index] = true;
    Store.progress(level.id, draft, exam ? null : { i: draft.index, q: q.id, wrong: pick !== q.answer, pick });
    updateMistakeCount();
    render(exam ? null : '.feedback');
  } else if (target.dataset.jump !== undefined) {
    draft.index = Number(target.dataset.jump);
    Store.progress(level.id, draft);
    render('.stem');
  } else if (action === 'hint' && !exam) {
    draft.removed[draft.index] = pickWrong(q, draft.removed[draft.index]);
    Store.progress(level.id, draft);
    render();
  } else if (action === 'prev' && draft.index > 0) {
    draft.index--;
    Store.progress(level.id, draft);
    render('.stem');
  } else if (action === 'next') {
    if (!exam && draft.index === draft.picks.length - 1) {
      finish(world, level, draft);
    } else if (draft.index < draft.picks.length - 1) {
      draft.index++;
      Store.progress(level.id, draft);
      render('.stem');
    }
  } else if (action === 'submit') {
    const blank = draft.picks.filter((_, i) => draft.answers[i] == null).length;
    const submitted = !blank || confirm(`還有 ${blank} 題沒有作答，確定要交卷嗎？`);
    const timedOut = Store.now() >= examDeadline(world, draft);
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
const offlineReady = typeof navigator !== 'undefined' && navigator.serviceWorker && location.protocol !== 'file:'
  ? navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).then(async reg => {
      if (reg.active) return true;
      const worker = reg.installing || reg.waiting;
      if (!worker) return false;
      return new Promise(resolve => {
        function check() {
          if (worker.state === 'activated') resolve(true);
          if (worker.state === 'redundant') resolve(false);
        }
        worker.addEventListener('statechange', check);
        check();
      });
    }).catch(() => false)
  : Promise.resolve(false);

async function showOfflineStatus() {
  const ready = await offlineReady;
  const status = document.getElementById('offline');
  if (status) status.textContent = ready ? '離線題庫已備妥，關閉所有分頁後重開可套用已下載的更新。' : '目前無法下載離線題庫，請連線使用 HTTPS 網站。';
}

render(location.hash ? 'route' : null);
