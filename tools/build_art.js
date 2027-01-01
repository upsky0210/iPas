// 產生 site/assets 的插圖：node tools/build_art.js
// 加上 --icons 會另外用 Chrome 輸出手機圖示 PNG（需要 IPAS_TEST_TOOLS 指到裝有 playwright-core 的資料夾）。
// 圖案只用漸層與形狀，不用 SVG 濾鏡，放大或在高解析度螢幕上邊緣都清楚。
const fs = require('fs');
const path = require('path');
const assets = path.join(__dirname, '..', 'site', 'assets');
const save = (name, text) => fs.writeFileSync(path.join(assets, name), text.trim() + '\n');

/* ---------- 鞋貓劍客 ---------- */
const catDefs = `<radialGradient id="fur" cx="36%" cy="26%" r="82%"><stop offset="0" stop-color="#ffcb82"/><stop offset=".55" stop-color="#f7a44d"/><stop offset="1" stop-color="#dd7529"/></radialGradient>
    <linearGradient id="limb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbb460"/><stop offset="1" stop-color="#dd7529"/></linearGradient>
    <radialGradient id="cream" cx="38%" cy="28%" r="85%"><stop offset="0" stop-color="#fffdf8"/><stop offset=".6" stop-color="#fff3df"/><stop offset="1" stop-color="#eed3ae"/></radialGradient>
    <linearGradient id="crown" x1="0" y1="0" x2="1" y2=".7"><stop offset="0" stop-color="#55c0b0"/><stop offset=".5" stop-color="#2f9487"/><stop offset="1" stop-color="#1b665e"/></linearGradient>
    <linearGradient id="brim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3fa899"/><stop offset=".45" stop-color="#318f83"/><stop offset="1" stop-color="#1a625a"/></linearGradient>
    <linearGradient id="boot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bb7f4d"/><stop offset="1" stop-color="#70421f"/></linearGradient>
    <linearGradient id="cuff" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe0b4"/><stop offset="1" stop-color="#d9a768"/></linearGradient>
    <linearGradient id="scarf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb7a6b"/><stop offset=".5" stop-color="#e2524a"/><stop offset="1" stop-color="#b5342f"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe59a"/><stop offset="1" stop-color="#e5a437"/></linearGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4cf98"/><stop offset=".5" stop-color="#e2ae6c"/><stop offset=".5" stop-color="#cf9450"/><stop offset="1" stop-color="#b97b3c"/></linearGradient>
    <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f6e3bb"/></linearGradient>
    <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#237546"/><stop offset="1" stop-color="#7fd07f"/></linearGradient>
    <radialGradient id="floor"><stop offset="0" stop-color="#6b3a14" stop-opacity=".42"/><stop offset="1" stop-color="#6b3a14" stop-opacity="0"/></radialGradient>
    <radialGradient id="blush"><stop offset="0" stop-color="#f4716f" stop-opacity=".55"/><stop offset="1" stop-color="#f4716f" stop-opacity="0"/></radialGradient>
    <clipPath id="headClip"><path id="headShape" d="M213 86 C284 86 327 128 327 184 C327 242 276 278 213 278 C150 278 99 242 99 184 C99 128 142 86 213 86 Z"/></clipPath>
    <clipPath id="bodyClip"><ellipse cx="213" cy="330" rx="80" ry="84"/></clipPath>`;
const scarf = `<path d="M138 258 q75 38 150 0 q11 15 -1 33 q-74 32 -148 0 q-12 -18 -1 -33 z" fill="url(#scarf)"/>
  <path d="M146 284 q67 26 134 0" fill="none" stroke="#a82d29" stroke-width="3" stroke-linecap="round" opacity=".55"/>`;
