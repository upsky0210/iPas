'use strict';

// Reserve unused N codes for drills, and series 000 for non-official mock exams.
// These use the same saved-round schema as other levels, without changing Firestore.
const drills = {
  L22: [
    ['Pandas・清理與缺值',181,186], ['Pandas・合併與視窗',187,192],
    ['NumPy・統計運算',193,198], ['Python・切片與迭代',199,203],
    ['SQLite・彙總與連接',204,208]
  ],
  L23: [
    ['NumPy・矩陣與向量',209,214], ['前處理與特徵',215,220],
    ['分類與迴歸評估',221,226], ['切分與模型預測',227,232],
    ['神經網路與梯度',233,238], ['參數搜尋',239,240]
  ]
};
function specialLevel(book, code) {
  if (code === 'N79') return {kind:'practice', title:'116 範圍延伸題', source:'extension'};
  if (code === 'N78') return {kind:'practice', title:'歷屆考題隨機練習', source:'official'};
  if (code === 'N77') return {kind:'practice', title:'學習指引練習', source:'guide'};
  if (code === 'N76') return {kind:'practice', title:'原創模擬題', source:'sim'};
  if (code === 'N75' && book.id.startsWith('L1')) return {kind:'practice', title:'116 新綱自編題', source:'new116'};
  if (!drills[book.id]) return null;
  if (code === 'exam-000-1' || code === 'exam-000-2')
    return {kind:'exam', mock:code.endsWith('1') ? 12 : 13};
  const drill = /^N8\d$/.test(code) && drills[book.id][Number(code.slice(2))];
  if (drill) {
    const [title, first, last] = drill;
    return {kind:'practice', title, first, last, size:last-first+1};
  }
  return null;
}

function drawPractice(level, bank) {
  if (level.first) return bank.filter(q => q.src === 'extension' &&
    +q.id.slice(-3) >= level.first && +q.id.slice(-3) <= level.last).map(q => q.id).sort();
  return shuffle(bank.filter(q => q.src === level.source)).slice(0, ROUND).map(q => q.id);
}

function drawMock(level, bank) {
  const extra = bank.filter(q => q.src === 'extension');
  const code = extra.filter(q => q.type === 'Python' || q.type === 'SQL');
  const pair = code.filter(q => q.group);
  const singles = shuffle(code.filter(q => !q.group)).slice(0, level.mock - pair.length);
  // Keep the shared scenario consecutive, with independently answerable subquestions.
  const theory = extra.filter(q => !code.includes(q));
  const more = bank.filter(q => q.src === 'sim' && !/<(pre|code|img)|python|pandas|numpy|函式|程式|語法|SQL|sklearn/i.test([q.type,q.stem,q.group,...q.options,q.explain].join(' ')));
  const mix = shuffle([...theory, ...more]).slice(0, 50 - level.mock);
  const questions = shuffle([...mix, ...singles]);
  questions.splice(Math.floor(Math.random()*(questions.length+1)), 0, ...pair);
  return questions.map(q => q.id);
}

function sourceMenu(key,b) {
  const codes = key === 'L1' ? [79,75,78,77,76] : [79,78,77,76];
  return `<details class="exams"><summary>依題源練習</summary>${codes.map(n => {
    const id = b.id + '-N' + n;
    return `<a class="mission-link" href="${path(key,id)}">${parseLevel(id).title}<span>${read(id+':draft',null)?'繼續':'開始'} →</span></a>`;
  }).join('')}</details>`;
}

function advancedNav() {
  return `<nav class="study-nav" aria-label="中級複習工具">
    <a href="#lab"><strong>程式判讀與模擬考</strong><small>60 題程式判讀 · 90 分鐘模考 →</small></a>
    <a href="#terms/advanced"><strong>中級名詞小教室</strong><small>觀念對照與例題 →</small></a>
    <a href="#formula"><strong>公式速查</strong><small>統計、模型評估與優化 →</small></a>
    <a href="#plan2"><strong>中級考程與讀書計畫</strong><small>倒數、雙科路線與週進度 →</small></a>
  </nav>`;
}

function labPage() {
  return `<article class="inner narrow" data-world="L2">${back('#L2',worlds.L2.title)}
    <section class="panel mission-panel"><span class="pill">中級 · 60 題</span><h1>程式判讀與模擬考</h1>
    <p>先讀程式，再選輸出。這批延伸題已用 Python 3 或 SQLite 驗證。每個練習單元依序做完一輪即可看完該單元全部題目。</p>
    <p>依<a href="https://ipd.nat.gov.tw/ipas/certification/AIAP/news/ffdba0fcdbda40baadeef2a1bdc0230e" target="_blank" rel="noopener">官方程式題比重說明</a>設計兩種配比。每卷隨機 50 題、90 分鐘，兩種各做一卷，合計 25 題程式。模考僅用模擬與延伸題，可能重複抽到同一題。</p>
    ${Object.entries(drills).map(([v,sets]) => {
      const link = (id,title,subtitle) => {
        const r=record(id);
        const last = r ? (id.includes('exam') ? `最佳 ${r.best*2} 分` : `上次 ${r.score}/${r.total}`) : '挑戰';
        return `<a class="mission-link" href="#L2/${id}"><span><strong>${title}</strong><small>${subtitle}</small></span><span class="state">${read(id+':draft',null)?'繼續':last} →</span></a>`;
      };
      return `<section class="review"><h2>${books[v].title}</h2>
        ${sets.map(([t,a,b],i)=>link(v+'-N8'+i,t,`${b-a+1} 題 · 作答後看解析`)).join('')}
        ${[12,13].map((n,i)=>link(v+'-exam-000-'+(i+1),`模擬考 ${i?'B':'A'} · ${n} 題程式`,`其餘 ${50-n} 題為觀念與計算 · 交卷後檢討`)).join('')}
      </section>`;
    }).join('')}</section></article>`;
}

