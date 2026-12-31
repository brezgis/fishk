// Painting the fish, in acrylic and marker over a printed outline on
// aluminium. Plain canvas 2D, no three.js, so it can run in a worker:
// makeCanvas(w, h) gives a canvas (an OffscreenCanvas there).
import { PRINTS, printFor } from './prints.js';
import { topAt, botAt, UP, DOWN, HALF, TW, TH, K, FINS, FA, onSkin } from './fish-shape.js';

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// the workshop's acrylics, straight from the bottle
const PAINTS = ['#e8322a', '#f2552c', '#f58a1f', '#f7c81d', '#eef04a', '#9fd84a', '#3fae49', '#0f8f6b',
  '#1fb5c2', '#2a8fe0', '#2f4fd0', '#6c3fc4', '#d93a97', '#f47fb3', '#f7b48a', '#f6f1e4', '#1d2457', '#7a2e8e'];
const INK = '#17131c';
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); };
const pick = (R, n, from = PAINTS) => { const out = []; while (out.length < n) { const c = from[(R() * from.length) | 0]; if (!out.includes(c)) out.push(c); } return out; };
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// lay the picture over the flank, from the tail to under the gill plate, with a
// thin wash of brush strokes in its own colours on top, for the hand and the relief
const BOX = [-0.05, 0.26, 0.90, 0.52];
function paintPrint(P, art, makeCanvas) {
  const [L, T, w, h] = BOX, sw = 180, sh = 104, sc = makeCanvas(sw, sh), sx = sc.getContext('2d', { willReadFrequently: true });
  P.g.save(); P.g.translate(L, T); P.g.scale(1, -1); P.g.drawImage(art, 0, 0, w, h); P.g.restore();
  sx.drawImage(art, 0, 0, sw, sh);
  const px = sx.getImageData(0, 0, sw, sh).data, lim = (v, m) => Math.max(0, Math.min(m - 1, v | 0));
  const at = (x, y) => { const i = (lim((T - y) / h * sh, sh) * sw + lim((x - L) / w * sw, sw)) * 4; return hex([px[i], px[i + 1], px[i + 2]]); };
  P.wash = 0.12; P.coat(-0.04, -HALF, 0.86, HALF, 0.012, 0.04, 0, at, 0.15); P.wash = 1;
}

