"""Swap the SVG material filter in site/assets/*.svg to a wool-felt look.

Felt = fuzzy displaced edges + crossing fibre texture (light and dark) + soft matte shading,
no glossy highlight. Background rectangles get a fibre-only filter so the image edges stay straight.

Usage: python -I -X utf8 tools/felt_svg.py
"""
import re
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / 'site' / 'assets'

FELT = '''<filter id="felt" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" seed="{seed}" result="edgeNoise"/>
      <feDisplacementMap in="SourceGraphic" in2="edgeNoise" scale="{edge}" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feGaussianBlur in="shape" stdDeviation=".7" result="soft"/>
      <feOffset in="SourceAlpha" dx="-4" dy="-6" result="off"/>
      <feComposite in="SourceAlpha" in2="off" operator="out" result="rim"/>
      <feDisplacementMap in="rim" in2="edgeNoise" scale="{edge}" xChannelSelector="R" yChannelSelector="G" result="rimFuzz"/>
      <feGaussianBlur in="rimFuzz" stdDeviation="5" result="rimBlur"/>
      <feFlood flood-color="{shade}" flood-opacity=".26"/>
      <feComposite in2="rimBlur" operator="in" result="shadeRaw"/>
      <feComposite in="shadeRaw" in2="soft" operator="in" result="shadeIn"/>
      <feTurbulence type="fractalNoise" baseFrequency=".55 2.2" numOctaves="2" seed="{seed2}" result="f1"/>
      <feTurbulence type="fractalNoise" baseFrequency="2.2 .55" numOctaves="2" seed="{seed3}" result="f2"/>
      <feBlend in="f1" in2="f2" mode="screen" result="fibres"/>
      <feColorMatrix in="fibres" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 .97  1.6 0 0 0 -1.05" result="lightFibre"/>
      <feColorMatrix in="fibres" type="matrix" values="0 0 0 0 .25  0 0 0 0 .15  0 0 0 0 .08  -1.5 0 0 0 .62" result="darkFibre"/>
      <feComposite in="lightFibre" in2="soft" operator="in" result="lightIn"/>
      <feComposite in="darkFibre" in2="soft" operator="in" result="darkIn"/>
      <feMerge><feMergeNode in="soft"/><feMergeNode in="shadeIn"/><feMergeNode in="darkIn"/><feMergeNode in="lightIn"/></feMerge>
    </filter>
    <filter id="cloth" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".5 1.8" numOctaves="2" seed="21" result="f1"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.8 .5" numOctaves="2" seed="22" result="f2"/>
      <feBlend in="f1" in2="f2" mode="screen" result="fibres"/>
      <feColorMatrix in="fibres" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -.98" result="light"/>
      <feColorMatrix in="fibres" type="matrix" values="0 0 0 0 .2  0 0 0 0 .12  0 0 0 0 .08  -1.3 0 0 0 .5" result="dark"/>
      <feComposite in="light" in2="SourceGraphic" operator="in" result="lightIn"/>
      <feComposite in="dark" in2="SourceGraphic" operator="in" result="darkIn"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="darkIn"/><feMergeNode in="lightIn"/></feMerge>
    </filter>'''

SETTINGS = {
    'puss.svg': dict(edge=7, shade='#4a240c'),
    'puss-head.svg': dict(edge=7, shade='#4a240c'),
    'village.svg': dict(edge=9, shade='#1d3b22'),
    'castle.svg': dict(edge=9, shade='#231a44'),
}

for name, cfg in SETTINGS.items():
    path = ASSETS / name
    s = path.read_text(encoding='utf-8')
    block = FELT.format(seed=3, seed2=5, seed3=9, **cfg)
    s, n = re.subn(r'<filter id="(?:clay|felt)".*?</filter>(\s*<filter id="cloth".*?</filter>)?', lambda m: block, s, count=1, flags=re.S)
    assert n == 1, name
    s = s.replace('url(#clay)', 'url(#felt)')
    # fibre texture on the full-size sky so the scene reads as a felt picture
    s = re.sub(r'<rect width="1120" height="720" fill="url\(#sky\)"(?: filter="url\(#cloth\)")?/>',
               '<rect width="1120" height="720" fill="url(#sky)" filter="url(#cloth)"/>', s)
    s = s.replace('輕黏土風格', '羊毛氈風格')
    s = s.replace('<!-- Clay look: soft highlight on the upper-left, darker rim below, fine matte grain -->',
                  '<!-- Wool felt: fuzzy edges, crossing fibres, matte shading -->')
    path.write_text(s, encoding='utf-8')
    print(name, 'ok')
