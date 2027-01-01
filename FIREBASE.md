# Google 登入與跨裝置同步

未設定時（`site/firebase-config.js` 為 `null`），網站就是原本的訪客模式。同步只開放站主的帳號，其他人登入後仍可用訪客練習，資料不會上傳。

## 站主要在 Console 做的事

目前的專案是 `ipas-practice-e7f50`（Spark 免費方案，Firestore 在 asia-east1）。2027-01-01 已完成全部 6 步（第 5 步用本機網站登入）。登入不限學校網域，能不能同步只看 `ipasOwners`。

1. 在 [Firebase Console](https://console.firebase.google.com/) 建立 **iPas 專用**專案，不要用練功王國或 3D 校園的專案。免費方案即可，Google Analytics 可關閉。
2. 新增「網頁應用程式」，不必勾選 Hosting。把 `apiKey`、`authDomain`、`projectId`、`appId` 填進 `site/firebase-config.js`（檔案內有範例）。這四項是公開設定。Service Account、私鑰、OAuth client secret 不可放進專案。
3. Authentication → Sign-in method 啟用 Google，選支援信箱。Settings → Authorized domains 加入 `upsky0210.github.io`。
4. Firestore Database 建立資料庫，選「正式版模式」。到「規則」貼上 `firestore.rules` 全文並發布。不需要建立索引。
5. 部署網站後用自己的帳號登入一次，畫面會顯示「此帳號尚未啟用同步」。展開「我是站主」可看到自己的 UID，請和 Authentication → Users 列出的 UID 核對。
6. 在 Firestore 建立集合 `ipasOwners`，文件 ID 填 UID，欄位 `enabled`，型別 boolean，值 `true`。回網站按「重新確認」。

## 使用方式

- **共用電腦**（預設）：登入只到分頁關閉。待傳紀錄放在這個分頁，不寫入硬碟快取。離開前等到「已同步」，按登出，再關閉分頁。網站登出不會登出瀏覽器裡的 Google 帳號。
- **私人裝置**：記住登入，離線作答會保存，連線後補傳。
- **首次匯入**：登入後由本人選擇合併、只用雲端或取消。訪客原檔保留，同一份紀錄不會重複匯入。
- **兩台答案不同**：同一輪的同一題在兩台選了不同答案時會停下來問，沒選的版本存進歷史紀錄。
- **清空後才上線的舊裝置**：清空前就離線的裝置送來的錯題不會自動加回，會問要不要保留。

## 備份、停用、回復

- 「我的紀錄」可下載訪客備份與帳號備份。訪客備份可以匯入帳號；帳號備份是完整的雲端資料，供保存查閱，網站沒有還原功能。
- 停用同步：把 `ipasOwners/{UID}` 的 `enabled` 改成 `false`，立即生效。或把 `site/firebase-config.js` 改回 `null` 後重新部署。
- 回復舊版：還原合併提交後重新部署。訪客紀錄的鍵和格式沒有改，舊版可以直接讀；登入後才產生的紀錄只在雲端，回復前先下載帳號備份。

## 設計

| 檔案 | 用途 |
| --- | --- |
| `site/sync-core.js` | 合併規則與資料檢查，純函式 |
| `site/store.js` | 訪客與帳號的儲存層、待傳佇列 |
| `site/cloud.js` | 登入、權限、監聽、上傳 |
| `site/account.js` | 帳號、匯入、衝突、歷史畫面 |
| `site/vendor/` | 官方 Firebase Web 模組 13.5.1，由 `tools/vendor_firebase.py` 下載，只改了載入路徑。放在網站內，離線才能確認登入身分 |

- 每個操作記錄「哪一格從什麼變成什麼」。本機先存，再用 Firestore 交易套用，確認後才從佇列移除，重送結果相同。
- 每一輪有固定的場次 ID，狀態只能往前走。已完成的一輪不能再改，離線舊裝置無法復活。
- 錯題次數是「累計答錯 − 已移除」。答對只移除當下看得到的錯誤，另一台新增的錯誤會留著。清空是把 `clear` 加 1，舊版本的錯題自動失效。
- 雲端每次連線寫入一次根文件取得伺服器時間，用來校正試卷倒數。計時期間不寫雲端。
- 網站只操作 `ipas:`、`ipas-u:` 開頭的鍵。

## 測試

```powershell
node tools/check_site.js
node tools/check_flows.js
node tools/check_sync.js
pwsh tools/test_cloud.ps1
```

`test_cloud.ps1` 需要測試工具資料夾（預設 `C:\AI\tools\ipas-emulator`，內有 JDK 21、firebase-tools 15、firebase、@firebase/rules-unit-testing、playwright-core）和 Chrome。只連本機 Emulator。

### 驗證狀況（2027-01-01，Windows 11、桌面 Chrome、Firebase Emulator）

| 項目 | 結果 |
| --- | --- |
| 規則：未登入、未授權、停用、跨 UID、未驗證信箱、非 Google 登入、偽造授權、非法資料 | 通過（107 項） |
| 合併：去重、衝突、清空、匯入、時鐘、帳號切換 | 通過（19 項） |
| 瀏覽器：授權與匯入、換機續答、離線重開補傳、共用電腦登出、試卷倒數與同時逾時、兩分頁、模組被擋、320–1280 px 版面、名詞小教室 | 通過（7 組情境；手機為模擬視窗） |
| 正式 Firebase 專案、真實 Google 帳號 | 本機網站＋內建瀏覽器：登入、未授權擋下、授權後同步、作答寫入、重新載入接回，通過。**兩台實體裝置之間未測** |
| iPhone Safari、Android Chrome、已安裝的 PWA、Edge | **未測**，需要真機 |
| 公開網站 | 2027-01-01 已部署同步與名詞小教室，`firestore.rules` 已先發布。內建瀏覽器以真實帳號測試：登入、「懂了」標記寫入雲端、重新載入接回、取消標記，通過。線上名詞練題紀錄**未測**（Emulator 通過） |