function Painter(makeCanvas, w, h, R) {
  const cv = makeCanvas(w, h), bump = makeCanvas(w, h);
  const g = cv.getContext('2d', { willReadFrequently: true }), b = bump.getContext('2d', { willReadFrequently: true });
  b.fillStyle = '#000'; b.fillRect(0, 0, w, h);
  g.lineCap = b.lineCap = 'round'; g.lineJoin = b.lineJoin = 'round';
  const both = f => { f(g); f(b); };
  const jitter = (c, amt) => { const C = rgb(c), d = (R() - 0.5) * amt * 255; return hex(C.map(v => v + d + (R() - 0.5) * amt * 60)); };
  const P = {
    g, b, R, wash: 1,
    setTransform: (...m) => both(x => x.setTransform(...m)),
    save: () => both(x => x.save()), restore: () => both(x => x.restore()),
    clip: path => both(x => x.clip(path)),
    // wipe paint off again, down to the metal
    erase(path) { both(x => { x.save(); x.globalCompositeOperation = 'destination-out'; x.fill(path); x.restore(); }); },
    // one loaded brush dragged along pts: separate bristles, each its own shade,
    // some running dry before the end, all leaving a ridge in the bump map
    brush(pts, wd, col, load = 1) {
      if (pts.length < 2) return;
      const nb = 6 + (R() * 4 | 0), nrm = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)];
        const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; nrm.push([-dy / l, dx / l]);
      }
      for (let k = 0; k < nb; k++) {
        const off = ((k + R()) / nb - 0.5) * wd, end = pts.length - (R() < 0.35 * (2 - load) ? 1 + (R() * pts.length * 0.4 | 0) : 0);
        if (end < 2) continue;
        const shade = jitter(col, 0.09), lw = wd / nb * (1.7 + R() * 0.9), a = (0.55 + R() * 0.45) * load * P.wash;
        const wob = (R() - 0.5) * wd * 0.15;
        const path = x => { x.beginPath(); for (let i = 0; i < end; i++) { const [px, py] = pts[i], [nx, ny] = nrm[i], o = off + wob * Math.sin(i * 0.9);
          i ? x.lineTo(px + nx * o, py + ny * o) : x.moveTo(px + nx * o, py + ny * o); } };
        g.globalAlpha = a; g.strokeStyle = shade; g.lineWidth = lw; path(g); g.stroke();
        if (k & 1) { b.globalAlpha = 0.4 + R() * 0.5; b.strokeStyle = `rgb(${(110 + R() * 145) | 0},0,0)`; b.lineWidth = lw * 1.2; path(b); b.stroke(); }
      }
      g.globalAlpha = b.globalAlpha = 1;
    },
    // a short straight-ish stroke
    dab(x, y, len, wd, ang, col, bend = 0) {
      const pts = [], n = 5;
      for (let i = 0; i < n; i++) { const t = i / (n - 1) - 0.5, c = bend * (0.25 - t * t);
        pts.push([x + Math.cos(ang) * t * len - Math.sin(ang) * c, y + Math.sin(ang) * t * len + Math.cos(ang) * c]); }
      P.brush(pts, wd, col);
    },
    // a painted dot: a few turns of the brush
    blob(x, y, r, col) {
      const pts = [], a0 = R() * 7, turns = 1.4 + R() * 0.6;
      for (let i = 0; i <= 14; i++) { const t = i / 14, a = a0 + t * turns * 6.283, rr = r * (0.25 + 0.5 * t); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      P.brush(pts, r * 1.0, col);
    },
    // cover a box with strokes running at angle ang, coloured by colAt(x, y)
    coat(x0, y0, x1, y1, wd, len, ang, colAt, gaps = 0.03) {
      for (let v = y0 - wd; v < y1 + wd; v += wd * 0.62) for (let u = x0 - len * R(); u < x1 + len; u += len * (0.45 + R() * 0.3)) {
        if (R() < gaps) continue;
        const x = u + (R() - 0.5) * len * 0.3, y = v + (R() - 0.5) * wd * 0.5;
        P.dab(x, y, len * (0.7 + R() * 0.5), wd * (0.85 + R() * 0.3), ang + (R() - 0.5) * 0.25, colAt(x, y), (R() - 0.5) * wd * 1.2);
      }
    },
    // felt-tip marker: one solid, slightly wobbly line, no texture
    marker(pts, wd, col) {
      g.strokeStyle = col; g.lineWidth = wd; g.globalAlpha = 0.92; g.beginPath();
      const j = wd * 0.25; pts.forEach(([x, y], i) => i ? g.lineTo(x + (R() - 0.5) * j, y + (R() - 0.5) * j) : g.moveTo(x, y));
      g.stroke(); g.globalAlpha = 1;
    },
    // the printed outline: crisp, even, flat
    ink(path, wd) { g.strokeStyle = INK; g.lineWidth = wd; g.globalAlpha = 1; g.stroke(path); },
    // a printed line that reads on anything: ink, with a pale edge under it
    line(path, wd) { g.globalAlpha = 1; g.strokeStyle = '#fbf7ea'; g.lineWidth = wd * 2.1; g.stroke(path); P.ink(path, wd); },
    // finish: paint over brushed aluminium, plus one surface texture that packs
    // the paint's relief (red, for the bump map), roughness (green) and, where
    // the paint is thin and the metal shows, metalness (blue), as three.js reads them
    finish() {
      g.setTransform(1, 0, 0, 1, 0, 0); b.setTransform(1, 0, 0, 1, 0, 0);
      const src = g.getImageData(0, 0, w, h).data, rel = b.getImageData(0, 0, w, h).data;
      const out = makeCanvas(w, h), o = out.getContext('2d');
      o.fillStyle = '#b9bdc4'; o.fillRect(0, 0, w, h);
      for (let k = 0; k < h * 1.2; k++) { o.globalAlpha = 0.05 + R() * 0.08; o.fillStyle = R() < 0.5 ? '#ffffff' : '#5b616b';
        o.fillRect(R() * w - 40, R() * h, 40 + R() * w * 0.4, 1); }
      o.globalAlpha = 1; o.drawImage(cv, 0, 0);
      const surf = makeCanvas(w, h), m = surf.getContext('2d'), img = m.createImageData(w, h), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const a = src[i + 3] / 255; d[i] = rel[i]; d[i + 1] = 72 + a * 70; d[i + 2] = (1 - a) * 255; d[i + 3] = 255; }
      m.putImageData(img, 0, 0);
      return { map: out, surf };
    },
  };
  return P;
}

