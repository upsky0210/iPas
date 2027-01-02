"""Merge official exam questions, practice (SIM) questions study-guide and 116 practice questions
into one bank: build/bank.json. Also converts figure PNGs to WebP.

Usage: python -I -X utf8 tools/build_bank.py
"""
import html
import json
import re
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
B = ROOT / 'build'
REPO = ROOT / 'repo' / 'docs' / 'data'
FIG = ROOT / 'site' / 'assets' / 'q'
IMAGE_ALT = json.loads((ROOT / 'tools' / 'image_alt.json').read_text(encoding='utf-8'))
INLINE_FORMULAS = {f'115-2_L23_{i:02}.png' for i in range(1, 5)}

ALLOWED = {'p', 'code', 'pre', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'sub', 'sup', 'figure', 'img'}


class Sanitizer(HTMLParser):
    """Keep a small tag whitelist and drop every attribute except img src/alt and pre data-lang."""

    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.out = []

    def handle_starttag(self, tag, attrs):
        if tag not in ALLOWED:
            return
        keep = ''
        a = dict(attrs)
        if tag == 'img':
            keep = f' src="{html.escape(a.get("src", ""))}" alt="{html.escape(a.get("alt", "題目附圖"))}"'
        if tag == 'pre' and a.get('data-lang'):
            keep = f' data-lang="{html.escape(a["data-lang"])}"'
        self.out.append(f'<{tag}{keep}>')

    def handle_endtag(self, tag):
        if tag in ALLOWED and tag not in ('br', 'img'):
            self.out.append(f'</{tag}>')

    def handle_data(self, data):
        self.out.append(data)

    def handle_entityref(self, name):
        self.out.append(f'&{name};')

    def handle_charref(self, name):
        self.out.append(f'&#{name};')


SIM_FIX = {
    # ipasAI's Markdown turned numbers such as "99.6%" at a line start into list items.
    'SIM-L22302-004': '99.', 'SIM-L21102-001': '0.', 'SIM-L23202-003': '0.',
}
LATEX = {r'\ge': '≥', r'\le': '≤', r'\times': '×', r'\approx': '≈', r'\neq': '≠', r'\cdot': '·'}


def fix_sim(qid, s):
    if qid in SIM_FIX:
        s = re.sub(r'</p>\s*<ol>\s*<li>(.*?)</li>\s*</ol>', lambda m: SIM_FIX[qid] + m.group(1) + '</p>', s, flags=re.S)
    s = re.sub(r'<span class="badge[^"]*">[^<]*</span>', '', s)
    s = re.sub(r'\$(\\[a-z]+)\$', lambda m: LATEX.get(m.group(1), m.group(0)), s)
    s = s.replace('幾何幾何意義', '幾何意義')
    parts = re.split(r'(<pre.*?</pre>)', s, flags=re.S)
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(r'(?<=[一-鿿]) (?=[一-鿿])', '', parts[i])
    return ''.join(parts)


def sanitize(s):
    p = Sanitizer()
    p.feed(s)
    p.close()
    out = ''.join(p.out)
    out = re.sub(r'<code>\n', '<code>', out)
    return out.strip()


def esc(s):
    return html.escape(s, quote=False)


def webp(name):
    src = FIG / name
    dst = src.with_suffix('.webp')
    if src.exists():
        Image.open(src).save(dst, 'WEBP', quality=82, method=6)
        src.unlink()
    return 'assets/q/' + dst.name


def blocks_html(blocks):
    out = []
    for b in blocks or []:
        if isinstance(b, dict) and 'code' in b:
            out.append(f'<pre><code>{esc(b["code"])}</code></pre>')
        elif isinstance(b, dict) and 'table' in b:
            headings, *rows = b['table']
            header = ''.join(f'<th scope="col">{esc(cell)}</th>' for cell in headings)
            body = ''.join('<tr>' + ''.join(f'<td>{esc(cell)}</td>' for cell in row) + '</tr>' for row in rows)
            out.append(f'<table class="question-table"><thead><tr>{header}</tr></thead><tbody>{body}</tbody></table>')
        elif isinstance(b, dict):
            alt = html.escape(IMAGE_ALT.get(b['img'], '題目附圖'))
            out.append(f'<figure><img src="{webp(b["img"])}" alt="{alt}" width="{round(b["w"] * 1.35)}"></figure>')
        elif b:
            out.append(f'<p>{esc(b)}</p>')
    return ''.join(out)


