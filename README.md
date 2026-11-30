# 鞋貓劍客 AI 修練場

iPAS「AI 應用規劃師」初級與中級的闖關練習網站，風格仿照 [溪口數位探險隊（XKInfoSec）](https://github.com/upsky0210/XKInfoSec)，主角是羊毛氈風格的鞋貓劍客。不需登入，也不使用 Firebase，紀錄只存在使用者的瀏覽器。

## 開啟網站

用瀏覽器開啟 `site/index.html` 即可。也可以在本資料夾執行：

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

再開啟 `http://127.0.0.1:8000`。部署時把 `site/` 的內容放到靜態網站根目錄（例如 GitHub Pages）。

## 內容

| 冊別 | 科目 | 公告試題 | 學習指引 | 模擬題 | 合計 |
| --- | --- | ---: | ---: | ---: | ---: |
| L11 | 初級科目一：人工智慧基礎概論 | 250 | 39 | 35 | 324 |
| L12 | 初級科目二：生成式 AI 應用與規劃 | 250 | 29 | 34 | 313 |
| L21 | 中級科目一：人工智慧技術應用與規劃 | 150 | 30 | 64 | 244 |
| L22 | 中級科目二：大數據處理分析與應用 | 150 | 40 | 86 | 276 |
| L23 | 中級科目三：機器學習技術與應用 | 150 | 40 | 78 | 268 |

- 公告試題：經濟部 iPAS 官網公告的 19 份試卷（初級 114-4～115-4、中級 114-2、115-1、115-2）。答案以官方 PDF 為準，並與 ipasAI 整理的答案索引逐題交叉檢查。中級 115-2 的短解析參考 ipasAI v0.4.0 的逐題對位報告，另補充計算及程式題解析。
- 學習指引練習題：官方五冊學習指引章末練習題與官方解析。依初級勘誤表更正兩題；另有 7 題官方解析有誤或不精確，已加上「編註」。與另一題完全相同的 G-L11-3.1-09 不收錄。
- 模擬題：[ipasAI v0.4.0](https://github.com/zero2005x/ipasAI/releases/tag/v0.4.0) 的 297 題原創情境題，採 CC BY-NC-SA 4.0 授權，網站頁尾已標示來源。
- 題型：情境題、觀念題、反向題、計算題、選型題、診斷題、程式判讀、題組題全部收錄。

## 玩法

- 初級是「鞋貓森林村」，中級是「AI 劍客城堡」。每一科是一個區域，每一章是一關。
- 每關最多隨機抽 7 題，答對 5／7 以上算精熟，門檻按題數換算並進位。卡關時可以請鞋貓刪掉一個錯誤選項。
- 一科所有章節都精熟可得徽章；所有章節完成後開放該科總複習（隨機 10 題）。
- 歷屆試卷每份 50 題，初級 75 分鐘、中級 90 分鐘，單科 70 分及格。時間到自動交卷，交卷後檢討。
- 闖關答錯時立即記錄，歷屆試卷在交卷時記錄。在錯題練習中答對就移出。

## 題目正確性

1. `tools/check_official.py` 檢查 950 題公告試題答案，並逐卷核對 PDF 擷取文字的字元。
2. 93 張題庫圖表、公式與程式碼截圖逐一與官方 PDF 核對。已修正中級 115-1 的 L22 第 48～50 題、L23 第 44～48 題的題組附圖歸屬，以及中級 115-2 L23 第 13 題的公式位置。
3. [抽驗清單.md](抽驗清單.md) 保留原版盲答和抽驗紀錄。模擬題 `SIM-L22103-001` 已依原始樣本數和轉換率重算雙尾 p 值。
4. `node tools/check_site.js` 檢查網站資料（每題 4 個不重複選項、答案範圍、解析、圖片存在、每份試卷 50 題）。

## 重新產生題庫

```powershell
python -I -X utf8 tools/parse_exams.py     # 公告試題 PDF → build/official_parsed.json、site/assets/q/*.png
python -I -X utf8 tools/check_official.py  # 答案與全文比對
python -I -X utf8 tools/parse_guides.py    # 學習指引 → build/guide_parsed.json
python -I -X utf8 tools/build_bank.py      # 合併三種來源 → build/bank.json（圖片轉 WebP）
python -I -X utf8 tools/export_site.py     # → site/worlds.js、site/data/*.js
node tools/check_site.js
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

`site/assets/` 的鞋貓劍客（`puss.svg`、`puss-head.svg`）、森林村地圖（`village.svg`）與城堡地圖（`castle.svg`）都是手繪 SVG，用 SVG 濾鏡做出羊毛氈的毛邊、交錯纖維與霧面陰影（`tools/felt_svg.py` 統一套用）；網頁卡片與按鈕也用纖維紋理和虛線縫線呈現毛氈質感。角色是原創造型（青綠羽毛帽、紅圍巾、木劍與 AI 卷軸），沒有沿用電影版的鞋貓設計。