const head = `<!-- ears -->
  <path d="M110 138 C100 88 112 52 130 44 C152 56 176 84 186 112 z" fill="url(#fur)"/>
  <path d="M316 138 C326 88 314 52 296 44 C274 56 250 84 240 112 z" fill="url(#limb)"/>
  <path d="M126 118 C122 90 128 72 136 66 C150 78 160 92 166 108 z M300 118 C304 90 298 72 290 66 C276 78 266 92 260 108 z" fill="#f59c96"/>

  <!-- head -->
  <use href="#headShape" fill="url(#fur)"/>
  <g clip-path="url(#headClip)">
    <path d="M84 126 Q210 156 340 102 V60 H84 Z" fill="#8a3d12" opacity=".28"/>
    <path d="M188 110 q9 20 2 42 q-9 -18 -12 -42 z M207 108 h14 q0 30 -7 50 q-7 -20 -7 -50 z M240 106 q-9 22 -2 44 q9 -18 12 -44 z" fill="#c9611c"/>
    <path d="M94 176 q20 0 32 9 q-16 5 -32 1 z M94 201 q18 -2 32 5 q-14 8 -30 7 z M332 176 q-20 0 -32 9 q16 5 32 1 z M332 201 q-18 -2 -32 5 q14 8 30 7 z" fill="#c9611c"/>
  </g>
  <ellipse cx="134" cy="226" rx="24" ry="16" fill="url(#blush)"/>
  <ellipse cx="292" cy="226" rx="24" ry="16" fill="url(#blush)"/>
  <path d="M213 206 C240 190 270 206 269 228 C268 250 236 256 213 244 C190 256 158 250 157 228 C156 206 186 190 213 206 Z" fill="url(#cream)"/>

  <!-- eyes -->
  <g id="eye">
    <ellipse cx="167" cy="176" rx="28" ry="33" fill="#fffefa"/>
    <ellipse cx="171" cy="180" rx="21" ry="27" fill="url(#iris)"/>
    <ellipse cx="172" cy="181" rx="12" ry="19" fill="#16241a"/>
    <circle cx="164" cy="168" r="8" fill="#fff"/><circle cx="179" cy="193" r="3.6" fill="#fff" opacity=".9"/>
    <path d="M139 174 C140 150 153 141 167 141 C181 141 194 150 195 174 C188 156 179 150 167 150 C155 150 146 156 139 174 Z" fill="#5b2f12"/>
  </g>
  <g>
    <ellipse cx="259" cy="176" rx="28" ry="33" fill="#fffefa"/>
    <ellipse cx="255" cy="180" rx="21" ry="27" fill="url(#iris)"/>
    <ellipse cx="254" cy="181" rx="12" ry="19" fill="#16241a"/>
    <circle cx="247" cy="168" r="8" fill="#fff"/><circle cx="262" cy="193" r="3.6" fill="#fff" opacity=".9"/>
    <path d="M231 174 C232 150 245 141 259 141 C273 141 286 150 287 174 C280 156 271 150 259 150 C247 150 238 156 231 174 Z" fill="#5b2f12"/>
  </g>

  <!-- nose, mouth, whiskers -->
  <path d="M201 207 q12 -7 24 0 q-2 11 -12 14 q-10 -3 -12 -14 z" fill="#e5677a"/>
  <path d="M207 208 q5 -2 9 -1" stroke="#ffc1c8" stroke-width="3" stroke-linecap="round" fill="none"/>
  <path d="M213 221 v7 M213 228 q-9 11 -21 3 M213 228 q9 11 21 3" stroke="#6f3419" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <path d="M160 222 q-26 -8 -50 -7 M160 233 q-24 0 -46 8 M266 222 q26 -8 50 -7 M266 233 q24 0 46 8" stroke="#fffaf0" stroke-width="3.2" stroke-linecap="round" fill="none"/>

  <!-- feather and hat -->
  <path d="M250 84 C270 30 340 6 398 20 C384 30 378 34 366 38 C368 42 362 46 350 48 C352 54 334 62 318 64 C306 74 290 84 276 92 z" fill="url(#gold)"/>
  <path d="M262 82 C292 46 336 28 384 23" stroke="#c98724" stroke-width="3.2" fill="none" stroke-linecap="round"/>
  <ellipse cx="208" cy="104" rx="138" ry="27" transform="rotate(-7 208 104)" fill="#124d46"/>
  <ellipse cx="208" cy="99" rx="138" ry="26" transform="rotate(-7 208 99)" fill="url(#brim)"/>
  <path d="M138 100 C134 54 164 24 208 23 C252 22 280 48 279 90 Q208 112 138 100 z" fill="url(#crown)"/>
  <path d="M137 84 Q208 92 279 72 L279 91 Q208 113 138 102 z" fill="url(#gold)"/>
  <path d="M158 62 Q168 38 196 34" fill="none" stroke="#a9e6da" stroke-width="7" stroke-linecap="round" opacity=".55"/>`;
