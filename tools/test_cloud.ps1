# 啟動 Auth／Firestore Emulator，跑規則測試與瀏覽器測試。不會連到任何正式專案。
# 用法：pwsh tools/test_cloud.ps1 [-Tools 測試工具資料夾] [-Only rules|browser]
param([string]$Tools = 'C:\AI\tools\ipas-emulator', [ValidateSet('all', 'rules', 'browser')][string]$Only = 'all')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$jdk = (Get-ChildItem "$Tools\jdk\*\bin\java.exe" | Select-Object -First 1).DirectoryName
$env:PATH = "$jdk;$env:PATH"
$env:JAVA_HOME = Split-Path $jdk
$env:IPAS_TEST_TOOLS = $Tools
$env:FIREBASE_CLI_DISABLE_UPDATE_CHECK = '1'
$run = @{ all = 'node tools/check_rules.mjs && node tools/check_browser.mjs'; rules = 'node tools/check_rules.mjs'; browser = 'node tools/check_browser.mjs' }[$Only]
Push-Location $root
try { node "$Tools\node_modules\firebase-tools\lib\bin\firebase.js" emulators:exec --project demo-ipas --only auth,firestore $run; exit $LASTEXITCODE } finally { Pop-Location }
