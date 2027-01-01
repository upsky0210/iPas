"""下載固定版本的官方 Firebase Web 模組到 site/vendor，改成相對路徑載入，離線也能確認登入身分。

升級時改 VERSION，執行後核對印出的 SHA-256，再跑 tools/offline.py 與全部測試。
"""
import hashlib
import re
import urllib.request
from pathlib import Path

VERSION = '13.5.1'
BASE = f'https://www.gstatic.com/firebasejs/{VERSION}/'
out = Path(__file__).resolve().parents[1] / 'site' / 'vendor'
out.mkdir(exist_ok=True)
for name in ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']:
    raw = urllib.request.urlopen(BASE + name).read()
    print(name, hashlib.sha256(raw).hexdigest())
    text = raw.decode('utf-8').replace(f'"{BASE}firebase-app.js"', '"./firebase-app.js"')
    text = re.sub(r'\n?//# sourceMappingURL=.*\s*$', '\n', text)
    assert not re.search(r'from\s*"https://', text), name
    (out / name).write_text(f'/* Firebase JS SDK {VERSION}, Apache-2.0, {BASE}{name} */\n' + text, encoding='utf-8', newline='\n')