const cat = `<ellipse cx="212" cy="470" rx="140" ry="18" fill="url(#floor)"/>
  <!-- tail -->
  <path d="M270 394 C332 396 352 344 338 302 C329 274 350 252 372 262" fill="none" stroke="#c9641f" stroke-width="33" stroke-linecap="round"/>
  <path d="M270 392 C330 394 350 342 336 301 C327 273 349 250 371 260" fill="none" stroke="#f59d48" stroke-width="27" stroke-linecap="round"/>
  <path d="M327 352 q13 2 21 9 M325 322 q12 -5 24 -2 M325 286 q11 2 19 9" fill="none" stroke="#c9641f" stroke-width="7" stroke-linecap="round"/>
  <!-- boots -->
  <path d="M152 398 h52 v52 q0 17 -17 17 h-62 q-18 0 -16 -15 q3 -17 27 -20 q16 -3 16 -14 z" fill="url(#boot)"/>
  <path d="M222 398 h52 v20 q0 11 16 14 q24 3 27 20 q2 15 -16 15 h-62 q-17 0 -17 -17 z" fill="url(#boot)"/>
  <path d="M109 455 q2 12 16 12 h62 q17 0 17 -15 v-1 q-3 5 -14 5 h-66 q-10 0 -15 -1 z M222 451 q3 5 14 5 h66 q10 0 15 -1 q-2 12 -16 12 h-62 q-17 0 -17 -15 z" fill="#4e2b12"/>
  <path d="M162 414 v18 M233 414 v18" stroke="#dca677" stroke-width="5" stroke-linecap="round" opacity=".6"/>
  <rect x="140" y="386" width="74" height="24" rx="12" fill="url(#cuff)"/>
  <rect x="212" y="386" width="74" height="24" rx="12" fill="url(#cuff)"/>
  <!-- upper arms, behind the body -->
  <path d="M164 302 C140 296 120 274 106 248" fill="none" stroke="url(#limb)" stroke-width="34" stroke-linecap="round"/>
  <path d="M264 302 C286 312 300 328 305 346" fill="none" stroke="url(#limb)" stroke-width="32" stroke-linecap="round"/>
  <!-- body -->
  <ellipse cx="213" cy="330" rx="80" ry="84" fill="url(#fur)"/>
  <g clip-path="url(#bodyClip)">
    <ellipse cx="211" cy="346" rx="49" ry="62" fill="url(#cream)"/>
    <path d="M125 284 q88 50 176 0 v-50 h-176 z" fill="#8a3d12" opacity=".22"/>
    <path d="M125 350 q88 20 176 0 v26 q-88 20 -176 0 z" fill="#6b3f1f"/>
    <path d="M125 351 q88 20 176 0 v5 q-88 20 -176 0 z" fill="#96623a"/>
  </g>
  <rect x="193" y="353" width="38" height="35" rx="9" fill="url(#gold)"/>
  <rect x="202" y="362" width="20" height="17" rx="4" fill="#6b3f1f"/>
  <!-- arm and wooden sword -->
  <g transform="translate(103 246) rotate(-24)">
    <path d="M-11 -30 V-172 Q-11 -180 0 -194 Q11 -180 11 -172 V-30 Z" fill="url(#wood)"/>
    <rect x="-7" y="-26" width="14" height="62" rx="7" fill="#70421f"/>
    <circle cy="37" r="9" fill="url(#gold)"/>
    <rect x="-34" y="-38" width="68" height="15" rx="7.5" fill="url(#gold)"/>
  </g>
  <circle cx="103" cy="246" r="21" fill="url(#cream)"/>
  <path d="M95 236 q7 3 14 -2 M94 245 q8 4 16 -1" fill="none" stroke="#d9b083" stroke-width="2.5" stroke-linecap="round"/>
  <!-- arm and scroll -->
  <rect x="296" y="326" width="70" height="46" fill="url(#paper)"/>
  <rect x="356" y="318" width="17" height="62" rx="8.5" fill="url(#gold)"/>
  <rect x="290" y="318" width="17" height="62" rx="8.5" fill="url(#gold)"/>
  <text x="337" y="357" font-family="Arial Rounded MT Bold, Arial, sans-serif" font-size="22" font-weight="700" fill="#1f6f66" text-anchor="middle">AI</text>
  <circle cx="299" cy="352" r="19" fill="url(#cream)"/>
  <path d="M305 344 q7 2 11 7 M304 352 q6 1 11 6" fill="none" stroke="#d9b083" stroke-width="2.5" stroke-linecap="round"/>
  <!-- scarf -->
  <path d="M246 286 q30 30 18 76 q-17 2 -31 -7 q9 -34 -8 -60 z" fill="#b5342f"/>
  <path d="M244 284 q28 30 16 72 q-15 2 -28 -6 q9 -32 -8 -58 z" fill="url(#scarf)"/>`;
