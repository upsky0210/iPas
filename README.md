# 鞋貓劍客 AI 修練場

iPAS「AI 應用規劃師」初級與中級的闖關練習網站，風格仿照 [溪口數位探險隊（XKInfoSec）](https://github.com/upsky0210/XKInfoSec)，主角是繪本風格的鞋貓劍客。不需登入即可練習，紀錄存在使用者的瀏覽器。站主可用 Google 帳號跨裝置同步，設定與說明見 [FIREBASE.md](FIREBASE.md)。

## 開啟網站

用瀏覽器開啟 `site/index.html` 即可。也可以在本資料夾執行：

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

再開啟 `http://127.0.0.1:8000`。部署時把 `site/` 的內容放到靜態網站根目錄（例如 GitHub Pages）。

## 內容

| 冊別 | 科目 | 公告試題 | 學習指引 | 模擬題 | 116 自編 | 延伸題 | 合計 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| L11 | 初級科目一：人工智慧基礎概論 | 250 | 39 | 35 | 45 | 32 | 401 |
| L12 | 初級科目二：生成式／代理式 AI 應用與規劃 | 250 | 29 | 34 | 70 | 28 | 411 |
| L21 | 中級科目一：人工智慧技術應用與規劃 | 150 | 30 | 64 | 0 | 40 | 284 |
| L22 | 中級科目二：大數據處理分析與應用 | 150 | 40 | 86 | 0 | 70 | 346 |
| L23 | 中級科目三：機器學習技術與應用 | 150 | 40 | 78 | 0 | 70 | 338 |
| | 總計 | 950 | 178 | 297 | 115 | 240 | 1,780 |

- 公告試題：經濟部 iPAS 官網公告的 19 份試卷（初級 114-4～115-4、中級 114-2、115-1、115-2）。答案以官方 PDF 為準，並與 ipasAI 整理的答案索引逐題交叉檢查。中級 115-2 的短解析參考 ipasAI v0.4.0 的逐題對位報告，另補充計算及程式題解析。
- 學習指引練習題：官方五冊學習指引章末練習題與官方解析。依初級勘誤表更正兩題；另有 7 題官方解析有誤或不精確，已加上「編註」。與另一題完全相同的 G-L11-3.1-09 不收錄。
- 模擬題：[ipasAI v0.4.0](https://github.com/zero2005x/ipasAI/releases/tag/v0.4.0) 的 297 題原創情境題，採 CC BY-NC-SA 4.0 授權，網站頁尾已標示來源。
- 116 新綱自編題由 Muse 提供，經逐題校訂。七個補充章節只供練習，未列入官方試卷。詳見 [逐題核對](116逐題核對.md) 和 `tools/questions-116.json`。
- 240 題延伸練習依 [116 年適用評鑑範圍](https://ipd.nat.gov.tw/ipas/certification/AIAP/news/e37733dc98e846788374b32ed2bcdf26) 自編，編入各冊相關章節，與官方試卷分開。題目見 [題庫原稿](tools/extension.jsonl)，每題正解、解析和驗證方式見 [逐題核對表](延伸題核對.md)。
- 公部門、金融業、著作權及產業應用情境分別參考 [數位發展部手冊](https://www-api.moda.gov.tw/File/Get/moda/zh-tw/WwHCroVhwWy52dw)、[金管會 AI 指引](https://www.fsc.gov.tw/uploaddowndoc?file=news%2F202406201527520.pdf&filedisplay=%E9%99%84%E4%BB%B6_%E9%87%91%E8%9E%8D%E6%A5%AD%E9%81%8B%E7%94%A8AI%E6%8C%87%E5%BC%95.pdf&flag=doc)、[智慧財產局函釋](https://www.tipo.gov.tw/tw/copyright/692-86740.html) 與 [產業發展署資料](https://www.ida.gov.tw/ctlr?PRO=news.rwdNewsView&id=43178)。
- 題型：情境題、觀念題、反向題、計算題、選型題、診斷題、程式判讀、題組題全部收錄。

## 玩法

- 初級是「鞋貓森林村」，中級是「AI 劍客城堡」。每一科是一個區域，每一章是一關。
- 每關最多隨機抽 7 題，答對 5／7 以上算精熟，門檻按題數換算並進位。卡關時可以請鞋貓刪掉一個錯誤選項。
- 一科所有章節都精熟可得徽章；所有章節完成後開放該科總複習（隨機 10 題）。
- 歷屆試卷每份 50 題，初級 75 分鐘、中級 90 分鐘，單科 70 分及格。時間到自動交卷，交卷後檢討。
- 闖關答錯時立即記錄，歷屆試卷在交卷時記錄。在錯題練習中答對就移出。

- `#terms` 名詞小教室收錄初級 132 個名詞：白話解釋、例子、易混淆比較和相關題目，先顯示 ★★★（20 題以上提到）。「懂了」標記與練題紀錄登入後會同步。
- 每科可展開「依題源練習」，分開抽公告試題、學習指引、原創模擬題、延伸題及初級新綱自編題。
- [中級名詞小教室](https://upsky0210.github.io/iPas/#terms/advanced) 有 36 個名詞和 18 組比較。[公式速查](https://upsky0210.github.io/iPas/#formula) 有 18 張公式卡與算例。
- [程式判讀與模擬考](https://upsky0210.github.io/iPas/#lab) 有 11 個單元共 60 題。L22、L23 各有兩種隨機模考，每份 50 題、90 分鐘，含連續題組。依 [官方程式題比重說明](https://ipd.nat.gov.tw/ipas/certification/AIAP/news/ffdba0fcdbda40baadeef2a1bdc0230e)，A 卷安排 12 題、B 卷 13 題，兩種各做一次合計 25%。不同次抽題可能重複。
- [中級計畫](https://upsky0210.github.io/iPas/#plan2) 按 [116 年簡章](https://ipd.nat.gov.tw/ipas/certification/AIAP/news/02bea87fa0d648ee97b3a5df18e6b416) 提供兩梯倒數、科一搭配科二或科三的讀書路線。中級計畫偏好限本機，登入共用電腦模式限當前分頁。題目作答、錯題與名詞標記沿用既有同步。
- 不確定的題目可標為待複習，總複習優先抽取。原本已得的徽章與開放的總複習會保留。歷屆試卷的標記在交卷後生效。
- 在錯題本或結算檢討展開題目可複製 AI 教練提示詞。含圖題需另附截圖。網站不向 AI 傳送資料。
- `#plan` 提供 116 初級考程、新舊主題對照與每週練習安排。以選定科目的全部題數估算，設定存在本機，登入後會同步。
- 以 HTTPS 或 localhost 首次連線完成下載後，可離線使用。更新後關閉同站所有分頁再開啟。直接開啟本機檔案不支援安裝與離線快取。

## 題目正確性

1. `tools/check_official.py` 檢查 950 題公告試題答案，並逐卷核對 PDF 擷取文字的字元。
2. 93 張題庫圖表、公式與程式碼截圖逐一與官方 PDF 核對。已修正中級 115-1 的 L22 第 48～50 題、L23 第 44～48 題的題組附圖歸屬，以及中級 115-2 L23 第 13 題的公式位置。
3. [抽驗清單.md](抽驗清單.md) 保留原版盲答和抽驗紀錄。模擬題 `SIM-L22103-001` 已依原始樣本數和轉換率重算雙尾 p 值。
4. `node tools/check_site.js` 檢查網站資料（每題 4 個不重複選項、答案範圍、解析、圖片存在、每份試卷 50 題）。

5. `python -X utf8 tools/verify_extension.py` 比對網站實際顯示的 240 題、重算 51 題，並執行 55 題 Python 和 5 題 SQLite，輸出須與正解完全相同。其餘 129 題依題意、選項及解析逐題審核。需安裝 NumPy、pandas 和 scikit-learn。程式內容有變更時，先審查再更新允許執行的摘要值。
6. `pwsh -NoProfile -File tools/test_cloud.ps1` 使用本機 Firebase Emulator 和 Chrome 測試授權、離線、同步及新舊關卡續答，設定見 [FIREBASE.md](FIREBASE.md)。

## 重新產生題庫

```powershell
python -I -X utf8 tools/parse_exams.py     # 公告試題 PDF → build/official_parsed.json、site/assets/q/*.png
python -I -X utf8 tools/check_official.py  # 答案與全文比對
python -I -X utf8 tools/parse_guides.py    # 學習指引 → build/guide_parsed.json
python -I -X utf8 tools/build_bank.py      # 合併五種來源 → build/bank.json（圖片轉 WebP）
python -I -X utf8 tools/export_site.py     # → site/worlds.js、site/data/*.js
node tools/build_glossary.js              # 名詞小教室：初、中級名詞與各冊題庫 → site/data/glossary.js
python -I -X utf8 tools/offline.py        # 每次修改 site 後、提交前更新離線清單
node tools/check_site.js
node tools/check_flows.js
node tools/check_sync.js
python -X utf8 tools/verify_extension.py
```

- `source/`：官方試卷（`source/exams/114-4_L11.pdf` 這類檔名）、學習指引（`source/guides/L11_guide.pdf`）、勘誤表與簡章 PDF，從 [iPAS 學習資源](https://ipd.nat.gov.tw/ipas/certification/AIAP/learning-resources) 下載。不放進 Git。
- `repo/`：ipasAI v0.4.0 原始專案，用 `git clone --depth 1 --branch v0.4.0 https://github.com/zero2005x/ipasAI.git repo` 取得。不放進 Git。
- 只修改網站畫面時不需要上面兩個資料夾；`site/` 本身就是完整網站。

## 更新公開網站

GitHub Pages 讀取 `gh-pages` 分支，內容就是 `site/` 資料夾。在 `main` 提交修改後執行：

```powershell
git subtree push --prefix site origin gh-pages
```
- `tools/overrides.json`：學習指引勘誤、模擬題修正及官方題格式調整。`tools/image_alt.json` 保存圖片的替代文字。
- `build/review/`：盲答審查紀錄；`build/explanations.json` 是公告試題解析。

## 原創插畫

`site/assets/` 的鞋貓劍客（`puss.svg`、`puss-head.svg`）、森林村地圖（`village.svg`）與城堡地圖（`castle.svg`）都是繪本風格的手繪 SVG，只用形狀和漸層，不用濾鏡，所以放大後邊緣仍然清楚；網頁卡片與按鈕保留淡淡的紙感紋理和虛線縫線。插圖由 `node tools/build_art.js` 產生，加上 `--icons` 會一起輸出手機圖示 `icon-*.png`；改完要重跑 `tools/offline.py`。角色是原創造型（青綠羽毛帽、紅圍巾、木劍與 AI 卷軸），沒有沿用電影版的鞋貓設計。