// the outline of the blank on the skin, in body units (s along, h up)
function silhouette(grow = 0) {
  const p = new Path2D();
  p.moveTo(-0.05, UP(-0.04) + grow);
  for (let s = -0.04; s <= 1.0001; s += 0.01) p.lineTo(s, UP(s) + grow);
  p.lineTo(1 + grow, 0);
  for (let s = 1; s >= -0.04; s -= 0.01) p.lineTo(s, -DOWN(s) - grow);
  p.lineTo(-0.05, -DOWN(-0.04) - grow); p.closePath();
  return p;
}
// the same outline as a printed line, left open at the tail so it runs on into the fin
function outline() {
  const p = new Path2D();
  for (let s = 0.03; s <= 1.0001; s += 0.01) s === 0.03 ? p.moveTo(s, UP(s)) : p.lineTo(s, UP(s));
  for (let s = 1; s >= 0.03; s -= 0.01) p.lineTo(s, -DOWN(s));
  return p;
}
// a printed line, laid out on the flat blank and carried onto the skin
function printed(...pts) {                       // a polyline of (s, h) points on the blank
  const p = new Path2D(); pts.forEach(([s, h], i) => { const [x, y] = onSkin(s, h); i ? p.lineTo(x, y) : p.moveTo(x, y); });
  return p;
}
function printedCurve(p0, c, p1) {
  const pts = [];
  for (let k = 0; k <= 20; k++) { const t = k / 20, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); }
  return printed(...pts);
}
const GILL = 0.79;
function headClip() {                            // everything ahead of the second gill line
  const p = new Path2D(); p.moveTo(0.815, HALF); p.quadraticCurveTo(0.72, 0, 0.805, -HALF); p.lineTo(1.1, -HALF); p.lineTo(1.1, HALF); p.closePath();
  return p;
}