const svg = (box, title, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-labelledby="t">
  <title id="t">${title}</title>
  <defs>${defs}</defs>
  ${body}
</svg>`;
const headSvg = svg('59 -9 350 350', '鞋貓劍客頭像：戴羽毛帽、披紅色圍巾', catDefs, scarf + head);
save('puss.svg', svg('0 0 420 500', '鞋貓劍客：戴羽毛帽、披紅色圍巾、穿長靴，一手拿木劍、一手拿卷軸', catDefs, cat + scarf + head));
save('puss-head.svg', headSvg);

/* ---------- 地圖共用零件 ---------- */
const tree=(x,y,r)=>`<g transform="translate(${x} ${y}) scale(${r/40})"><ellipse cx="4" cy="61" rx="34" ry="7" fill="#2f6d3c" opacity=".28"/><path d="M-8 20 h16 l3 40 h-22 z" fill="url(#trunk)"/><circle r="40" fill="url(#tree)"/><path d="M-22 -14 q6 -14 20 -17 M4 14 q12 0 18 -10" fill="none" stroke="#b6eba2" stroke-width="5" stroke-linecap="round" opacity=".6"/></g>`;
const cloud=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 60 a28 28 0 0 1 6 -55 a38 38 0 0 1 70 -12 a30 30 0 0 1 46 24 a22 22 0 0 1 -4 43 z" fill="url(#cloud)"/></g>`;
const star=(x,y,s)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 -22 Q3 -3 22 0 Q3 3 0 22 Q-3 3 -22 0 Q-3 -3 0 -22z" fill="#ffd75e"/>`;
const flower=(x,y,c)=>`<g transform="translate(${x} ${y})" fill="${c}"><circle cy="-7" r="6"/><circle cx="7" cy="-2" r="6"/><circle cx="4" cy="6" r="6"/><circle cx="-4" cy="6" r="6"/><circle cx="-7" cy="-2" r="6"/><circle r="4.5" fill="#fff3b8"/></g>`;
const stone=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><ellipse rx="27" ry="16" fill="#a79e8d"/><ellipse cx="-3" cy="-3" rx="22" ry="11" fill="#d3ccbd"/></g>`;
const win=(x,y)=>`<rect x="${x-4}" y="${y-4}" width="44" height="40" rx="9" fill="#9a6a3e"/><rect x="${x}" y="${y}" width="36" height="32" rx="6" fill="url(#glass)"/><path d="M${x+18} ${y} v32 M${x} ${y+16} h36" stroke="#9a6a3e" stroke-width="3"/>`;
const g=(id,a,b,x=0)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${x}" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const P='M120 690 C220 620 200 560 280 520 C380 470 520 520 600 470 C680 420 700 370 812 342';

/* ---------- 鞋貓森林村 ---------- */
save('village.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 720" role="img" aria-labelledby="t">
<title id="t">鞋貓森林村地圖：左邊是基礎劍術道場，右邊是生成魔法工坊，小路穿過山丘與森林</title>
<defs>${g('sky','#9fdcf3','#fff3d8')}${g('far','#bfe3c4','#a3d3a6')}${g('hill3','#cdeb9f','#9ccf7c')}${g('hill1','#aede8a','#78bd66')}${g('hill2','#8ace74','#4f9a50')}${g('trunk','#a8713f','#6f4320',1)}${g('roof','#f78a6b','#b53f35',1)}${g('roof2','#ab94e6','#553f9c',1)}${g('wall','#fffaee','#ecd3ab',1)}${g('glass','#d6f3ff','#86cbe8')}${g('door','#a8713f','#70431f',1)}${g('door2','#7a63c4','#46348a',1)}${g('chim','#f3d3a0','#c9965a',1)}${g('cloud','#ffffff','#dcecf4')}${g('river','#7ccdea','#a9e4f4')}${g('gold','#ffe28a','#e9ab3f')}
<radialGradient id="tree" cx="34%" cy="26%" r="85%"><stop offset="0" stop-color="#8fdc80"/><stop offset=".55" stop-color="#55ad5e"/><stop offset="1" stop-color="#2f7d47"/></radialGradient>
<radialGradient id="sun" cx="38%" cy="34%" r="75%"><stop offset="0" stop-color="#ffeb9c"/><stop offset="1" stop-color="#ffc64a"/></radialGradient>
<radialGradient id="glow"><stop offset=".4" stop-color="#ffe9a0" stop-opacity=".7"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient></defs>
<rect width="1120" height="720" fill="url(#sky)"/>
<circle cx="1030" cy="96" r="110" fill="url(#glow)"/><circle cx="1030" cy="96" r="50" fill="url(#sun)"/>
${cloud(112,104,1)}${cloud(614,66,.85)}
<path d="M0 330 Q120 230 270 300 Q420 200 590 285 Q740 190 880 260 Q1010 200 1120 250 V720 H0Z" fill="url(#far)"/>
<path d="M0 356 C160 270 330 324 470 302 C640 274 760 238 900 270 C1000 291 1070 270 1120 259 V720 H0Z" fill="url(#hill3)"/>
<path d="M0 464 C140 410 300 443 430 432 C600 417 760 378 900 410 C1000 432 1070 410 1120 400 V720 H0Z" fill="url(#hill1)"/>
<path d="M0 605 C180 562 360 605 560 583 C760 563 930 548 1120 562 V720 H0Z" fill="url(#hill2)"/>
<path d="M882 406 C868 462 772 490 786 540 C812 604 716 640 742 720 H800 C780 650 862 610 838 540 C826 500 898 470 896 409 Q889 407 882 406Z" fill="url(#river)"/>
<path d="M868 466 q-22 20 -46 40 M818 560 q6 26 -18 52 M772 650 q-10 20 -4 44" fill="none" stroke="#eefaff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
<path d="${P}" fill="none" stroke="#c99c5c" stroke-width="36" stroke-linecap="round"/><path d="${P}" fill="none" stroke="#f8e3b8" stroke-width="29" stroke-linecap="round"/><path d="${P}" fill="none" stroke="#dfb97c" stroke-width="4" stroke-dasharray="14 18" stroke-linecap="round"/>
${tree(70,364,40)}${tree(519,338,30)}${tree(460,314,36)}${tree(980,284,40)}${tree(1049,318,30)}
<ellipse cx="262" cy="552" rx="122" ry="11" fill="#2f6d3c" opacity=".25"/>
<rect x="160" y="436" width="200" height="114" rx="10" fill="url(#wall)"/><path d="M160 466 h200 v14 q-100 10 -200 0z" fill="#9a6a3e" opacity=".22"/>
<path d="M124 452 Q206 424 260 366 Q314 424 396 452 Q400 470 382 470 H138 Q120 470 124 452Z" fill="url(#roof)"/><path d="M128 458 H392 Q396 470 382 470 H138 Q124 470 128 458Z" fill="#8f2f29"/>
<path d="M228 550 v-44 q0 -22 32 -22 q32 0 32 22 v44z" fill="url(#door)"/><path d="M260 484 v66" stroke="#5a3417" stroke-width="3"/><circle cx="251" cy="522" r="3.5" fill="#ffd75e"/><circle cx="269" cy="522" r="3.5" fill="#ffd75e"/>${win(176,492)}${win(308,492)}
<rect x="222" y="396" width="76" height="32" rx="8" fill="url(#gold)"/><path d="M240 420 l40 -16 M240 404 l40 16" stroke="#70431f" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="826" cy="352" rx="104" ry="10" fill="#2f6d3c" opacity=".25"/>
<rect x="890" y="146" width="28" height="90" rx="6" fill="url(#chim)"/><rect x="885" y="140" width="38" height="14" rx="6" fill="#b98044"/>
<rect x="740" y="226" width="170" height="124" rx="10" fill="url(#wall)"/><path d="M740 252 h170 v14 q-85 9 -170 0z" fill="#553f9c" opacity=".18"/>
<path d="M712 242 Q772 222 826 138 Q878 222 938 242 Q942 258 924 258 H726 Q708 258 712 242Z" fill="url(#roof2)"/><path d="M716 247 H934 Q938 258 924 258 H726 Q712 258 716 247Z" fill="#3e2d7b"/>
<circle cx="770" cy="298" r="16" fill="url(#glass)" stroke="#8b74cf" stroke-width="5"/><circle cx="881" cy="298" r="16" fill="url(#glass)" stroke="#8b74cf" stroke-width="5"/><path d="M800 350 v-38 q0 -26 26 -26 q26 0 26 26 v38z" fill="url(#door2)"/><circle cx="842" cy="324" r="3.5" fill="#ffd75e"/>
${star(906,112,1)}${star(950,186,.7)}${star(700,186,.7)}
${stone(660,478,1)}${stone(350,640,.85)}${tree(412,586,40)}${tree(948,574,42)}
${flower(560,612,'#f78f95')}${flower(592,630,'#ffd75e')}${flower(642,606,'#f78f95')}${flower(160,604,'#ffd75e')}${flower(1040,650,'#fff')}${flower(1066,636,'#f78f95')}
</svg>`);

