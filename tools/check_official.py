"""Integrity checks for build/official_parsed.json.

1. Answer letter from the PDF answer column == answer in ipasAI official_index.json.
2. Every non-space character on each exam's pages (minus headers/footers) appears in the
   parsed questions, and nothing extra was added (multiset comparison).
3. Each question has 4 non-empty, distinct options.
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from parse_exams import HEADER_RE  # noqa: E402

qs = json.loads((ROOT / 'build' / 'official_parsed.json').read_text(encoding='utf-8'))
idx = json.loads((ROOT / 'repo' / 'docs' / 'data' / 'official_index.json').read_text(encoding='utf-8'))
key = {(o['exam'], o['volume'], int(re.search(r'Q(\d+)$', o['id']).group(1))): o['answer'] for o in idx}

errors = []
for q in qs:
    k = (q['exam'], q['volume'], q['q'])
    if key.get(k) != q['pdfAnswer']:
        errors.append(f"{q['id']} answer pdf={q['pdfAnswer']} index={key.get(k)}")
    opts = q['options']
    if list(opts) != ['A', 'B', 'C', 'D']:
        errors.append(f"{q['id']} option letters {list(opts)}")
    texts = [o['text'] for o in opts.values()]
    for L, o in opts.items():
        if not o['text'] and not o['imgs']:
            errors.append(f"{q['id']} option {L} empty")
    if len(set(texts)) != 4 and all(texts):
        errors.append(f"{q['id']} duplicate options")
    if not any(isinstance(b, str) and b for b in q['stem']) and not q['stem']:
        errors.append(f"{q['id']} empty stem")

SKIP = re.compile(r'\s|[；;]')


def chars_of_question(q):
    parts = []
    for b in ([] if 'groupOf' in q else (q['group'] or [])) + q['stem']:
        if isinstance(b, str):
            parts.append(b)
    for L, o in q['options'].items():
        parts.append(f'({L})' + o['text'])
    parts.append(q['pdfAnswer'])
    parts.append(str(q['q']))
    return Counter(SKIP.sub('', ''.join(parts)))


FULL = str.maketrans('ＡＢＣＤ（）．０１２３４５６７８９', 'ABCD().0123456789')
by_exam = {}
for q in qs:
    by_exam.setdefault(f"{q['exam']}_{q['volume']}", []).append(q)
for name, items in by_exam.items():
    doc = pymupdf.open(ROOT / 'source' / 'exams' / f'{name}.pdf')
    src = Counter()
    for p in doc:
        h = p.rect.height
        for b in p.get_text('dict')['blocks']:
            if b['type'] == 1:
                continue
            for l in b['lines']:
                t = ''.join(s['text'] for s in l['spans']).replace('　', ' ').strip()
                if not t:
                    continue
                y0, y1 = l['bbox'][1], l['bbox'][3]
                if y1 < 90 or y0 > h - 40:
                    continue
                if '公告試題' in t or '考試日期' in t or re.match(r'^第[一二三]科：', t) or '頁，共' in t:
                    continue
                if re.sub(r'\s', '', t) in ('答', '案', '答案', '題目'):
                    continue
                t = re.sub(r'^[一二]、(選擇題|程式題)\s*', '', t).replace('《以下空白》', '')
                src.update(SKIP.sub('', t.translate(FULL)))
    got = Counter()
    for q in items:
        got.update(chars_of_question(q))
    # the parser removes the dot after question numbers
    missing = src - got
    extra = got - src
    missing.pop('.', None)
    if missing or extra:
        errors.append(f'{name} text diff missing={dict(missing.most_common(12))} extra={dict(extra.most_common(12))}')

print('\n'.join(errors) if errors else 'all checks passed')
print(len(errors), 'problems')
sys.exit(bool(errors))
