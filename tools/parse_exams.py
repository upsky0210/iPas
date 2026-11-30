"""Parse official iPAS AI exam PDFs into structured questions.

Usage: python -I -X utf8 tools/parse_exams.py
Reads  source/exams/*.pdf
Writes build/official_parsed.json and site/assets/q/*.png (figure crops)
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
EXAMS = ROOT / 'source' / 'exams'
OUT = ROOT / 'build'
FIG = ROOT / 'site' / 'assets' / 'q'
OUT.mkdir(exist_ok=True)
FIG.mkdir(parents=True, exist_ok=True)

FULL = str.maketrans('ＡＢＣＤ（）．０１２３４５６７８９', 'ABCD().0123456789')
HEADER_RE = re.compile(r'公告試題|考試日期|^第[一二三]科：|^\s*第\s*\d+\s*頁，共|^答案$|^題目$|^答案\s*題目$|^[一二]、(選擇題|程式題)$')
NUM_RE = re.compile(r'^(\d{1,2})\s*[.．]\s*(.*)$')
NUM_NODOT_RE = re.compile(r'^(\d{1,2})(?:\s+(.*))?$')
OPT_RE = re.compile(r'^\(([A-D])\)\s*(.*)$')


def clean(t):
    return t.replace('　', ' ').replace('\xa0', ' ').strip()


def join(a, b):
    if not a:
        return b
    if not b:
        return a
    if re.search(r'[A-Za-z0-9,;:)\]%]$', a) and re.match(r'^[A-Za-z0-9(\[]', b):
        return a + ' ' + b
    return a + b


def page_items(doc, pno, watermark_xrefs):
    page = doc[pno]
    h = page.rect.height
    items = []
    for b in page.get_text('dict')['blocks']:
        if b['type'] == 1:
            continue
        for l in b['lines']:
            t = clean(''.join(s['text'] for s in l['spans']))
            if not t:
                continue
            x0, y0, x1, y1 = l['bbox']
            if y1 < 90 or y0 > h - 40:
                if HEADER_RE.search(t) or y1 < 90:
                    continue
            if HEADER_RE.search(t) and x0 > 30:
                # header lines can also appear after the top band on page breaks
                if '公告試題' in t or '考試日期' in t or re.match(r'^第[一二三]科：', t) or '頁，共' in t or t in ('答案', '題目'):
                    continue
            if re.match(r'^[一二]、(選擇題|程式題)', t):
                t = re.sub(r'^[一二]、(選擇題|程式題)\s*', '', t)
                if not t or '公告試題' in t:
                    continue
            items.append({'kind': 'text', 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 't': t})
    text_boxes = [(it['x0'] + it['x1']) / 2 for it in items], [(it['y0'] + it['y1']) / 2 for it in items]
    for info in page.get_image_info(xrefs=True):
        if info['xref'] in watermark_xrefs:
            continue
        x0, y0, x1, y1 = info['bbox']
        covered = sum(1 for cx, cy in zip(*text_boxes) if x0 <= cx <= x1 and y0 <= cy <= y1)
        if covered >= 2:
            continue
        if (x1 - x0) < 15 or (y1 - y0) < 10:
            continue
        items.append({'kind': 'img', 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 'page': pno})
    items = [it for it in items if not (it['kind'] == 'text' and (it['x0'] < 100 or re.sub(r'\s', '', it['t']) == '題目') and re.sub(r'\s', '', it['t']) in ('答', '案', '答案', '題目'))]
    # Cluster into visual rows by vertical centre so a question number that sits a few
    # points lower than the first stem line still comes before it.
    texts = sorted((it for it in items if it['kind'] == 'text'), key=lambda it: (it['y0'] + it['y1']) / 2)
    rows = []
    for it in texts:
        c = (it['y0'] + it['y1']) / 2
        if rows and c - rows[-1]['c'] <= 7 and (it['y1'] - it['y0']) < 30:
            rows[-1]['items'].append(it)
        else:
            rows.append({'c': c, 'items': [it]})
    ordered = []
    for r in rows:
        for it in sorted(r['items'], key=lambda it: it['x0']):
            it['row'] = r['c']
            ordered.append(it)
    imgs = [it for it in items if it['kind'] == 'img']
    def inside(a, b):
        ix = max(0, min(a['x1'], b['x1']) - max(a['x0'], b['x0']))
        iy = max(0, min(a['y1'], b['y1']) - max(a['y0'], b['y0']))
        area = (a['x1'] - a['x0']) * (a['y1'] - a['y0'])
        return area > 0 and ix * iy / area > 0.8
    imgs = [im for im in imgs if not any(o is not im and inside(im, o) and
            (o['x1'] - o['x0']) * (o['y1'] - o['y0']) >= (im['x1'] - im['x0']) * (im['y1'] - im['y0']) and
            (o is not im) and (imgs.index(o) < imgs.index(im) or (o['x1'] - o['x0']) * (o['y1'] - o['y0']) > (im['x1'] - im['x0']) * (im['y1'] - im['y0'])) for o in imgs)]
    for im in imgs:
        im['row'] = (im['y0'] + im['y1']) / 2
        side = [t for t in ordered if im['y1'] > t['y0'] + 2 and im['y0'] < t['y1'] - 2 and t['x1'] <= im['x0'] + 5]
        if side:
            im['row'] = max(t['row'] for t in side) + 0.01
    ordered = sorted(ordered + imgs, key=lambda it: (it['row'], it['kind'] == 'img', it['x0']))
    return ordered


GROUP_RE = re.compile(r'(回答|作答).{0,5}?\d+\s*[~～至\-－]\s*\d+\s*題|題組')
RANGE_RE = re.compile(r'(\d+)\s*[~～至\-－]\s*(\d+)\s*題')


def split_group(parts, next_question):
    """If option D's lines swallowed a question-set preamble, cut it off and return it."""
    texts = [i for i, p in enumerate(parts) if 't' in p]
    for i in texts[1:]:
        t = parts[i]['t']
        if t.startswith('請') and (m := RANGE_RE.search(t)) and int(m.group(1)) == next_question:
            moved = parts[i:]
            del parts[i:]
            return moved
    def joined(k):
        nxt = next((parts[m]['t'] for m in texts if m > k), '')
        return parts[k]['t'] + nxt
    hit = next((i for i in texts if GROUP_RE.search(joined(i))), None)
    if hit is None or hit == 0:
        return None
    for j in range(1, hit + 1):
        if 't' not in parts[j]:
            continue
        prev = next((p for p in reversed(parts[:j]) if 't' in p), None)
        if prev is not None and prev['x1'] < 480:
            moved = parts[j:]
            del parts[j:]
            return moved
    moved = parts[hit:]
    del parts[hit:]
    return moved