// body designs, after the fish on the mural: each lays its paint on the flat fish
const DESIGNS = {
  scales(P, [A, B, C, D]) {                              // dark back, pale belly, a scale drawn on every scale
    const R = P.R; P.coat(-0.04, -HALF, 1, HALF, 0.022, 0.09, 0, (x, y) => mix(B, A, smooth(0.5 + y / 0.12)));
    const r = 0.016 + R() * 0.006, marker = R() < 0.45;
    for (let row = 0, y = HALF; y > -HALF; y -= r * 1.25, row++) for (let x = 0.02 + (row & 1) * r; x < GILL - 0.02; x += r * 1.9) {
      const pts = []; for (let i = 0; i <= 7; i++) { const a = -1.15 + 2.3 * i / 7; pts.push([x - r * Math.cos(a), y + r * Math.sin(a)]); }
      marker ? P.marker(pts, 0.004, R() < 0.8 ? C : D) : P.brush(pts, 0.0075, R() < 0.8 ? C : D);
    }
  },
  bands(P, [A, B, C]) {                                  // tiger stripes round the body, outlined in marker
    const R = P.R; P.coat(-0.04, -HALF, 1, HALF, 0.022, 0.08, 0, () => A);
    const n = 6 + (R() * 4 | 0), w = (GILL - 0.04) / n;
    for (let k = 0; k < n; k++) {
      const x = 0.03 + (k + 0.5) * w, bw = w * (0.38 + R() * 0.15), lean = (R() - 0.5) * 0.03;
      for (let u = -bw / 2 + 0.006; u <= bw / 2 - 0.006; u += 0.008) for (let y = -HALF; y < HALF; y += 0.05 + R() * 0.03)
        P.dab(x + u + lean * y * 6, y, 0.08, 0.014, Math.PI / 2 + lean * 6, B, (R() - 0.5) * 0.006);
      if (C !== A && R() < 0.8) for (const e of [-1, 1]) {
        const pts = []; for (let y = -HALF; y <= HALF; y += 0.012) pts.push([x + e * bw * 0.55 + lean * y * 6, y]);
        P.marker(pts, 0.0035, R() < 0.5 ? INK : C);
      }
    }
  },
  trout(P, [A, B, C, D]) {                               // olive back, hot belly, leopard spots
    const R = P.R; P.coat(-0.04, -HALF, 1, HALF, 0.02, 0.08, 0.05, (x, y) => mix(B, A, smooth(0.45 + y / 0.1)));
    for (let k = 0; k < 90; k++) {
      const x = R() * GILL, y = (R() - 0.5) * 2 * HALF, r = 0.006 + R() * 0.008;
      if (R() < 0.4) P.blob(x, y, r * 1.8, D);
      P.blob(x, y, r, C);
    }
  },
  rainbow(P, cols) {                                     // stripes along the body, blended where they meet
    const R = P.R, n = cols.length, top = 0.12, bot = -0.2;
    P.coat(-0.04, -HALF, 1, HALF, 0.016, 0.1, 0, (x, y) => {
      const f = Math.max(0, Math.min(n - 1.001, (top - y) / (top - bot) * (n - 1) + (R() - 0.5) * 0.5)), i = Math.floor(f);
      return mix(cols[i], cols[i + 1], smooth((f - i - 0.3) / 0.4));
    }, 0.01);
    if (R() < 0.5) for (let k = 0; k < 40; k++) P.blob(R() * GILL, (R() - 0.5) * 0.2, 0.006, '#f6f1e4');
  },
  dots(P, [A, B, C, D, E]) {                             // polka dots in every colour on the table
    const R = P.R; P.coat(-0.04, -HALF, 1, HALF, 0.022, 0.08, 0, () => A);
    const gap = 0.034 + R() * 0.02, r = gap * (0.22 + R() * 0.1), cs = [B, C, D, E];
    for (let row = 0, y = HALF; y > -HALF; y -= gap * 0.8, row++)
      for (let x = (row & 1) * gap / 2; x < GILL; x += gap) P.blob(x + (R() - 0.5) * 0.006, y + (R() - 0.5) * 0.006, r, cs[(R() * 4) | 0]);
  },
  mosaic(P, [A, B, C]) {                                 // little dabs of three paints, like a palette wiped on the fish
    const R = P.R, cs = [A, mix(A, '#ffffff', 0.35), B, mix(A, '#000000', 0.25), C];
    for (let k = 0; k < 1000; k++) {
      const x = -0.04 + R() * 1.04, y = (R() - 0.5) * 2 * HALF;
      P.dab(x, y, 0.025 + R() * 0.02, 0.013 + R() * 0.006, R() * 3.14, cs[(R() * (R() < 0.85 ? 4 : 5)) | 0], 0.01);
    }
    if (R() < 0.6) for (let row = 0, y = HALF; y > -HALF; y -= 0.022, row++) for (let x = 0.02 + (row & 1) * 0.018; x < GILL; x += 0.036) {
      const pts = []; for (let i = 0; i <= 6; i++) { const a = -1.1 + 2.2 * i / 6; pts.push([x - 0.018 * Math.cos(a), y + 0.018 * Math.sin(a)]); }
      P.marker(pts, 0.0028, mix(A, '#000000', 0.5));
    }
  },
  doodle(P, [A, B, C]) {                                 // flat colour, then a marker let loose on it
    const R = P.R; P.coat(-0.04, -HALF, 1, HALF, 0.022, 0.08, 0, (x, y) => R() < 0.5 ? A : mix(A, B, 0.15));
    const rows = 3 + (R() * 3 | 0), kind = R() * 3 | 0;
    for (let k = 0; k < rows; k++) {
      const y0 = HALF * 0.8 - (k + 0.5) * 1.6 * HALF / rows, pts = [];
      for (let x = 0, i = 0; x < GILL; x += 0.022, i++)
        pts.push([x, y0 + (kind === 0 ? (i & 1 ? 0.012 : -0.012) : kind === 1 ? Math.sin(x * 60) * 0.01 : (R() - 0.5) * 0.015)]);
      P.marker(pts, 0.006, k & 1 ? C : INK);
      if (R() < 0.5) for (let x = 0.03; x < GILL; x += 0.05) P.blob(x, y0 + 0.022, 0.005, B);
    }
  },
  patchwork(P, cols) {                                   // slanted blocks of colour, each its own brushwork
    const R = P.R, n = 5 + (R() * 3 | 0), w = 1.04 / n;
    for (let k = 0; k < n; k++) {
      const x0 = -0.04 + k * w, lean = 0.12, clip = new Path2D();
      clip.moveTo(x0 - lean, -HALF); clip.lineTo(x0 + w - lean, -HALF); clip.lineTo(x0 + w + lean, HALF); clip.lineTo(x0 + lean, HALF); clip.closePath();
      P.save(); P.clip(clip);
      P.coat(x0 - lean - 0.02, -HALF, x0 + w + lean + 0.02, HALF, 0.02, 0.06, 1.2 + R() * 0.6, () => cols[k % cols.length], 0.02);
      P.restore();
    }
  },
};
const DESIGN_NAMES = Object.keys(DESIGNS);

