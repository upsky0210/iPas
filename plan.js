'use strict';

const schedule = {
  year: 2027,
  source: 'https://www.ipas.org.tw/api/proxy/uploads/certification/AIAP/116%E5%B9%B4%E5%BA%A6AI%E6%87%89%E7%94%A8%E8%A6%8F%E5%8A%83%E5%B8%AB%E8%83%BD%E5%8A%9B%E9%91%91%E5%AE%9A%E7%B0%A1%E7%AB%A0%28%E5%88%9D%E3%80%81%E4%B8%AD%E7%B4%9A%29_20261228171800.pdf',
  rounds: [
    ['01/04', '02/01', '03/20'],
    ['04/01', '04/21', '05/22'],
    ['06/15', '07/07', '08/14'],
    ['09/01', '09/22', '10/30']
  ],
  rules: [
    '臺灣時間中午 12 點截止報名。一般報名從取得正式序號當天算起，須在 3 個日曆天內繳費，最晚至該梯報名截止日 23:59。候補請依通知辦理。',
    '初級 116 年每科 400 元，117 年起恢復原價每科 1,200 元。',
    '同時報考初級兩科，平均至少 70 分且各科不低於 60 分。分次報考須各科達 70 分。116 年單科達 70 分可保留至 119/12/31。'
  ]
};

const dayMs = 86400000;
const todayTW = () => Math.floor((Date.now() + 8 * 3600000) / dayMs);
const examDay = round => Date.parse(schedule.year + '-' + round[2].replace('/', '-') + 'T00:00Z') / dayMs;
const shortDate = day => new Date(day * dayMs).toISOString().slice(5, 10).replace('-', '/');

