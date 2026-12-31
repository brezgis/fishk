"""Crop each museum work to the flank of a fish, and dress the fish to match it.
Writes prints/*.jpg and src/prints.js (credits plus a colour scheme per work).
The scheme: fins take the work's strongest accent, the colour that stands out most
from the rest of it. Legs take the opposite of the fins on the painter's wheel.
The head is a pale tint of the work's main colour, so the face lines read on it.
Run: python3 -I tools/bake_paintings.py"""
import colorsys, json, os
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AR = 0.90 / 0.52                                  # the flank: from the tail to under the gill, unrolled
NG, AI, CM = 'National Gallery of Art', 'Art Institute of Chicago', 'Cleveland Museum of Art'
ng = lambda i: f'https://www.nga.gov/artworks/{i}'
# source, slug, title, artist, year, verb, museum, url, crop centre x, y, crop width (fractions of the picture)
WORKS = [
 ('NGA_166434', 'bruce', 'Peinture/Nature Morte', 'Patrick Henry Bruce', 'around 1924', 'painted', NG, ng(166434), .5, .5, 1),
 ('NGA_52397', 'delaunay-drama', 'Political Drama', 'Robert Delaunay', 'in 1914', 'painted', NG, ng(52397), .5, .38, .96),
 ('NGA_56101', 'gris-fantomas', 'Fantômas', 'Juan Gris', 'in 1915', 'painted', NG, ng(56101), .5, .46, .9),
 ('MET_753996', 'popova', 'Design for a Geometric Pattern', 'Liubov Popova', 'around 1923', 'drawn', 'The Metropolitan Museum of Art', 'https://www.metmuseum.org/art/collection/search/753996', .56, .5, .82),
 ('NGA_164935', 'klee-figures', 'Composition with Figures', 'Paul Klee', 'in 1915', 'painted', NG, ng(164935), .5, .4, .92),
 ('CMA_143278', 'mondrian-red-yellow-blue', 'Composition with Red, Yellow, and Blue', 'Piet Mondrian', 'in 1927', 'painted', CM, 'https://clevelandart.org/art/1967.215', .36, .2, .68),
 ('NGA_166491', 'gris-checkerboard', 'Glass and Checkerboard', 'Juan Gris', 'around 1917', 'painted', NG, ng(166491), .5, .5, .98),
 ('hartley-movement', 'hartley-movement', 'Movement', 'Marsden Hartley', 'in 1913', 'painted', AI, 'https://www.artic.edu/artworks/65916', .5, .5, .98),
 ('MOMA_delaunay', 'delaunay-sun-moon', 'Simultaneous Contrasts: Sun and Moon', 'Robert Delaunay', 'in 1913', 'painted', 'The Museum of Modern Art', 'https://commons.wikimedia.org/wiki/File:Robert_Delaunay_-_Simultaneous_Contrasts-Sun_and_Moon_-_1912.jpg', .53, .56, .76),
 ('NGA_130844', 'klee-tree', 'Tree and Architecture–Rhythms', 'Paul Klee', 'in 1920', 'painted', NG, ng(130844), .5, .5, .96),
 ('AIC_65920', 'hartley-provincetown', 'Provincetown', 'Marsden Hartley', 'in 1916', 'painted', AI, 'https://www.artic.edu/artworks/65920', .5, .58, 1),
 ('kandinsky-green-center', 'kandinsky-green-center', 'Painting with Green Center', 'Wassily Kandinsky', 'in 1913', 'painted', AI, 'https://www.artic.edu/artworks/8987', .5, .5, .96),
 ('NGA_163527', 'gris-ace', 'Ace of Clubs and Four of Diamonds', 'Juan Gris', 'in 1915', 'painted', NG, ng(163527), .5, .55, 1),
 ('CMA_144705', 'klee-carnival', 'Carnival in the Snow', 'Paul Klee', 'in 1923', 'painted', CM, 'https://clevelandart.org/art/1969.46', .5, .3, .86),
 ('NGA_93943', 'lissitzky', 'Wendingen', 'El Lissitzky', 'in 1921', 'designed', NG, ng(93943), .3, .5, .56),
 ('NGA_130842', 'jawlensky', 'Red Path, St. Prex', 'Alexej von Jawlensky', 'in 1915', 'painted', NG, ng(130842), .5, .55, 1),
 ('AIC_109819', 'mondrian-lozenge', 'Lozenge Composition with Yellow, Black, Blue, Red, and Gray', 'Piet Mondrian', 'in 1921', 'painted', AI, 'https://www.artic.edu/artworks/109819', .47, .47, .56),
 ('AIC_9021', 'marc-mill', 'The Bewitched Mill', 'Franz Marc', 'in 1913', 'painted', AI, 'https://www.artic.edu/artworks/9021', .5, .52, 1),
 ('NGA_71551', 'klee-nightingales', 'Persian Nightingales', 'Paul Klee', 'in 1917', 'painted', NG, ng(71551), .5, .5, .86),
 ('kandinsky-improvisation-30', 'kandinsky-improvisation-30', 'Improvisation No. 30 (Cannons)', 'Wassily Kandinsky', 'in 1913', 'painted', AI, 'https://www.artic.edu/artworks/8991', .5, .5, .96),
 ('NGA_121344', 'macke', 'People by the Blue Lake', 'August Macke', 'in 1913', 'painted', NG, ng(121344), .5, .42, 1),
]
hx = lambda c: '#%02x%02x%02x' % tuple(int(max(0, min(255, round(v)))) for v in c)
hls = lambda c: colorsys.rgb_to_hls(*[v / 255 for v in c])
def from_hls(h, l, s): return tuple(v * 255 for v in colorsys.hls_to_rgb(h % 1, l, s))
dist = lambda a, b: sum(w * (x - y) ** 2 for x, y, w in zip(a, b, (.3, .59, .25))) ** .5
# the painter's wheel, where red faces green, blue faces orange and yellow faces violet
RYB = [(0, 0), (30, 60), (60, 120), (120, 180), (240, 240), (280, 300), (360, 360)]
def warp(h, a, b):
    for p, q in zip(RYB, RYB[1:]):
        if p[a] <= h <= q[a]: return p[b] + (h - p[a]) / (q[a] - p[a]) * (q[b] - p[b])
