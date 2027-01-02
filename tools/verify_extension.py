"""Check the 240 reviewed items against the shipped site. Run only reviewed, pinned examples."""
import contextlib
import hashlib
import html
import io
import json
import math
import re
import sqlite3
from pathlib import Path
from collections import Counter
import numpy
import pandas
import sklearn

root = Path(__file__).resolve().parents[1]
items = [json.loads(line) for line in (root/'tools/extension.jsonl').read_text(encoding='utf8').splitlines()]
assert Counter(q['vol'] for q in items) == dict(L11=32, L12=28, L21=40, L22=70, L23=70)
assert len({q['stem'] for q in items}) == 240
digest = hashlib.sha256('\n'.join(q.get('code','') for q in items).encode()).hexdigest()
if digest != '162ced0a4a84025f58a51059258bac14b2cba7ee6f3d7bdba48fa0ad16641d61':
    raise ValueError('Review the Python and SQL examples before changing the approved digest')
bank = {}
for file in (root/'site/data').glob('L??.js'):
    for q in json.loads('[' + file.read_text(encoding='utf8').split(' = [',1)[1].strip()[:-1]):
        if q['src'] == 'extension':
            bank[q['id']] = q
assert len(bank) == len(items)
# Independent calculations for numerical questions, in the units used by each option.
calc = {
    37:20/(8-3), 64:max(3+4,5)+2, 66:math.ceil(75*1.2/16),
    71:50000*(800*30+200*90)/1e6, 72:30000/(.5-.2)/10000, 73:100*(100-80)/80,
    74:1200*.15*4/60*450, 76:min(100*10+3*500,30*10+5*500),77:2*.4+.1,
    81:30*24*60*.001,84:120*(120-100),90:100*.02+5*.1,96:.8*.6+.3*.4,
    97:4/10,98:(8192-1200-1000)//700,102:(100*2+300*6)/400,105:1e8*40*4/1e9,
    108:100*80/20/8,109:100*(1-1000/1e6),113:1/(9+1),114:round(400/550,3),
    116:3e8*2/60000,117:(4096/1024)**2,118:2e6*768*4/1e9,124:12/math.sqrt(36),
    126:.05/20,128:1-.85,129:100*(55-40)/40,130:(1/.5)**2,132:.2+.3+.4,
    139:1-.7*.6,140:-3*2,141:10*.2*.8,142:(42.5-50)/5,144:25*10,
    145:(32-5)//2+1,146:(27+1)*16,150:6*4+5*2,153:1*3+2*0-4,155:100*9/10,
    156:numpy.dot([1,0],[0,1]),157:numpy.linalg.matrix_rank([[1,2],[3,6]]),159:3-.1*6,160:math.ceil(1030/64),162:.04*.5**3,
    170:(64/80-36/60)*100,172:30/50,175:4*3*2*5,176:8,
}
print('NumPy', numpy.__version__, 'Pandas',pandas.__version__, 'sklearn',sklearn.__version__, 'SQLite',sqlite3.sqlite_version)
rows = ['# 116 評鑑範圍延伸題核對表', '',
        '這 240 題為自編練習。題號依原始題源排序，答案依網站實際選項。程式輸出由 tools/verify_extension.py 核對。', '',
        '題號 | 考點 | 正解 | 核對方式 | 解析', '---|---|---|---|---']
counts = Counter()
for i,q in enumerate(items,1):
    r = bank[q['id']]
    assert r['ch'] == q['vol']+'-'+q['ch']
    assert html.unescape(r['stem']).startswith('<p>'+q['stem']+'</p>')
    assert html.unescape(r['explain']) == '<p>'+q['explain']+'</p>' and q['explain']
    opts = list(map(html.unescape,r['options']))
    assert len(set(opts)) == 4 and opts == q['options'] and 'ABCD'[r['answer']] == q['answer']
    key = opts[r['answer']]
    method = '選項與題意'
    if i in calc:
        value = float(re.search(r'-?[0-9.]+',key.replace('−','-')).group())
        assert math.isclose(value,calc[i]), (i,key,calc[i])
        method = '重算'
    if i == 140:
        assert key == 'exp(−6)' and math.isclose(math.exp(calc[i]), math.exp(-3)**2)
    if i == 145:
        assert key == f'{calc[i]}×{calc[i]}'
    if i == 154:
        shape = (numpy.zeros((120,8)) @ numpy.zeros((8,3))).shape
        assert key == '×'.join(map(str,shape))
        method = '重算'
    if i == 158:
        vec = numpy.array([3,4])
        assert key == '(%g,%g)' % tuple(vec/numpy.linalg.norm(vec))
        method = '重算'
    if 'code' in q:
        code = html.unescape(r['stem'].split('<code>')[1].split('</code>')[0])
        assert code == q['code']
        method = q['lang']
        if method == 'SQL':
            with sqlite3.connect(':memory:') as db:
                [(value,)] = db.execute(code).fetchall()
            result = str(value)
        else:
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                exec(compile(code,q['id'],'exec'),{})
            result = output.getvalue().strip()
        print(q['id'],result)
        assert result == key,(i,result,key)
    counts[method]+=1
    rows.append(f"{q['id']} | {q['topic']} | {q['answer']} · {key} | {method} | {q['explain']}")
assert counts == {'Python':55,'SQL':5,'重算':51,'選項與題意':129}
print(counts)
(root/'延伸題核對.md').write_text('\n'.join(rows)+'\n',encoding='utf8')
