// The Go Fish! herring blank, measured off a photo of a real printed one
// (Anna's screenshot, 2026-12-18), in units of body length: s runs from the
// tail root (0) to the snout (1), h is height above the body's midline.
// No three.js in here: the paint worker imports it too.

// ---- the outline: how far the back and the belly reach from the midline
const SK = [0, 0.085, 0.185, 0.285, 0.385, 0.485, 0.585, 0.685, 0.785, 0.885, 0.965, 1];
const TOPK = [0.036, 0.046, 0.076, 0.100, 0.116, 0.120, 0.116, 0.108, 0.097, 0.074, 0.036, 0];
const BOTK = [0.036, 0.052, 0.112, 0.164, 0.180, 0.195, 0.193, 0.176, 0.149, 0.111, 0.049, 0];
function curve(V) {
  const T = V.map((v, k) => k === 0 ? (V[1] - V[0]) / (SK[1] - SK[0]) : k === V.length - 1 ? -3
    : (V[k + 1] - V[k - 1]) / (SK[k + 1] - SK[k - 1]));
  return s => {
    if (s <= 0) return V[0] * Math.sqrt(Math.max(0, 1 - Math.pow(s / 0.04, 2)));   // tuck in under the tail
    if (s >= 1) return 0;
    let k = 0; while (s > SK[k + 1]) k++;
    const h = SK[k + 1] - SK[k], u = (s - SK[k]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * V[k] + (u3 - 2 * u2 + u) * h * T[k] + (-2 * u3 + 3 * u2) * V[k + 1] + (u3 - u2) * h * T[k + 1];
  };
}
export const topAt = curve(TOPK), botAt = curve(BOTK);
export const PLUMP = 0.4;                         // how fat the blank is blown up, side to side
export const halfWidth = s => (topAt(s) + botAt(s)) * 0.5 * PLUMP;

// ---- the body is unrolled into its texture as a flat fish: up and down, the
// texture measures distance over the skin from the midline, so the canvas
// holds the outline of the blank and a circle painted there stays round
export const NS = 160, NR = 64;
const ARC = 256;
export const RING = [];
for (let i = 0; i <= NS; i++) {
  const s = -0.04 + 1.04 * i / NS, t = topAt(s), b = botAt(s), ry = (t + b) / 2, yc = (t - b) / 2;
  const q = Math.max(0, Math.min(1, (s - 0.004) / 0.03)), rz = halfWidth(s) * q * q * (3 - 2 * q);     // the very end is tucked inside the tail fin
  const c = new Float32Array(ARC + 1);
  for (let m = 1; m <= ARC; m++) {
    const a0 = Math.PI * (m - 1) / ARC, a1 = Math.PI * m / ARC;
    c[m] = c[m - 1] + Math.hypot(ry * (Math.cos(a1) - Math.cos(a0)), rz * (Math.sin(a1) - Math.sin(a0)));
  }
  const arcAt = a => { const f = a / Math.PI * ARC, m = Math.min(ARC - 1, Math.floor(f)); return c[m] + (c[m + 1] - c[m]) * (f - m); };
  const mid = ry > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, -yc / ry))) : Math.PI / 2;   // where the skin crosses the midline
  const cm = arcAt(mid);
  RING.push({ s, ry, yc, rz, h: a => cm - arcAt(a), up: cm, down: c[ARC] - cm });
}
const edge = (s, key) => {
  const f = Math.max(0, Math.min(NS, (s + 0.04) / 1.04 * NS)), i = Math.min(NS - 1, Math.floor(f));
  return RING[i][key] + (RING[i + 1][key] - RING[i][key]) * (f - i);
};
export const UP = s => edge(s, 'up'), DOWN = s => edge(s, 'down');
export const HALF = Math.max(...RING.map(r => Math.max(r.up, r.down))) * 1.1;
export const TW = 1024, K = TW / 1.04, TH = Math.ceil(2 * HALF * K);   // K texels per body length, both ways

// a point on the flat printed blank, carried over onto the blown-up skin
export const onSkin = (s, h) => [s, h >= 0 ? h / Math.max(1e-4, topAt(s)) * UP(s) : h / Math.max(1e-4, botAt(s)) * DOWN(s)];

// The back and belly narrow to a slim wrist before the tail, and the tail curves out
// of it, as on the mural, so there is no straight cut where one meets the other.

// ---- the fins, cut out with the blank, in fish coordinates (x = s - 0.5, y = h).
// Each is a list of moves (M, L, Q) and owns one quarter of a fin atlas.
export const FINS = {
  tail: { cell: 0, root: [-0.47, 0], path: [['M', -0.46, 0.033], ['Q', -0.505, 0.035, -0.535, 0.058], ['Q', -0.572, 0.087, -0.614, 0.13],
    ['Q', -0.572, 0.06, -0.552, 0.0], ['Q', -0.566, -0.055, -0.592, -0.122], ['Q', -0.558, -0.08, -0.53, -0.054], ['Q', -0.505, -0.035, -0.46, -0.033]] },
  dorsal: { cell: 1, root: [-0.03, 0.07], path: [['M', 0.03, 0.095], ['L', 0.03, 0.117], ['Q', -0.005, 0.15, -0.058, 0.205],
    ['Q', -0.08, 0.15, -0.127, 0.114], ['L', -0.127, 0.095]] },
  pelvic: { cell: 2, root: [-0.02, -0.15], path: [['M', 0.025, -0.17], ['L', 0.025, -0.193], ['Q', -0.01, -0.222, -0.052, -0.258],
    ['Q', -0.056, -0.22, -0.068, -0.19], ['L', -0.068, -0.17]] },
  anal: { cell: 3, root: [-0.26, -0.06], path: [['M', -0.262, -0.125], ['L', -0.258, -0.146], ['Q', -0.258, -0.176, -0.284, -0.176],
    ['Q', -0.345, -0.146, -0.405, -0.088], ['L', -0.4, -0.045]] },
};
for (const f of Object.values(FINS)) {
  const pts = [];
  let x = 0, y = 0;
  for (const [op, ...a] of f.path) {
    if (op === 'Q') for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t; pts.push([u * u * x + 2 * u * t * a[0] + t * t * a[2], u * u * y + 2 * u * t * a[1] + t * t * a[3]]); }
    else pts.push([a[0], a[1]]);
    [x, y] = op === 'Q' ? [a[2], a[3]] : a;
  }
  f.pts = pts;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  f.cx = (Math.min(...xs) + Math.max(...xs)) / 2; f.cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  f.span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.15;
  f.u0 = (f.cell % 2) * 0.5 + 0.25; f.v0 = 1 - (Math.floor(f.cell / 2) * 0.5 + 0.25);
}
export const FA = 512;                           // fin atlas size: the fins are small on screen
export const finUV = (f, x, y) => [f.u0 + (x - f.cx) / f.span * 0.5, f.v0 + (y - f.cy) / f.span * 0.5];
