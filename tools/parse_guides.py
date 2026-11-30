"""Parse practice questions (with official answers and explanations) from the 5 study guides.

Usage: python -I -X utf8 tools/parse_guides.py
Reads  source/guides/L??_guide.pdf ; writes build/guide_parsed.json
"""
import json
import re
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'build'
FIG = ROOT / 'site' / 'assets' / 'q'

OPT = re.compile(r'^[（(]\s*([A-D])\s*[）)]\s*(.*)$')
QNUM = re.compile(r'^(\d{1,2})\s*[.．、]\s*(?!Ans)(.*)$')
ANS = re.compile(r'^(\d{1,2})\s*[.．、]\s*Ans\s*[（(：:]?\s*([A-D](?:\s*[,、，]\s*[A-D])*)\s*[）)]?\s*(.*)$', re.I)
PAGE_HDR = re.compile(r'^(\d+-\d+|第[一二三四五六七八九十]+章.*|.*學習指引.*)$')


def join(a, b):
    if not a:
        return b
    if re.search(r'[A-Za-z0-9,;:)]$', a) and re.match(r'^[A-Za-z0-9(]', b):
        return a + ' ' + b
    return a + b


def lines_of(doc):
    for pno, page in enumerate(doc):
        h = page.rect.height
        rows = []
        for b in page.get_text('dict')['blocks']:
            if b['type'] == 1:
                continue
            for l in b['lines']:
                raw = ''.join(s['text'] for s in l['spans'])
                x0, y0, x1, y1 = l['bbox']
                if re.search(r'[-]', raw) and y1 < 90:
                    continue  # running header with decorative glyphs
                t = re.sub(r'[-]', '', raw).replace('　', ' ').strip()
                if not t:
                    continue
                if (y1 < 75 or y0 > h - 50) and (PAGE_HDR.match(t) or len(t) < 30):
                    continue
                if re.fullmatch(r'\d+-\d+', t):
                    continue
                rows.append((y0, x0, x1, t))
        rows.sort()
        for y0, x0, x1, t in rows:
            yield pno, x0, x1, t


def parse(vol):
    doc = pymupdf.open(ROOT / 'source' / 'guides' / f'{vol}_guide.pdf')
    sets = []          # list of {'qs': {n: q}, 'ans': {n: (letter, expl)}}
    cur_q = None
    cur_a = None
    mode = None
    chapter_hint = None
    for pno, x0, x1, t in lines_of(doc):
        m_ch = re.match(r'^第\s*([一二三四五六七八九十]+)\s*章\s*(.*)$', t)
        if m_ch and len(t) < 40:
            chapter_hint = t
        a = ANS.match(t)
        if a:
            n = int(a.group(1))
            s = sets[-1] if sets else None
            if s is None:
                continue
            if n in s['ans']:
                # a second answer block with the same number belongs to a later set
                pass
            rest = a.group(3)
            cur_a = [a.group(2).replace(' ', ''), rest.split('解析', 1)[1].lstrip('：: ') if '解析' in rest else '']
            s['ans'][n] = cur_a
            cur_a_page = pno
            cur_a_last = n == len(s['qs'])
            mode = 'ans'
            continue
        q = QNUM.match(t)
        if q and mode != 'ans_text_only':
            n = int(q.group(1))
            s = sets[-1] if sets else None
            if n == 1 and (s is None or s['qs'] or s['ans']):
                if s is None or len(s['qs']) > 0 and (s['ans'] or 1 in s['qs']):
                    sets.append({'qs': {}, 'ans': {}, 'page': pno + 1, 'chapter': chapter_hint})
                    s = sets[-1]
            if s is not None and (n == len(s['qs']) + 1) and not s['ans']:
                cur_q = {'n': n, 'stem': q.group(2), 'opts': {}, 'page': pno + 1}
                s['qs'][n] = cur_q
                mode = 'q'
                continue
        if mode == 'q' and cur_q is not None:
            o = OPT.match(t)
            if o and o.group(1) == 'ABCD'[len(cur_q['opts'])] if len(cur_q['opts']) < 4 else False:
                cur_q['opts'][o.group(1)] = o.group(2)
                continue
            if cur_q['opts']:
                k = list(cur_q['opts'])[-1]
                if len(cur_q['opts']) < 4 or len(t) < 60:
                    cur_q['opts'][k] = join(cur_q['opts'][k], t)
                continue
            cur_q['stem'] = join(cur_q['stem'], t)
            continue
        if mode == 'ans' and cur_a is not None:
            if cur_a_last and pno != cur_a_page:
                if cur_a[1].rstrip().endswith('。'):
                    mode = None
                    continue
                cur_a[1] = join(cur_a[1], t)
                continue
            if re.match(r'^(\d+\.\d+|附件|第\s*[一二三四五六七八九十]+\s*章|學習指引參考書目)', t):
                mode = None
                continue
            t2 = re.sub(r'^解析\s*[:：]\s*', '', t)
            cur_a[1] = join(cur_a[1], t2) if cur_a[1] else t2
    out = []
    for si, s in enumerate(sets):
        if not s['qs']:
            continue
        for n, q in s['qs'].items():
            a = s['ans'].get(n)
            out.append({
                'id': f'G-{vol}-{si + 1:02d}-{n:02d}', 'volume': vol, 'set': si + 1, 'n': n,
                'page': q['page'], 'chapterHint': s['chapter'],
                'stem': q['stem'].strip(), 'options': q['opts'],
                'answer': a[0] if a else None,
                'explanation': re.sub(r'^解析\s*[:：]\s*', '', a[1]).strip() if a else '',
            })
    return out


def main():
    allq = []
    for vol in ['L11', 'L12', 'L21', 'L22', 'L23']:
        qs = parse(vol)
        bad = [q['id'] for q in qs if len(q['options']) != 4 or not q['answer']]
        sets = sorted({q['set'] for q in qs})
        print(vol, len(qs), 'questions in', len(sets), 'sets', '| incomplete:', bad[:12], len(bad))
        allq += qs
    (OUT / 'guide_parsed.json').write_text(json.dumps(allq, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
