#!/usr/bin/env python3
"""Baut die Icon-Schrift assets/icons.js aus icons.txt. Nur nötig, wenn sich icons.txt ändert.

Einmalig: pip install fonttools brotli resvg-py pillow  und  npm i --prefix /tmp/mdi @iconify-json/mdi
Aufruf:   python3 tools/icons/build.py [/tmp/mdi/node_modules/@iconify-json/mdi/icons.json]
"""
import base64, io, json, sys
from pathlib import Path
import resvg_py
from PIL import Image
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

HERE = Path(__file__).parent
MDI = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/mdi/node_modules/@iconify-json/mdi/icons.json'))
N = 26          # Raster: 24 Pixel Symbol + 1 Pixel dunkler Rand
PX = 42         # Schrifteinheiten je Pixel (1000 je Geviert)
BASE = -170     # Unterkante
# Farbe: hell, normal, dunkel (Farben der Seite)
COLORS = dict(g='f7d98a e8b84e b7842f', y='fff2a8 f7d98a e8b84e', r='ff9bb0 ff5a5f d12f48', o='f7d98a ff9a3d d9601f',
  b='d5def2 6fc8ff 2f7fe0', B='6fc8ff 2f7fe0 1c4a9a', t='ffffff 6fe8d5 2fb5a8', v='a5ec6a 4fbf4f 22803f', l='fff2a8 a5ec6a 4fbf4f',
  p='d5def2 b48cff 7a4fd0', k='ffffff ff9bb0 e85d9e', w='ffffff f3e9d2 a88d66', s='ffffff a3aecb 4f63a3', n='d9c39a a88d66 7a5a3c', d='a3aecb 6b6e85 34437a')
OUT = '0b1020'
# Eigene Symbole, 12 × 12
OWN = dict(
  _log='............/............/..########../.##########./###.#######./##.#.######./###.#######./.##########./..########../............/............/............',
  _sponge='............/.##########./###.####.###/#######.####/##.#########/######.##.##/###.########/#######.####/##.####.####/.##########./............/............',
  _shell='.....##...../...######.../..#.####.#../.##.#..#.##./.##.#..#.##./###.#..#.###/###.#..#.###/.##.#..#.##./..#.#..#.#../...######.../....####..../...######...',
  _bacon='..##....##../.###...###../.##.#..##.#./..##.#..##.#/...##.#..###/..##.#..##.#/.##.#..##.#./.#.#...#.#../.##.#..##.#./..##.#..##.#/...###...##./....#....#..',
  _kebab='..........##/.........##./.....###.#../....#####.../..##.###..../.####.#...../..####....../...###....../.##.#......./####......../.####......./..##........',
  _frog='............/..##....##../.#..#..#..#./.#.##..##.#./.##########./############/##.######.##/###......###/############/.##########./.##.####.##./###......###',
  _coin='....####..../..########../.##......##./.#..####..#./##.##..##.##/##.##.....##/##.##.....##/##.##..##.##/.#..####..#./.##......##./..########../....####....',
  _tomato='.....##...../...##.##..../....####..../.##..##..##./####.##.####/############/############/############/############/.##########./..########../............',
  _drum='.#........#./..#......#../...######.../.##......##./##........##/####....####/#.########.#/#.#.#..#.#.#/#..#....#..#/##.#.##.#.##/.##########./...######...',
  _potato='............/....#####.../..#########./.####.#####./.##########./####.####.##/############/##.########./#####.#####./.#########../..######..../............')

def bitmap(name):
    if name in OWN:
        rows = OWN[name].split('/')
        return {(x, y) for y in range(24) for x in range(24) if rows[y // 2][x // 2] == '#'}
    icon = MDI['icons'].get(name) or MDI['icons'][MDI['aliases'][name]['parent']]
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" color="#000">{icon["body"]}</svg>'
    im = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=svg)))).convert('RGBA')
    px = im.load()
    return {(x, y) for y in range(24) for x in range(24) if px[x, y][3] > 110}