function planPage() {
  const pref = read('studyPlan', {});
  const upcoming = schedule.rounds.findIndex(r => examDay(r) > todayTW());
  const index = (pref.year ?? schedule.year) === schedule.year && schedule.rounds[pref.round] ? pref.round : (upcoming < 0 ? schedule.rounds.length - 1 : upcoming);
  return `<article class="inner narrow">
    ${back('#L1', '鞋貓森林村')}
    <section class="panel mission-panel plan">
      <span class="pill">初級 · ${schedule.year} 年</span>
      <h1>116 考程與讀書計畫</h1>
      <div class="rounds">${schedule.rounds.map(([start,end,date],i) =>
        `<div><strong>第 ${i+1} 梯　${date} 考試</strong><br>報名 ${start} – ${end}</div>`).join('')}</div>
      ${schedule.rules.map(r => `<p>${r}</p>`).join('')}
      <a href="${schedule.source}" target="_blank" rel="noopener">經濟部 iPAS 116 年簡章 ↗</a> · 異動以官方公告為準
      <details class="guide"><summary>新舊考綱對照與建議關卡</summary>
        <p>舊章保留原教材代碼。以下是依 116 年評鑑主題整理的複習建議，N25–N31 為自編補充，並非官方章號或命題預告。</p>
        <ul>${[
          ['L111 基礎概念與治理', '舊 L111 ＋ L112 資料隱私', 'L11-N25'],
          ['L112 資料處理與分析', '舊 L112 資料來源、整理與分析', 'L11-N26'],
          ['L113 機器學習與評估', '舊 L113 模型原理', 'L11-N26'],
          ['L114 鑑別式與生成式 AI', '舊 L114 原理與整合', 'L11-N27'],
          ['L121 生成式／代理式 AI 應用設計與工作流程', '舊 L121 No-Code／Low-Code', 'L12-N28', 'L12-N30'],
          ['L122 導入評估規劃', '舊 L123 評估、規劃與風險', 'L12-N29', 'L12-N31'],
          ['L123 工具應用與協作', '舊 L122 工具與操作', 'L12-N28', 'L12-N30']
        ].map(([topic,old,...ids]) => `<li><strong>${topic}</strong><br>${old}　${ids.map(id => `<a href="#L1/${id}">${id.slice(4)} →</a>`).join('　')}</li>`).join('')}</ul>
      </details>
      <a href="#plan2">切換到中級讀書計畫 →</a>
      <h2>安排考前練習</h2>
      <div class="plan-fields">
        <label>考試梯次<select id="round">${schedule.rounds.map((r,i) => `<option value="${i}" ${index === i ? 'selected' : ''}>第 ${i+1} 梯 · ${r[2]}</option>`).join('')}</select></label>
        <label>每週讀書<select id="days">${[1,2,3,4,5,6,7].map(n => `<option value="${n}" ${(pref.days ?? 5) === n ? 'selected' : ''}>${n} 天</option>`).join('')}</select></label>
        <label>科目<select id="scope">${[['both','兩科'],['L11','科目一'],['L12','科目二']].map(([v,t]) => `<option value="${v}" ${pref.scope === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
      <div id="workload" aria-live="polite"></div>
    </section></article>`;
}

function workload(start, end, days, chapters) {
  const left = end - start;
  if (left <= 0) return left === 0 ? '今天考試，祝順利！' : '本梯已結束，請改選其他梯次。';
  const total = chapters.reduce((sum,c) => sum + c.total, 0);
  const studyDays = Math.floor(left / 7) * days + Math.min(left % 7, days);
  const daily = Math.ceil(total / studyDays);
  const weeks = [];
  let assigned = 0, studied = 0;
  for (let day = start; day < end; day += 7) {
    studied += Math.min(days, end - day);
    const goal = Math.ceil(studied * total / studyDays);
    let offset = 0;
    const links = [];
    for (const c of chapters) {
      const count = Math.min(goal, offset + c.total) - Math.max(assigned, offset);
      if (count > 0) links.push(`<a href="#${c.id.slice(0,2)}/${c.id}">科${'一二三'[Number(c.id[2])-1]}・${c.title}　${count} 題 →</a>`);
      offset += c.total;
    }
    weeks.push(`<details ${day === start ? 'open' : ''}><summary>${shortDate(day)} – ${shortDate(Math.min(end-1, day+6))}　${goal-assigned} 題</summary>${links.join('')}</details>`);
    assigned = goal;
  }
  return `<p class="notice">考前還有 ${left} 天 · 可讀 ${studyDays} 天<br>每天約 ${daily} 題，預留 ${daily*2} 分鐘</p>
    <p>以 ${total} 題、每題含檢討 2 分鐘估算。從今天到考前一天，每 7 天先排讀書日。每次開啟都按剩餘天數重算，未扣已練題數。關卡隨機抽題，可能重複。</p>
    <div class="review">${weeks.join('')}</div>`;
}

/* chosen＝本人改了選項才存檔，只是打開頁面不算 */
function refreshPlan(chosen = false) {
  const round = Number(document.getElementById('round').value);
  const days = Number(document.getElementById('days').value);
  const scope = document.getElementById('scope').value;
  if (location.hash === '#plan2') {
    if (chosen) Store.raw.set(...localPlanKey(), JSON.stringify({round, days, scope}));
    const chapters = scope.split(',').flatMap(v => books[v].chapters);
    document.getElementById('workload').innerHTML = workload(todayTW(), examDay(midRounds[round]), days, chapters);
    return;
  }
  if (chosen) Store.plan({year: schedule.year, round, days, scope});
  const chapters = worlds.L1.books.filter(v => scope === 'both' || scope === v).flatMap(v => books[v].chapters);
  document.getElementById('workload').innerHTML = workload(todayTW(), examDay(schedule.rounds[round]), days, chapters);
}
document.getElementById('main').addEventListener('change', e => {
  if (e.target.closest('.plan-fields')) refreshPlan(true);
});

// The live Firestore studyPlan schema only accepts L11 and L12.
// Local preferences use the same session/UID boundary as other device settings.
const midRounds = [['01/04','03/03','04/24'],['07/26','09/22','11/13']];
function localPlanKey() {
  const user = Store.mode === 'user' && Store.account;
  return user ? [user.where, 'ipas-u:' + user.uid + ':middlePlan'] : ['local','ipas:middlePlan'];
}
function middlePlanPage() {
  let pref;
  try { pref = JSON.parse(Store.raw.get(...localPlanKey())); } catch {}
  const upcoming = midRounds.findIndex(r => examDay(r) >= todayTW());
  const choice = midRounds[pref?.round] && examDay(midRounds[pref.round]) >= todayTW() ? pref.round : upcoming < 0 ? 1 : upcoming;
  return `<article class="inner narrow" data-world="L2">${back('#L2',worlds.L2.title)}
    <section class="panel mission-panel plan">
      <span class="pill">中級 · 2027 年</span><h1>116 中級讀書計畫</h1>
      <div class="rounds">${midRounds.map(([s,e,d],i)=>`<div><strong>第 ${i+1} 梯　${d} 考試</strong><br>報名 ${s} – ${e} 中午截止</div>`).join('')}</div>
      <p>科目一共通必考，搭配科目二走數據分析路線，搭配科目三走機器學習路線。每科 50 題，限時 90 分鐘。</p>
      <a href="${schedule.source}" target="_blank" rel="noopener">查閱官方簡章 ↗</a>
      <div class="plan-fields">
        <label>考試梯次<select id="round">${midRounds.map((r,i)=>`<option value="${i}" ${choice===i?'selected':''}>第 ${i+1} 梯 · ${r[2]}</option>`).join('')}</select></label>
        <label>每週讀書<select id="days">${[1,2,3,4,5,6,7].map(d=>`<option value="${d}" ${d===(pref?.days??5)?'selected':''}>${d} 天</option>`).join('')}</select></label>
        <label>準備路線<select id="scope">${[['L21,L22','數據分析 · 一、二'],['L21,L23','機器學習 · 一、三'],['L21,L22,L23','全部三科'],['L21','只讀科一'],['L22','只讀科二'],['L23','只讀科三']].map(([v,t])=>`<option value="${v}" ${v===pref?.scope?'selected':''}>${t}</option>`).join('')}</select></label>
      </div>
      <small>中級計畫選項只存於本機，共用電腦登入時僅限本分頁。作答紀錄沿用帳號同步。</small>
      <div id="workload" aria-live="polite"></div>
    </section></article>`;
}