def opposite(h): return warp((warp(h * 360 % 360, 0, 1) + 180) % 360, 1, 0) / 360
def vivid(c, l=(.40, .60), s=.72):
    h, L, S = hls(c); return from_hls(h, min(max(L, l[0]), l[1]), max(S, s))
SWAP = [172, 205, 52, 286]                        # what to wear instead, taken in turn
def off_grass(c, k=0):                                 # a pure green would vanish on the hill
    h, l, s = hls(c); d = h * 360
    return from_hls((SWAP[k % 4] if d > 105 else 52) / 360, l, s) if 68 < d < 160 else c
def scheme(im, k):
    q = im.resize((200, 116)).quantize(14, method=0, kmeans=4); pal = q.getpalette(); n = 200 * 116
    cols = [(k / n, tuple(pal[i * 3:i * 3 + 3])) for k, i in q.getcolors()]
    mean = tuple(sum(w * c[j] for w, c in cols) for j in range(3))
    chroma = lambda c: (max(c) - min(c)) / 255
    strong = sorted((x for x in cols if chroma(x[1]) > .22), key=lambda x: -(chroma(x[1]) * (dist(x[1], mean) + 25) * min(1, x[0] / .03) ** .5))
    fin = vivid(strong[0][1]) if strong else (226, 60, 40)
    h, l, s = hls(fin); leg = from_hls(opposite(h), .52, .78)
    near = lambda a, b: min(abs(a - b), 1 - abs(a - b))
    own = [c for _, c in strong if near(hls(c)[0], opposite(h)) < .09]      # better still if the work has that colour itself
    if own: leg = vivid(own[0])
    leg = off_grass(leg, k)
    rest = [vivid(c) for _, c in strong if dist(vivid(c), fin) > 45 and dist(vivid(c), leg) > 45] + [from_hls(h + 1 / 3, .55, .75), (246, 241, 228)]
    main = max((x for x in cols), key=lambda x: x[0] * (.4 + chroma(x[1])))[1]
    mh, ml, ms = hls(main); head = from_hls(mh, .79, min(.8, max(ms, .42)))
    tip = mix(fin, vivid(rest[0]), .75)
    return dict(fin=hx(fin), tip=hx(tip), leg=hx(leg), hose=hx(rest[0]), head=hx(head), shoe=hx(off_grass(rest[0])), accent=hx(fin))
def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))

out, tiles = [], []
for src, slug, title, by, year, verb, museum, url, cx, cy, w in WORKS:
    im = Image.open(f'{ROOT}/art-sources/{src}.jpg').convert('RGB'); W, H = im.size
    cw = W * w; ch = cw / AR
    if ch > H * .98: ch = H * .98; cw = ch * AR
    x0 = min(max(cx * W - cw / 2, 0), W - cw); y0 = min(max(cy * H - ch / 2, H * .01), H * .99 - ch)
    im = im.crop([int(v) for v in (x0, y0, x0 + cw, y0 + ch)]).resize((900, 520), Image.LANCZOS)
    im.save(f'{ROOT}/prints/{slug}.jpg', quality=88)
    col = scheme(im, len(out))
    out.append(dict(file=f'prints/{slug}.jpg', title=title, by=by, year=year, verb=verb, museum=museum, url=url, col=col)); tiles.append((im, col))
with open(f'{ROOT}/src/prints.js', 'w') as f:
    f.write('// Made by tools/bake_paintings.py: the works the fish wear, who made them, and the colours each one calls for.\nexport const PRINTS = ' + json.dumps(out, indent=1, ensure_ascii=False) + ';\n'
            '// Fish n wears work n, dealt out in order\nexport const printFor = n => ((n % PRINTS.length) + PRINTS.length) % PRINTS.length;\n')
if os.environ.get('SHEET'):
    o = Image.new('RGB', (1500, 210 * ((len(tiles) + 4) // 5)), '#222'); d = ImageDraw.Draw(o)
    for k, (im, col) in enumerate(tiles):
        x, y = k % 5 * 300, k // 5 * 210; o.paste(im.resize((290, 168)), (x, y))
        for i, c in enumerate([col['head'], col['fin'], col['tip'], col['leg'], col['hose'], '#222222']): d.rectangle((x + i * 26, y + 170, x + i * 26 + 24, y + 200), fill=c)
    o.save(os.environ['SHEET'])