def parse(path):
    doc = pymupdf.open(path)
    xref_pages = Counter()
    for p in doc:
        for x in {i[0] for i in p.get_images()}:
            xref_pages[x] += 1
    watermark = {x for x, n in xref_pages.items() if n >= max(3, len(doc) // 2)}
    exam, vol = path.stem.split('_')
    questions = []
    cur = None
    pending_group = []  # preamble lines for an upcoming question set
    answers_col = []
    figs = 0
    expected = 1
    state = 'pre'
    last_num_x = None
    for pno in range(len(doc)):
        for it in page_items(doc, pno, watermark):
            if it['kind'] == 'img':
                target = cur if cur is not None and state != 'after' else None
                figs += 1
                name = f'{exam}_{vol}_{figs:02d}.png'
                clip = pymupdf.Rect(it['x0'] - 2, it['y0'] - 2, it['x1'] + 2, it['y1'] + 2)
                pix = doc[pno].get_pixmap(clip=clip, dpi=170)
                pix.save(FIG / name)
                token = {'img': name, 'w': round(it['x1'] - it['x0']), 'h': round(it['y1'] - it['y0'])}
                if target is None:
                    pending_group.append(token)
                elif target['opts']:
                    target['opts'][-1][1].append(token)
                else:
                    target['stem'].append(token)
                continue
            t = it['t'].translate(FULL) if it['x0'] < 160 else it['t']
            if it['x0'] < 110 and (it['x1'] - it['x0']) < 20 and re.fullmatch(r'[A-D]', t.translate(FULL)):
                answers_col.append((pno, it['y0'], t.translate(FULL)))
                continue
            lead = re.match(r'^([A-D])\s+(\d{1,2})(?=\s|[.．]|$)', t.translate(FULL)) if it['x0'] < 110 else None
            if lead and int(lead.group(2)) == expected:
                answers_col.append((pno, it['y0'], lead.group(1)))
                t = t.translate(FULL)[lead.end(1):].strip()
                it = dict(it, x0=(last_num_x or it['x0']))
            m = NUM_RE.match(t.translate(FULL)) if it['x0'] < 160 else None
            if not m and last_num_x is not None and it['x0'] <= last_num_x + 5:
                m = NUM_NODOT_RE.match(t.translate(FULL))
            if m and int(m.group(1)) == expected:
                if cur is not None and not pending_group and len(cur['opts']) == 4:
                    moved = split_group(cur['opts'][3][1], expected)
                    if moved:
                        pending_group = moved
                last_num_x = it['x0']
                cur = {'exam': exam, 'volume': vol, 'q': expected, 'stem': [], 'opts': [], 'group': None,
                       'page': pno + 1}
                if pending_group:
                    cur['group'] = pending_group
                    pending_group = []
                questions.append(cur)
                expected += 1
                state = 'stem'
                t = m.group(2) or ''
                if not t:
                    continue
            if cur is None:
                pending_group.append({'t': t, 'x0': it['x0'], 'x1': it['x1']})
                continue
            om = OPT_RE.match(t.translate(str.maketrans('（）', '()')))
            if om and state in ('stem', 'opt') and om.group(1) == 'ABCD'[len(cur['opts'])]:
                cur['opts'].append([om.group(1), [{'t': om.group(2), 'x0': it['x0'], 'x1': it['x1']}]])
                state = 'opt'
                continue
            if state == 'opt' and len(cur['opts']) == 4 and it['x0'] < cur['opts'][0][1][0]['x0'] - 15:
                state = 'after'
            if state == 'after':
                pending_group.append({'t': t, 'x0': it['x0'], 'x1': it['x1']})
                continue
            line = {'t': t, 'x0': it['x0'], 'x1': it['x1']}
            if state == 'opt':
                cur['opts'][-1][1].append(line)
            else:
                cur['stem'].append(line)
    return questions, answers_col, pending_group


BLOCK_RE = re.compile(r'^(●|•|◆|■|▪|-\s|\d+[)）、]|\d+\.(?!\d)|[（(]\d+[)）]|[甲乙丙丁戊己庚][、：:]|[①-⑩]|步驟|輸出結果|範例|敘述\s*\d|陳述\s*\d|原因[A-D甲乙丙丁]|[A-Z][a-z_]*\s*[：:])')


def flatten(parts):
    """Join pdf lines into paragraphs. Returns list of blocks: str paragraphs or image dicts."""
    out = []
    buf = ''
    prev_short = False
    for p in parts:
        if 'img' in p:
            if buf:
                out.append(buf)
                buf = ''
            out.append({'img': p['img'], 'w': p['w'], 'h': p['h']})
            prev_short = True
            continue
        t = p['t']
        starts_block = bool(BLOCK_RE.match(t))
        if buf and ((prev_short and BLOCK_RE.match(buf)) or starts_block or re.search(r'[。：:？?！!]$', buf)):
            out.append(buf)
            buf = t
        else:
            buf = join(buf, t)
        prev_short = p['x1'] < 480
    if buf:
        out.append(buf)
    return out


def tidy(s):
    s = re.sub(r'\s*《以下空白》\s*', '', s)
    s = re.sub(r'\s*[；;]\s*$', '', s)
    s = re.sub(r'(?<=[一-鿿，。、「」（）：；？！])\s+(?=[一-鿿，。、「」（）：；？！])', '', s)
    s = re.sub(r'(?<=[一-鿿])\s+(?=[，。、；：？！）])', '', s)
    s = re.sub(r'(?<=[（「])\s+', '', s)
    return s.strip()


def main():
    allq = []
    report = []
    for path in sorted(EXAMS.glob('*.pdf')):
        qs, ans, tail = parse(path)
        problems = []
        if len(qs) != 50:
            problems.append(f'{len(qs)} questions')
        for q in qs:
            stem = [b if isinstance(b, dict) else tidy(b) for b in flatten(q['stem'])]
            opts = {}
            for letter, parts in q['opts']:
                blocks = flatten(parts)
                texts = [b for b in blocks if isinstance(b, str)]
                imgs = [b for b in blocks if isinstance(b, dict)]
                opts[letter] = {'text': tidy(' '.join(texts)) if texts else '', 'imgs': imgs}
            group = None
            if q['group']:
                group = [b if isinstance(b, dict) else tidy(b) for b in flatten(q['group'])]
            if 0 < len(opts) < 4:
                last = sorted(opts)[-1]
                pieces = re.split(r'[；;]?\s*\(([B-D])\)', opts[last]['text'])
                if len(pieces) > 1:
                    opts[last]['text'] = tidy(pieces[0])
                    for k in range(1, len(pieces), 2):
                        opts[pieces[k]] = {'text': tidy(pieces[k + 1]), 'imgs': []}
            if len(opts) != 4 or list(opts) != ['A', 'B', 'C', 'D'][:len(opts)]:
                problems.append(f"Q{q['q']} has {len(opts)} options")
            allq.append({
                'id': f"{q['exam']}-{q['volume']}-Q{q['q']:02d}",
                'exam': q['exam'], 'volume': q['volume'], 'q': q['q'], 'page': q['page'],
                'group': group, 'stem': stem, 'options': opts,
                'pdfAnswer': None,
            })
        letters = [a[2] for a in ans]
        exam_qs = allq[-len(qs):]
        if len(letters) == len(qs):
            for q, a in zip(exam_qs, letters):
                q['pdfAnswer'] = a
        else:
            problems.append(f'{len(letters)} answer letters in column')
        if tail:
            problems.append(f'{len(tail)} trailing lines')
        report.append(f'{path.stem}: {len(qs)} q, {len(letters)} answers' + (' | ' + '; '.join(problems) if problems else ''))
    by_key = {(q['exam'], q['volume'], q['q']): q for q in allq}
    for q in [q for q in allq if q['group']]:
        if 'groupOf' in q:
            continue
        text = ' '.join(b for b in q['group'] if isinstance(b, str))
        m = RANGE_RE.search(text)
        if not m:
            continue
        lo, hi = int(m.group(1)), int(m.group(2))
        if lo != q['q']:
            report.append(f"{q['id']}: group range {lo}-{hi} does not start here")
        for n in range(lo, hi + 1):
            other = by_key.get((q['exam'], q['volume'], n))
            if other is not None and other is not q:
                if other['group']:
                    report.append(f"{other['id']}: already has a group")
                other['group'] = q['group']
                other['groupOf'] = q['id']
    (OUT / 'official_parsed.json').write_text(json.dumps(allq, ensure_ascii=False, indent=1), encoding='utf-8')
    print('\n'.join(report))
    print('total', len(allq))


if __name__ == '__main__':
    main()
