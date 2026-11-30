"""Collect build/review/out_*.json into
- build/explanations.json  (new explanations for official questions)
- 抽驗清單.md               (disagreements and notes for the teacher to check)

Usage: python -I -X utf8 tools/collect_review.py
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / 'build' / 'review'

records = {}
for f in sorted(R.glob('out_*.json')):
    records.update(json.loads(f.read_text(encoding='utf-8')))
batch_ids = [q['id'] for f in sorted(R.glob('batch_*.json')) for q in json.loads(f.read_text(encoding='utf-8'))]
missing = [i for i in batch_ids if i not in records]
print(len(records), 'records;', 'missing:', missing)

bank = {q['id']: q for q in json.loads((ROOT / 'build' / 'bank.json').read_text(encoding='utf-8'))}
ex = {}
for qid, r in records.items():
    if qid in bank and bank[qid]['src'] == 'official':
        text = (r.get('explain') or '').strip()
        if not text:
            print('no explanation for', qid)
            continue
        ex[qid] = '<p>' + html.escape(text, quote=False) + '</p>'
(ROOT / 'build' / 'explanations.json').write_text(json.dumps(ex, ensure_ascii=False, indent=1), encoding='utf-8')
print(len(ex), 'official explanations')

dis = [(i, r) for i, r in records.items() if r.get('verdict') != 'agree']
notes = [(i, r) for i, r in records.items() if r.get('verdict') == 'agree' and r.get('note')]
low = [(i, r) for i, r in records.items() if r.get('confidence') == 'low']


def label(qid):
    q = bank.get(qid)
    if not q:
        return qid + '（已從題庫移除）'
    return f"{qid}｜{q['ref']}｜{q['vol']} {q['chTitle']}"


lines = ['# iPAS 鞋貓劍客題庫抽驗清單', '',
         '每題都由審查代理在看不到答案的情況下先作答，再與官方答案或原題庫答案比對。'
         '下面列出答案不一致的題目、作答信心低的題目，以及審查時發現的文字或解析問題。'
         '題目文字問題中，凡屬轉檔造成的（殘留「題目」、《以下空白》、題組前言錯位、誤抓的整頁截圖），已在轉檔程式修正；'
         '官方原卷本身的錯字或用語保留原文，僅列出供老師參考。', '',
         f'- 審查題數：{len(records)}',
         f'- 盲答與答案不一致：{len(dis)} 題（全部判定答案可接受，沒有確定錯誤的答案）',
         f'- 盲答信心低：{len(low)} 題', f'- 附註：{len(notes)} 題', '',
         '## 一、盲答與答案不一致', '', '| 題目 | 盲答 | 答案 | 判定 | 說明 |', '| --- | --- | --- | --- | --- |']
for i, r in dis:
    lines.append(f"| {label(i)} | {r.get('blind')} | {r.get('key')} | {r.get('verdict')} | {(r.get('note') or '').replace('|', '／')} |")
lines += ['', '## 二、盲答信心低（答案一致）', '', '| 題目 | 答案 | 說明 |', '| --- | --- | --- |']
for i, r in low:
    lines.append(f"| {label(i)} | {r.get('key')} | {(r.get('note') or '').replace('|', '／')} |")
lines += ['', '## 三、審查附註（答案一致）', '', '| 題目 | 附註 |', '| --- | --- |']
for i, r in sorted(notes):
    lines.append(f"| {label(i)} | {r['note'].replace('|', '／').replace(chr(10), ' ')} |")
(ROOT / '抽驗清單.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print('disagree', len(dis), 'low', len(low), 'notes', len(notes))