/* ---------- AI 劍客城堡 ---------- */
save('castle.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 720" role="img" aria-labelledby="t">
<title id="t">AI 劍客城堡地圖：左邊是共通城門，中間是數據瞭望塔，右邊是冒著煙的模型鍛造所</title>
<defs>${g('sky','#5d55b0','#dcb9e6')}${g('far','#a99bd6','#a7b7cf')}${g('g1','#a9d8a4','#70b487')}${g('g2','#7cc191','#438565')}${g('trunk','#8a6248','#573a2c',1)}${g('stone','#fbf6ee','#c6b9ad',1)}${g('stoneIn','#ebe2d8','#b9aca2',1)}${g('tower','#eef0fb','#a3aad0',1)}${g('teal','#62cbba','#1e7469',1)}${g('red','#f88c6c','#b23e36',1)}${g('gate','#7b549a','#46295c',1)}${g('chim','#cbb9a8','#8e7c70',1)}${g('lit','#fff3b8','#ffc35c')}${g('gold','#ffe28a','#e0a034',1)}
<radialGradient id="tree" cx="34%" cy="26%" r="85%"><stop offset="0" stop-color="#8fd69a"/><stop offset=".55" stop-color="#58a878"/><stop offset="1" stop-color="#33775b"/></radialGradient>
<radialGradient id="glow"><stop offset=".3" stop-color="#fff0c0" stop-opacity=".55"/><stop offset="1" stop-color="#fff0c0" stop-opacity="0"/></radialGradient></defs>
<rect width="1120" height="720" fill="url(#sky)"/>
<g fill="#fff8d8"><circle cx="120" cy="80" r="3.5"/><circle cx="260" cy="130" r="2.5"/><circle cx="60" cy="210" r="2.5"/><circle cx="700" cy="90" r="2.5"/><circle cx="1070" cy="230" r="2.5"/><circle cx="450" cy="190" r="2.5"/><circle cx="760" cy="210" r="3"/></g>
${star(330,70,.5)}${star(860,70,.55)}${star(480,110,.4)}
<circle cx="980" cy="96" r="120" fill="url(#glow)"/><path d="M1000 51 A48 48 0 1 0 1025 114 A42 42 0 0 1 1000 51Z" fill="#fff1c0"/>
<path d="M0 400 Q130 270 290 370 Q450 260 620 350 Q780 240 940 340 Q1050 280 1120 330 V720 H0Z" fill="url(#far)"/>
<path d="M0 432 C200 367 380 410 560 389 C760 365 920 346 1120 378 V720 H0Z" fill="url(#g1)"/>
<path d="M0 605 C220 562 420 605 620 583 C820 562 980 562 1120 583 V720 H0Z" fill="url(#g2)"/>
${['M140 690 C210 640 260 610 295 548','M440 520 C490 490 540 480 580 462 C650 470 740 480 800 510'].map(q=>`<path d="${q}" fill="none" stroke="#b58f68" stroke-width="36" stroke-linecap="round"/><path d="${q}" fill="none" stroke="#f6e2c4" stroke-width="29" stroke-linecap="round"/><path d="${q}" fill="none" stroke="#d6b488" stroke-width="4" stroke-dasharray="14 18" stroke-linecap="round"/>`).join('')}
<g fill="#25543f" opacity=".28"><ellipse cx="295" cy="551" rx="176" ry="12"/><ellipse cx="580" cy="461" rx="76" ry="9"/><ellipse cx="910" cy="551" rx="136" ry="11"/></g>
<path d="M200 404 h24 v16 h22 v-16 h26 v16 h22 v-16 h26 v16 h22 v-16 h26 v16 h22 v130 h-190z" fill="url(#stoneIn)"/>
<path d="M232 442 h26 M330 452 h26 M222 498 h20" stroke="#a99b90" stroke-width="5" stroke-linecap="round"/>
<path d="M240 550 v-72 a55 55 0 0 1 110 0 v72z" fill="#a3958a"/><path d="M250 550 v-70 a45 45 0 0 1 90 0 v70z" fill="url(#gate)"/><path d="M272 550 v-108 M295 550 v-115 M318 550 v-108 M250 490 h90 M250 522 h90" stroke="#38204b" stroke-width="4"/>
${[150,370].map(x=>`<rect x="${x}" y="344" width="70" height="206" rx="6" fill="url(#stone)"/><path d="M${x} 356 h70 v12 q-35 8 -70 0z" fill="#4b3a63" opacity=".2"/><rect x="${x+24}" y="396" width="22" height="38" rx="11" fill="url(#lit)" stroke="#a3958a" stroke-width="5"/><path d="M${x+10} 470 h18 M${x+40} 492 h18 M${x+12} 520 h16" stroke="#b5a89c" stroke-width="5" stroke-linecap="round"/><path d="M${x-14} 350 Q${x+18} 326 ${x+35} 276 Q${x+52} 326 ${x+84} 350 Q${x+84} 360 ${x+74} 360 H${x-4} Q${x-14} 360 ${x-14} 350Z" fill="url(#teal)"/><path d="M${x-12} 352 h94 q0 8 -8 8 h-78 q-8 0 -8 -8z" fill="#14564e"/>`).join('')}
<path d="M185 280 V232" stroke="#70431f" stroke-width="5" stroke-linecap="round"/><path d="M187 232 q16 -8 28 0 q8 4 16 0 l-8 13 8 13 q-10 4 -18 0 q-12 -6 -26 0z" fill="url(#red)"/>
<rect x="532" y="176" width="96" height="284" rx="6" fill="url(#tower)"/><path d="M532 190 h96 v12 q-48 9 -96 0z" fill="#4b3a63" opacity=".22"/>
<path d="M504 184 Q556 150 580 62 Q604 150 656 184 Q656 196 644 196 H516 Q504 196 504 184Z" fill="url(#red)"/><path d="M506 186 h148 q-1 10 -10 10 h-128 q-9 0 -10 -10z" fill="#8a2d2a"/><circle cx="580" cy="62" r="8" fill="url(#gold)"/>
<path d="M558 276 v-32 a22 22 0 0 1 44 0 v32z" fill="url(#lit)" stroke="#858db9" stroke-width="6" stroke-linejoin="round"/><path d="M580 224 v52 M558 252 h44" stroke="#858db9" stroke-width="3.5"/>
<rect x="540" y="302" width="80" height="92" rx="9" fill="#4d4a86"/><rect x="550" y="344" width="15" height="40" rx="4" fill="#62cbba"/><rect x="572" y="316" width="15" height="68" rx="4" fill="#ffd05f"/><rect x="594" y="358" width="15" height="26" rx="4" fill="#f88c6c"/>
<path d="M546 420 h18 M592 436 h20" stroke="#8f97c2" stroke-width="5" stroke-linecap="round"/>
<g fill="#f7f2fc"><circle cx="980" cy="290" r="20" opacity=".92"/><circle cx="1004" cy="254" r="16" opacity=".78"/><circle cx="1022" cy="222" r="12" opacity=".6"/></g>
<rect x="960" y="322" width="36" height="100" rx="5" fill="url(#chim)"/><rect x="954" y="314" width="48" height="15" rx="6" fill="#756459"/>
<rect x="800" y="420" width="220" height="130" rx="8" fill="url(#stone)"/><path d="M800 444 h220 v13 q-110 10 -220 0z" fill="#4b3a63" opacity=".2"/>
<path d="M772 434 Q842 408 878 356 H942 Q978 408 1048 434 Q1050 450 1034 450 H786 Q770 450 772 434Z" fill="url(#teal)"/><path d="M775 438 h270 q0 12 -11 12 h-248 q-11 0 -11 -12z" fill="#14564e"/>
<path d="M878 550 v-50 a32 32 0 0 1 64 0 v50z" fill="#3e2738"/><path d="M910 484 Q936 512 930 532 Q926 548 910 548 Q894 548 890 532 Q887 517 899 508 Q900 496 910 484Z" fill="#ff8b45"/><path d="M911 510 Q924 526 920 538 Q917 546 910 546 Q901 545 901 535 Q902 526 911 510Z" fill="#ffe07a"/><path d="M878 550 v-50 a32 32 0 0 1 64 0 v50" fill="none" stroke="#a3958a" stroke-width="7"/>
<rect x="822" y="480" width="34" height="32" rx="7" fill="url(#lit)" stroke="#a3958a" stroke-width="5"/><rect x="964" y="480" width="34" height="32" rx="7" fill="url(#lit)" stroke="#a3958a" stroke-width="5"/>
<g transform="translate(850 392)" fill="url(#gold)">${[0,45,90,135].map(a=>`<rect x="-7" y="-32" width="14" height="64" rx="4" transform="rotate(${a})"/>`).join('')}<circle r="24"/><circle r="10" fill="#9c6716"/></g>
${tree(76,530,34)}${tree(122,556,24)}${tree(704,540,30)}${tree(744,560,21)}${tree(1076,556,32)}
${stone(470,626,.9)}${stone(900,650,.8)}${flower(560,640,'#f7b3d0')}${flower(590,656,'#ffd75e')}${flower(400,660,'#fff')}${flower(1020,640,'#f7b3d0')}
</svg>`);

/* ---------- 手機主畫面圖示 ---------- */
if (process.argv.includes('--icons')) (async () => {
  const { chromium } = require(path.join(process.env.IPAS_TEST_TOOLS, 'node_modules', 'playwright-core'));
  const browser = await chromium.launch({ channel: 'chrome' });
  for (const size of [180, 192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:radial-gradient(circle at 40% 30%,#fff6e4,#fbdcae)"><style>svg{width:84%;height:84%}</style>${headSvg}`);
    await page.screenshot({ path: path.join(assets, `icon-${size}.png`) });
  }
  await browser.close();
})();