def outline(cells, pen):
    """Umriss einer Pixelmenge als geschlossene Linienzüge (keine Fugen zwischen den Pixeln)."""
    edges = {}
    for x, y in cells:
        for a, b, nb in (((x, y), (x + 1, y), (x, y - 1)), ((x + 1, y), (x + 1, y + 1), (x + 1, y)),
                         ((x + 1, y + 1), (x, y + 1), (x, y + 1)), ((x, y + 1), (x, y), (x - 1, y))):
            if nb not in cells: edges.setdefault(a, []).append(b)
    while edges:
        start = next(iter(edges)); path = [start]; cur = start; d = None
        while True:
            outs = edges[cur]
            # an Ecken, wo sich zwei Pixel nur berühren, rechts abbiegen: getrennte Formen
            nxt = outs[0] if len(outs) == 1 or d is None else min(outs, key=lambda q: 0 if (q[0] - cur[0], q[1] - cur[1]) == (-d[1], d[0]) else 1)
            outs.remove(nxt)
            if not outs: del edges[cur]
            nd = (nxt[0] - cur[0], nxt[1] - cur[1])
            if nd == d: path[-1] = nxt
            else: path.append(nxt)
            d, cur = nd, nxt
            if cur == start: break
        pts = [(p[0] * PX, BASE + (N - p[1]) * PX) for p in path[:-1]]
        pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()

def glyph(cells):
    pen = TTGlyphPen(None); outline(cells, pen); return pen.glyph()

palette, order, glyphs, cmap, layers, table, made, width = [], ['.notdef'], {'.notdef': TTGlyphPen(None).glyph()}, {}, {}, [], {}, {}
def color(h):
    c = tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) + (1.0,)
    if c not in palette: palette.append(c)
    return palette.index(c)
def add(name, cells):
    order.append(name); glyphs[name] = glyph(cells); return name

mono, col = 0xE000, 0xE100
for line in (HERE / 'icons.txt').read_text(encoding='utf-8').splitlines():
    if not line or line[0] == '#': continue
    name, c, *emojis = line.split()
    flip = 'flip' in emojis; emojis = [e for e in emojis if e != 'flip']; key = (name, c, flip)
    if key not in made:
        px = bitmap(name)
        if flip: px = {(23 - x, y) for x, y in px}
        px = {(x + 1, y + 1) for x, y in px}; g = f'i{len(made)}'; made[key] = g
        if c == '-':  # einfarbige Zeichen nur so breit wie nötig, damit Reihen wie Herzen nicht breiter werden
            x0 = min(x for x, _ in px); px = {(x - x0 + 1, y) for x, y in px}; add(g, px); width[g] = max(x for x, _ in px) + 2
        else:
            ring = {(x + a, y + b) for x, y in px for a in (-1, 0, 1) for b in (-1, 0, 1)}
            hi = {(x, y) for x, y in px if (x, y - 1) not in px}; lo = {(x, y) for x, y in px if (x, y + 1) not in px and (x, y) not in hi}
            h, m, d = COLORS[c].split(); add(g, ring)
            layers[g] = [(add(g + 'o', ring), color(OUT)), (add(g + 'm', px), color(m))]
            if hi: layers[g].append((add(g + 'h', hi), color(h)))
            if lo: layers[g].append((add(g + 'l', lo), color(d)))
    for e in emojis:
        if c == '-': code = mono; mono += 1
        else: code = col; col += 1
        cmap[code] = made[key]; table.append(e.replace('\ufe0f', '') + chr(code))

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(order); fb.setupCharacterMap(cmap); fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics({g: (width.get(g, N) * PX, 0) for g in order}); fb.setupHorizontalHeader(ascent=900, descent=-200)
fb.setupNameTable({'familyName': 'Plyon Icons', 'styleName': 'Regular', 'licenseDescription': 'Symbole aus Material Design Icons, Apache License 2.0'})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=950, usWinDescent=200); fb.setupPost(keepGlyphNames=False)
fb.font['COLR'] = buildCOLR(layers, version=0, glyphMap=fb.font.getReverseGlyphMap()); fb.font['CPAL'] = buildCPAL([palette])
buf = io.BytesIO(); fb.font.flavor = 'woff2'; fb.font.save(buf)

js = (HERE / 'runtime.js').read_text(encoding='utf-8')
js = js.replace('__MAP__', json.dumps(' '.join(table), ensure_ascii=False)).replace('__FONT__', base64.b64encode(buf.getvalue()).decode())
out = HERE.parent.parent / 'assets/icons.js'; out.write_text(js, encoding='utf-8')
print(len(made), 'Symbole,', len(cmap), 'Zeichen,', out.stat().st_size // 1024, 'KB')