def option_html(o):
    parts = [esc(o['text'])] if o['text'] else []
    for im in o['imgs']:
        name = im['img']
        alt = IMAGE_ALT.get(name, '選項附圖')
        src = webp(name)
        if name in INLINE_FORMULAS:
            assert parts and '除以，' in parts[0], name
            formula = f'<img class="inline-formula" src="{src}" alt="{alt}" width="{im["w"]}">'
            parts[0] = parts[0].replace('除以，', f'除以 {formula}，', 1)
        else:
            parts.append(f'<img src="{src}" alt="{html.escape(alt)}" width="{round(im["w"] * 1.35)}">')
    return ''.join(parts)


def main():
    bank = []
    overrides = json.loads((ROOT / 'tools' / 'overrides.json').read_text(encoding='utf-8'))
    manifest = json.loads((REPO / 'manifest.json').read_text(encoding='utf-8'))
    chapters = {}
    for v in manifest['volumes']:
        for c in v['chapters']:
            if c['kind'] == 'chapter':
                chapters[(v['id'], c['id'])] = c['title']

    # --- official exam questions
    off = json.loads((B / 'official_parsed.json').read_text(encoding='utf-8'))
    idx = {o['id']: o for o in json.loads((REPO / 'official_index.json').read_text(encoding='utf-8'))}
    for q in off:
        key = f"OFFICIAL-{q['exam']}-{q['volume']}-Q{q['q']:02d}"
        meta = idx[key]
        assert meta['answer'] == q['pdfAnswer'], key
        o = overrides.get(q['id'], {})
        stem = [out for i, b in enumerate(q['stem']) for out in o.get('stemLayout', {}).get(str(i), [b])]
        bank.append({
            'id': q['id'], 'src': 'official', 'vol': q['volume'], 'ch': meta['chapter'],
            'section': meta['section'], 'topic': meta['summary'],
            'ref': f"{q['exam']} 公告試題 第 {q['q']} 題", 'exam': q['exam'], 'n': q['q'],
            'group': blocks_html(q['group']) if q['group'] else '',
            'stem': blocks_html(stem),
            'options': {k: option_html(v) for k, v in q['options'].items()},
            'answer': q['pdfAnswer'], 'explain': '', 'type': '公告試題',
        })

    # --- practice questions written by the ipasAI project (CC BY-NC-SA 4.0)
    sims = json.loads((REPO / 'quiz_bank.json').read_text(encoding='utf-8'))
    for q in sims:
        o = overrides.get(q['id'], {})
        stem = f'<p>{esc(o["stem"])}</p>' if 'stem' in o else q['stemHtml']
        opts = {k: esc(v) for k, v in o['options'].items()} if 'options' in o else q['optionsHtml']
        explain = f'<p>{esc(o["explanation"])}</p>' if 'explanation' in o else q['explanationHtml']
        bank.append({
            'id': q['id'], 'src': 'sim', 'vol': q['volume'], 'ch': q['chapter'], 'section': '',
            'topic': '', 'ref': f"ipasAI 模擬題 {q['id']}", 'group': '',
            'stem': sanitize(fix_sim(q['id'], stem)),
            'options': {k: sanitize(fix_sim(q['id'], v)) for k, v in opts.items()},
            'answer': o.get('answer', q['answer']), 'explain': sanitize(fix_sim(q['id'], explain)), 'type': q['type'],
        })

    # --- study-guide practice questions
    guide = [g for g in json.loads((B / 'guide_parsed.json').read_text(encoding='utf-8'))
             if len(g['options']) == 4 and g['answer']]
    gidx = json.loads((B / 'guide_index.json').read_text(encoding='utf-8'))
    secs = defaultdict(list)
    for r in gidx:
        if r['sec'] not in secs[r['vol']]:
            secs[r['vol']].append(r['sec'])
    for v in secs:
        secs[v].sort(key=lambda s: [int(p) for p in s.split('.')])
    sets = defaultdict(list)
    for g in guide:
        if g['set'] not in sets[g['volume']]:
            sets[g['volume']].append(g['set'])
    look = {(r['vol'], r['sec'], r['n']): r for r in gidx}
    for g in guide:
        sec = secs[g['volume']][sets[g['volume']].index(g['set'])]
        r = look.get((g['volume'], sec, g['n']))
        gid = f"G-{g['volume']}-{sec}-{g['n']:02d}"
        o = overrides.get(gid, {})
        if o.get('skip'):
            continue
        if r is None and 'ch' not in o:
            raise SystemExit(f'unmapped guide question {gid}')
        stem = o.get('stem', g['stem'])
        opts = o.get('options', g['options'])
        ans = o.get('answer', g['answer'])
        if r is not None and r['ans'] != ans and 'answer' not in o:
            raise SystemExit(f'guide answer mismatch {gid}')
        bank.append({
            'id': gid, 'src': 'guide', 'vol': g['volume'], 'ch': o.get('ch', r and r['chap']),
            'section': r['section'] if r else '', 'topic': '',
            'ref': f"學習指引 {sec} 第 {g['n']} 題" + ('（依勘誤表更正）' if 'answer' in o else ''), 'group': '',
            'stem': f'<p>{esc(stem)}</p>',
            'options': {k: esc(v) for k, v in opts.items()},
            'answer': ans, 'explain': f"<p>{esc(o.get('explanation', g['explanation']))}</p>"
            + (f'<p class="note">編註：{esc(o["note"])}</p>' if o.get('note') else ''), 'type': '學習指引練習題',
        })

    # Supplementary practice, kept separate from exam papers.
    extra = json.loads((ROOT / 'tools' / 'questions-116.json').read_text(encoding='utf-8'))
    for q in extra:
        vol, ch = q['vol'], q['ch']
        assert q['id'].startswith(f'N116-{vol}-{ch[1:]}-')
        assert chapters.setdefault((vol, ch), q['chTitle']) == q['chTitle']
        assert set(q['options']) == set('ABCD') and q['answer'] in q['options']
        bank.append({
            **q, 'src': 'new116', 'ref': f"{q['type']} {q['id']}", 'group': '',
            'stem': f"<p>{esc(q['stem'])}</p>",
            'options': {k: f'<p>{esc(v)}</p>' for k, v in q['options'].items()},
            'explain': f"<p>{esc(q['explain'])}</p>",
        })

    for line in (ROOT / 'tools' / 'extension.jsonl').read_text(encoding='utf-8').splitlines():
        q = json.loads(line)
        code = q.get('code')
        stem = f"<p>{esc(q['stem'])}</p>"
        if code:
            stem += f'<pre data-lang="{q["lang"]}"><code>{esc(code)}</code></pre>'
        bank.append({
            'id': q['id'], 'vol': q['vol'], 'ch': q['ch'], 'src': 'extension',
            'type': q.get('lang', '情境與觀念'), 'section': '', 'topic': q['topic'],
            'ref': '116 評鑑範圍延伸自編題 ' + q['id'],
            'group': f"<p>{esc(q['group'])}</p>" if q.get('group') else '',
            'stem': stem, 'answer': q['answer'],
            'options': {k: esc(v) for k, v in zip('ABCD', q['options'], strict=True)},
            'explain': f"<p>{esc(q['explain'])}</p>",
        })

    # --- explanations written for official questions
    ex_path = B / 'explanations.json'
    if ex_path.exists():
        ex = json.loads(ex_path.read_text(encoding='utf-8'))
        for q in bank:
            if q['src'] == 'official' and q['id'] in ex:
                q['explain'] = ex[q['id']]

    for q in bank:
        q['chTitle'] = chapters[(q['vol'], q['ch'])]
    ids = Counter(q['id'] for q in bank)
    assert all(v == 1 for v in ids.values()), [k for k, v in ids.items() if v > 1]
    (B / 'bank.json').write_text(json.dumps(bank, ensure_ascii=False, indent=1), encoding='utf-8')
    c = Counter((q['vol'], q['src']) for q in bank)
    print(len(bank), sorted(c.items()))


if __name__ == '__main__':
    main()