export function paintFish(n, makeCanvas, art = null) {
  const R = rng(n + 7919);
  const cols = pick(R, 6);
  const [A, B, C, D, E, F] = cols;
  const design = DESIGN_NAMES[(R() * DESIGN_NAMES.length) | 0];

  // ---- the body
  const P = Painter(makeCanvas, TW, TH, R);
  P.setTransform(K, 0, 0, -K, 0.04 * K, TH / 2);          // paint in body units, s across and h up
  P.save(); P.clip(silhouette(0.01));
  const order = design === 'rainbow' ? pick(R, 4 + (R() * 2 | 0)) : design === 'trout' ? [pick(R, 1, ['#0f8f6b', '#1d2457', '#3fae49', '#2f4fd0', '#6c3fc4'])[0], pick(R, 1, ['#f58a1f', '#f2552c', '#f7c81d', '#e8322a', '#d93a97'])[0], INK, F] : cols;
  const col = PRINTS[printFor(n)].col, finCol = col.fin;
  if (art) paintPrint(P, art, makeCanvas);
  if (!art) DESIGNS[design](P, order);                    // only if the picture could not be fetched

  // the head: one plain pale colour out of the picture, so that the face reads
  P.save(); P.clip(headClip()); P.coat(GILL - 0.08, -HALF, 1.02, HALF, 0.016, 0.05, -0.3, (x, y) => mix(col.head, '#ffffff', y < -0.02 ? 0.3 : 0), 0); P.restore();
  // the printed pectoral fin on the flank, in the colour of the fins
  const pec = [[0.745, -0.07], [0.622, -0.064], [0.69, -0.122]], tri = printed(...pec, pec[0]), [px, py] = onSkin(0.69, -0.09);
  P.line(tri, 0.0095); P.save(); P.clip(tri); P.coat(px - 0.09, py - 0.06, px + 0.09, py + 0.06, 0.012, 0.04, 0, () => finCol, 0); P.restore(); P.ink(tri, 0.0095);
  for (const [a, b] of [[0.645, -0.075], [0.668, -0.098]]) P.ink(printed([0.72, -0.076], [a, b]), 0.006);

  // the face, drawn bold enough to read from across the hill
  const plate = new Path2D(); plate.moveTo(0.815, HALF); plate.quadraticCurveTo(0.72, 0, 0.805, -HALF); P.line(plate, 0.0105);
  P.ink(printedCurve([0.848, 0.05], [0.80, -0.02], [0.862, -0.085]), 0.009);        // the second gill line
  const [ex, ey] = onSkin(0.908, 0.017), disc = (r, c, dx = 0, dy = 0) => { P.g.globalAlpha = 1; P.g.fillStyle = c; P.g.beginPath(); P.g.arc(ex + dx, ey + dy, r, 0, 7); P.g.fill(); };
  disc(0.0335, INK); disc(0.0265, '#ffffff'); disc(0.0185, mix(finCol, col.leg, 0.0), 0.003); disc(0.0115, INK, 0.004); disc(0.0045, '#ffffff', 0.0005, 0.005);
  const [nx, ny] = onSkin(0.958, 0.006); P.g.fillStyle = INK; P.g.beginPath(); P.g.arc(nx, ny, 0.0045, 0, 7); P.g.fill();
  P.ink(printedCurve([0.99, -0.014], [0.955, -0.05], [0.915, -0.047]), 0.0095);     // the mouth, a little pleased with itself
  P.ink(printedCurve([0.921, -0.036], [0.911, -0.046], [0.914, -0.058]), 0.0075);
  P.ink(outline(), 0.013);
  P.restore();
  const body = P.finish();

  // ---- the fins, all on one atlas: brushed out from the root, printed rays, outlined.
  // One accent from the picture at the root, fading into a second at the tips.
  const skinPx = body.map.getContext('2d').getImageData(0, 0, TW, TH).data;
  const Q = Painter(makeCanvas, FA, FA, R);
  const tipCol = col.tip, bare = false;
  for (const f of Object.values(FINS)) {
    const sc = FA * 0.5 / f.span;
    Q.setTransform(sc, 0, 0, -sc, f.u0 * FA - f.cx * sc, (1 - f.v0) * FA + f.cy * sc);
    const out = new Path2D(); f.pts.forEach(([x, y], i) => i ? out.lineTo(x, y) : out.moveTo(x, y)); out.closePath();
    const [rx, ry] = f.root, far = Math.max(...f.pts.map(([x, y]) => Math.hypot(x - rx, y - ry)));
    Q.save(); Q.clip(out);
    if (!bare) {
      Q.g.fillStyle = finCol; Q.g.globalAlpha = 0.5; Q.g.fill(out); Q.g.globalAlpha = 1;
      for (const [x, y] of f.pts) {
        const pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5 * 1.2; pts.push([rx + (x - rx) * t, ry + (y - ry) * t]); }
        Q.brush(pts, 0.024, mix(finCol, tipCol, smooth(Math.hypot(x - rx, y - ry) / far)));
      }
    }
    const tips = f.pts.filter(([x, y]) => Math.hypot(x - rx, y - ry) > far * 0.62), step = Math.max(1, tips.length / 8);
    for (let i = step / 2; i < tips.length; i += step) {   // printed rays, fanning from the root
      const [x, y] = tips[i | 0], ray = new Path2D();
      ray.moveTo(rx + (x - rx) * 0.5, ry + (y - ry) * 0.5); ray.lineTo(rx + (x - rx) * 0.96, ry + (y - ry) * 0.96);
      Q.ink(ray, 0.0055);
    }
    // carry the body's own paint out onto the root of the fin, so one grows from the other
    const isTail = f.cell === 0, top = f.root[1] > 0, N = 26;
    if (isTail) {                                           // the picture runs on into the tail and ends in a curve
      const c = 0.004;
      for (let y = -0.07; y < 0.07; y += c) for (let x = -0.45; x > -0.535 + 9 * y * y; x -= c) {
        const [bs, bh] = onSkin(0.03 + Math.abs(-0.485 - x), Math.max(-0.033, Math.min(0.033, y * 0.85)));
        const i = (Math.round(TH / 2 - bh * K) * TW + Math.round((bs + 0.04) * K)) * 4;
        Q.g.fillStyle = `rgb(${skinPx[i]},${skinPx[i + 1]},${skinPx[i + 2]})`; Q.g.fillRect(x - c * 0.6, y - c * 0.6, c * 1.4, c * 1.4);
      }
      const seam = new Path2D(); seam.moveTo(-0.506, 0.055); seam.quadraticCurveTo(-0.562, 0, -0.506, -0.055); Q.line(seam, 0.0055);
    }
    if (!isTail) for (let k = 0; k <= N; k++) {
      const q = k / N, x = isTail ? -0.485 : rx - 0.1 + 0.2 * q, h = isTail ? (q - 0.5) * 0.085 : 0;
      const s = x + 0.5, edgeY = isTail ? h : top ? topAt(s) : -botAt(s);
      const [bs, bh] = isTail ? onSkin(0.025, h * 0.85) : [s, top ? UP(s) - 0.02 : -DOWN(s) + 0.02];
      const i = (Math.max(0, Math.min(TH - 1, Math.round(TH / 2 - bh * K))) * TW + Math.max(0, Math.min(TW - 1, Math.round((bs + 0.04) * K)))) * 4;
      const c = hex([skinPx[i], skinPx[i + 1], skinPx[i + 2]]), reach = 0.022 * (0.75 + R() * 0.5);
      const [dx, dy] = isTail ? [-1, h * 8] : [-0.35, top ? 1 : -1];
      for (let j = 0; j < 6; j++) {                         // solid at the skin, then breaking up
        const t = j / 6; Q.g.globalAlpha = 1 - t * t * 0.9; Q.g.strokeStyle = c; Q.g.lineWidth = 0.0115 * (1 - t * 0.45);
        const from = j ? t : -1; Q.g.beginPath(); Q.g.moveTo(x + dx * reach * from, edgeY + dy * reach * from * (isTail ? 0.6 : 1)); Q.g.lineTo(x + dx * reach * (t + 0.18), edgeY + dy * reach * (t + 0.18) * (isTail ? 0.6 : 1)); Q.g.stroke();
      }
      Q.g.globalAlpha = 1;
    }
    Q.restore();
    // the printed edge goes round the free side only, never across the root
    const free = new Path2D(); let on = false;
    for (const [x, y] of f.pts) { const clear = isTail ? x < -0.49 : Math.abs(y) > (top ? topAt(x + 0.5) : botAt(x + 0.5)) - 0.004; if (clear) { on ? free.lineTo(x, y) : free.moveTo(x, y); on = true; } }
    Q.ink(free, 0.009);
  }
  const fins = Q.finish();

  // ---- legs and shoes, from the same scheme
  const hose = ['plain', 'stripes', 'fishnet', 'plain', 'dots'][((n % 5) + 5) % 5], from = list => list[(R() * list.length) | 0];
  const shoes = { shoe: col.shoe, accent: col.accent, sock: from(['#f6f1e4', col.fin, col.tip]), dark: from(['#15121a', '#4a1f12', '#1d2457', '#5a1230']),
    pale: mix(col.head, '#ffffff', 0.45), wheel: col.tip };
  return { body, fins, leg: col.leg, hose, hoseCol: col.hose, shoes };
}