const formulas = [
  ['敘述統計與推論','L22-ch03',[
    ['平均與樣本變異數','x̄ = Σxᵢ / n　　s² = Σ(xᵢ − x̄)² / (n − 1)','2、4、6 的平均為 4，樣本變異數是 8 ÷ 2 = 4。若描述整個母體，分母用 n。'],
    ['標準分數','z = (x − μ) / σ','母體平均 50、標準差 5，60 在平均上方 2 個標準差。σ 須大於零。'],
    ['平均數的標準誤','SE = σ / √n','獨立同分布且母體標準差 12，36 筆的 SE 為 2。未知 σ 時可用樣本標準差估計。'],
    ['平均數的 95% 信賴區間','x̄ ± 1.96 × SE','母體常態、σ 已知，平均 50 且 SE=2，區間約為 [46.08, 53.92]。小樣本且 σ 未知時需考慮 t 分布。'],
    ['檢定力','Power = 1 − β','指定對立情境下漏掉效果的機率為 15%，檢定力就是 85%。']
  ]],
  ['機率與分布','L22-ch02',[
    ['聯集機率','P(A∪B) = P(A) + P(B) − P(A∩B)','兩事件獨立時交集機率為乘積。機率分別為 0.3、0.4 時，聯集為 0.58。'],
    ['貝氏定理','P(A|B) = P(B|A) P(A) / P(B)','若 100 次警報中有 20 次真故障，觀察到警報後為真故障的經驗機率為 20%。分母需大於零。'],
    ['二項分布','E(X) = np　　Var(X) = np(1−p)','10 次獨立、每次成功率 0.2，平均成功 2 次，變異數 1.6。'],
    ['卜瓦松分布','P(X=k) = exp(−λ) × λᵏ / k!','λ 為區間預期件數。λ=3 時零次事件的機率為 exp(−3)，約 4.98%。']
  ]],
  ['分類與迴歸評估','L23-ch09',[
    ['精確率','Precision = TP / (TP + FP)','預測為正的 50 筆中 40 筆正確，精確率為 80%。'],
    ['召回率','Recall = TP / (TP + FN)','實際為正的 100 筆中找到 40 筆，召回率為 40%。'],
    ['F1 分數','F1 = 2TP / (2TP + FP + FN)','TP=40、FP=10、FN=60，F1 為 80/150，約 0.533。'],
    ['平均平方誤差','MSE = Σ(yᵢ − ŷᵢ)² / n','殘差 1、−2、1，MSE=2，RMSE=√2。'],
    ['決定係數','R² = 1 − Σ(yᵢ − ŷᵢ)² / Σ(yᵢ − ȳ)²','目標值不全相同時，預測整體平均得 0。比這個基準差可能為負。']
  ]],
  ['矩陣與模型','L23-ch02',[
    ['餘弦相似度','cos θ = (u · v) / (‖u‖ ‖v‖)','非零向量 (1,0) 和 (0,1) 互相垂直，相似度為 0。'],
    ['PCA 累積解釋變異比例','前 k 個特徵值總和 / 全部特徵值總和','特徵值由大到小為 6、3、1，前兩個成分保留 90% 變異。'],
    ['梯度下降','w ← w − η ∇L(w)','若 L=w²、w=3 且學習率 η=0.1，更新後為 2.4。'],
    ['含偏置的全連接層','參數量 = (輸入維度 + 1) × 輸出維度','24 個輸入、10 個輸出，共有 250 個可訓練參數。']
  ]]
];
function formulaPage() {
  return `<article class="inner narrow" data-world="L2">${back('#L2',worlds.L2.title)}
    <section class="panel mission-panel plan"><span class="pill">中級 · 考前整理</span><h1>公式速查</h1>
    <p>TP、FP、FN 分別是真陽性、假陽性與假陰性。分母為零時須先確認指標的處理約定。</p>
    ${formulas.map(([title,id,rows])=>`<section class="review"><h2>${title}</h2>
      ${rows.map(([name,formula,help])=>`<details><summary>${name}<strong class="math">${formula}</strong></summary><p>${help}</p></details>`).join('')}
      <a href="#L2/${id}">練習 ${parseLevel(id).chapter.title} →</a></section>`).join('')}
    </section></article>`;
}
