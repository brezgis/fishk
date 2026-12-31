// The shoe closet. Every shoe is built around the ankle: x runs forward from it,
// y = 0 is the ground, in body lengths. `h` is how high the shoe holds the ankle,
// `heel` and `ball` are where it pivots, `strike` and `push` are the toe-up angle
// at landing and the toe-down angle at push-off, and `lift` is how high it swings.
// Boot shafts hang on the cuff, which follows the shin and has y = 0 at the ankle.
import * as THREE from '../vendor/three.module.js';

const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
function skin(rings, nr) {                       // stitch rings of points into a closed surface
  const pos = [], idx = [], n = rings.length;
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < nr; j++) {
    const a = i * nr + j, b = i * nr + (j + 1) % nr, c = a + nr, d = b + nr; idx.push(a, b, c, b, d, c);
  }
  for (const [i, flip] of [[0, 0], [n - 1, 1]]) {
    const m = pos.length / 3, c = [0, 1, 2].map(k => rings[i].reduce((s, p) => s + p[k], 0) / nr); pos.push(...c);
    for (let j = 0; j < nr; j++) { const a = i * nr + j, b = i * nr + (j + 1) % nr; flip ? idx.push(a, b, m) : idx.push(b, a, m); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function dense(rows, per = 6) {                  // a smooth curve through the given rows of numbers
  const out = [], n = rows.length, at = k => rows[Math.max(0, Math.min(n - 1, k))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < per; k++) out.push(rows[i].map((_, j) => cat(at(i - 1)[j], at(i)[j], at(i + 1)[j], at(i + 2)[j], k / per)));
  out.push(rows[n - 1]); return out;
}
// a shoe-shaped solid from cross-sections [x, half width, bottom, top]; flat underneath, round on top
function last(rows, top = 0.9) {
  const NRR = 24;
  return skin(dense(rows).map(([x, w, y0, y1]) => Array.from({ length: NRR }, (_, j) => {
    const a = 2 * Math.PI * j / NRR, c = Math.cos(a), s = Math.sin(a), e = c < 0 ? 0.35 : top;
    return [x, (y0 + y1) / 2 + (y1 - y0) / 2 * spow(c, e), Math.max(0.0005, w) * spow(s, e)];
  })), NRR);
}
// a rope through points [x, y, radius], all in the plane of the leg
function rope(rows, squash = 1) {
  const R = dense(rows), NRR = 16;
  return skin(R.map(([x, y, r], i) => {
    const p = R[Math.max(0, i - 1)], q = R[Math.min(R.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l;
    return Array.from({ length: NRR }, (_, j) => { const a = 2 * Math.PI * j / NRR, c = Math.cos(a) * r, s = Math.sin(a) * r * squash; return [x + nx * c, y + ny * c, s]; });
  }), NRR);
}
// a boot shaft from [height, radius]; `dip` scoops the rim like a cowboy boot
function shaft(rows, dip = 0) {
  const R = dense(rows), hi = R[R.length - 1][0], NRR = 28;
  const ring = (y, r, rim) => Array.from({ length: NRR }, (_, j) => { const a = 2 * Math.PI * j / NRR; return [Math.cos(a) * r - 0.003, y + rim * dip * Math.cos(2 * a), -Math.sin(a) * r]; });
  const rings = R.map(([y, r]) => ring(y, r, Math.max(0, y / hi) ** 3));
  rings.push(ring(hi - 0.004, R[R.length - 1][1] * 0.8, 1));
  return skin(rings, NRR);
}
const sphere = () => new THREE.SphereGeometry(1, 24, 16);
const tube = (r0, r1, h) => () => new THREE.CylinderGeometry(r0, r1, h, 24);
const ringOf = (r, t) => () => new THREE.TorusGeometry(r, t, 10, 28);
const laceGeo = () => new THREE.CapsuleGeometry(0.0034, 0.026, 4, 8);
function starGeo() {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + k * Math.PI / 5, r = k & 1 ? 0.42 : 1; s[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
}

const shelf = new Map();                         // geometry is shared by every fish
const geo = (key, make) => { if (!shelf.has(key)) shelf.set(key, make()); return shelf.get(key); };

// what a shoemaker works with: put(parent, key, geometry, material, position, scale, rotation)
const put = (parent, key, make, mat, pos = [0, 0, 0], scale = 1, rot = [0, 0, 0]) => {
  const m = new THREE.Mesh(geo(key, make), mat);
  m.position.set(...pos); m.rotation.set(...rot);
  typeof scale === 'number' ? m.scale.setScalar(scale) : m.scale.set(...scale);
  parent.add(m); return m;
};
const ball = (parent, mat, pos, scale) => put(parent, 'ball', sphere, mat, pos, scale);
const FLAT = [Math.PI / 2, 0, 0];

const boot = (y = 0, pointy = 0) => [[-0.047, 0.012, y, y + 0.04], [-0.035, 0.023, y, y + 0.058], [0, 0.026, y, y + 0.066], [0.035, 0.026, y, y + 0.05],
  [0.07, 0.029 - pointy * 0.006, y, y + 0.036], [0.1, 0.022 - pointy * 0.012, y, y + 0.026], [0.114 + pointy * 0.014, 0.006, y + 0.004, y + 0.014]];
const sole = (y0, y1, g = 0.002) => [[-0.052, 0.012, y0, y1], [-0.042, 0.024 + g, y0, y1], [0, 0.026 + g, y0, y1], [0.035, 0.026 + g, y0, y1], [0.07, 0.03 + g, y0, y1], [0.103, 0.024 + g, y0, y1], [0.12, 0.007, y0, y1]];

export const SHOES = [
  { name: 'high-top sneakers', h: 0.052, make({ foot, cuff, m, C }) {
    const a = m(C.shoe), w = m('#f8f4e6');
    put(foot, 'solethick', () => last(sole(0, 0.016)), w);
    put(foot, 'solestripe', () => last(sole(0.007, 0.011, 0.0035)), m(C.accent));
    put(foot, 'hitop', () => last(boot(0.01)), a);
    ball(foot, w, [0.094, 0.018, 0], [0.025, 0.017, 0.026]);
    put(cuff, 'hicuff', () => shaft([[-0.01, 0.022], [0.015, 0.022], [0.036, 0.024]]), a);
    for (let k = 0; k < 4; k++) put(foot, 'lace', laceGeo, w, [0.022 + k * 0.014, 0.069 - k * 0.0085, 0], 1, FLAT);
    for (const z of [1, -1]) { put(cuff, 'patch', tube(0.013, 0.013, 0.004), w, [-0.001, 0.012, z * 0.0225], 1, FLAT); put(cuff, 'star', starGeo, m(C.accent), [-0.001, 0.012, z * 0.0255 - 0.0015], 0.0095); }
  } },
  { name: 'red-bottomed heels', h: 0.094, heel: -0.038, ball: 0.066, strike: 0.1, push: -0.5, make({ foot, m, C }) {
    const k = m('#0d0b10', { roughness: 0.12 }), red = m('#e3081c', { roughness: 0.15 });
    put(foot, 'instep', () => last([[-0.03, 0.008, 0.07, 0.092], [-0.012, 0.0145, 0.06, 0.104], [0.02, 0.015, 0.04, 0.084], [0.055, 0.016, 0.012, 0.042], [0.075, 0.012, 0.01, 0.024]]), m(C.leg));
    put(foot, 'pump', () => last([[-0.046, 0.008, 0.066, 0.092], [-0.034, 0.018, 0.06, 0.088], [-0.005, 0.0195, 0.048, 0.07], [0.03, 0.02, 0.025, 0.046], [0.062, 0.0245, 0.007, 0.033], [0.092, 0.018, 0.005, 0.023], [0.128, 0.003, 0.004, 0.009]]), k);
    put(foot, 'redsole', () => last([[-0.045, 0.008, 0.056, 0.07], [-0.034, 0.018, 0.05, 0.064], [-0.005, 0.0195, 0.037, 0.052], [0.03, 0.0205, 0.013, 0.029], [0.062, 0.025, 0, 0.011], [0.092, 0.0185, 0, 0.008], [0.128, 0.003, 0.001, 0.005]]), red);
    put(foot, 'stiletto', () => rope([[-0.032, 0.07, 0.013], [-0.037, 0.045, 0.0065], [-0.039, 0.02, 0.0042], [-0.039, 0, 0.004]]), k);
    put(foot, 'redheel', () => rope([[-0.022, 0.06, 0.009], [-0.032, 0.04, 0.0045], [-0.036, 0.02, 0.003]]), red);
  } },
  { name: 'riding boots', h: 0.056, push: -0.65, make({ foot, cuff, m, C }) {
    const k = m(C.dark, { roughness: 0.2 }), tan = m('#b9692f'), gold = m('#f0b93a', { metalness: 1, roughness: 0.2 });
    put(foot, 'solethin', () => last(sole(0.004, 0.012, 0)), tan);
    put(foot, 'ridefoot', () => last(boot(0.008, 0.4)), k);
    put(foot, 'block', () => last([[-0.05, 0.016, 0, 0.018], [-0.035, 0.024, 0, 0.018], [-0.012, 0.022, 0, 0.018]]), tan);
    put(cuff, 'rideshaft', () => shaft([[-0.012, 0.022], [0.015, 0.021], [0.06, 0.028], [0.105, 0.03]]), k);
    put(cuff, 'ridetop', () => shaft([[0.08, 0.0305], [0.095, 0.0315], [0.112, 0.032]]), tan);
    put(cuff, 'ridestrap', ringOf(0.0225, 0.0032), tan, [-0.003, 0.008, 0], 1, [Math.PI / 2, 0.15, 0]);
    ball(cuff, gold, [0.004, 0.009, 0.0245], 0.0055); ball(cuff, gold, [0.004, 0.009, -0.0245], 0.0055);
  } },
  { name: 'roller skates', h: 0.092, strike: 0, push: -0.22, lift: 0.022, roll: true, make({ foot, cuff, m, C, wheels }) {
    const a = m('#fbf7ee'), b = m(C.accent), steel = m('#c9ced8', { metalness: 1, roughness: 0.2 });
    put(foot, 'skateboot', () => last(boot(0.045)), a);
    put(foot, 'skatesole', () => last(sole(0.038, 0.048)), b);
    put(foot, 'plate', () => new THREE.BoxGeometry(0.12, 0.008, 0.026), steel, [0.03, 0.034, 0]);
    put(cuff, 'skatecuff', () => shaft([[-0.01, 0.022], [0.02, 0.022], [0.046, 0.025]]), a);
    put(cuff, 'skaterim', ringOf(0.0245, 0.005), b, [-0.003, 0.046, 0], 1, FLAT);
    for (let k = 0; k < 4; k++) put(foot, 'lace', laceGeo, b, [0.022 + k * 0.014, 0.103 - k * 0.0085, 0], 1, FLAT);
    ball(foot, b, [0.116, 0.026, 0], [0.011, 0.013, 0.011]);
    for (const x of [-0.022, 0.078]) for (const z of [0.022, -0.022]) {
      const w = new THREE.Group(); w.position.set(x, 0.019, z); foot.add(w); wheels.push(w);
      put(w, 'wheel', tube(0.019, 0.019, 0.016), m(C.wheel), [0, 0, 0], 1, FLAT);
      for (let s = 0; s < 3; s++) ball(w, a, [Math.cos(s * 2.09) * 0.011, Math.sin(s * 2.09) * 0.011, Math.sign(z) * 0.008], 0.0042);
    }
  } },
  { name: 'cowboy boots', h: 0.066, strike: 0.3, push: -0.6, make({ foot, cuff, m, C }) {
    const a = m(C.shoe), b = m(C.accent), k = m('#3b1d12'), gold = m('#f0b93a', { metalness: 1, roughness: 0.2 });
    put(foot, 'cowfoot', () => last(boot(0.018, 1).map(([x, w, lo, hi], i) => [x, w, i > 3 ? lo - 0.012 : lo, i > 3 ? hi - 0.008 : hi])), a);
    put(foot, 'cowsole', () => last([[-0.048, 0.014, 0.014, 0.022], [-0.03, 0.025, 0.014, 0.022], [0.02, 0.022, 0.011, 0.02], [0.07, 0.026, 0, 0.01], [0.1, 0.014, 0, 0.009], [0.131, 0.004, 0.003, 0.01]]), k);
    put(foot, 'cowheel', () => last([[-0.045, 0.012, 0, 0.022], [-0.034, 0.019, 0, 0.022], [-0.014, 0.018, 0, 0.022]]), k);
    put(foot, 'cowtip', () => last([[0.088, 0.02, 0.006, 0.028], [0.105, 0.0135, 0.006, 0.022], [0.132, 0.003, 0.009, 0.013]]), b);
    put(cuff, 'cowshaft', () => shaft([[-0.012, 0.022], [0.015, 0.022], [0.05, 0.029], [0.088, 0.033]], 0.012), a);
    for (const z of [1, -1]) put(cuff, 'star', starGeo, b, [-0.003, 0.053, z * 0.029 - 0.002], 0.016);
    put(foot, 'spurarm', () => rope([[-0.046, 0.045, 0.0035], [-0.064, 0.043, 0.003]]), gold);
    put(foot, 'star', starGeo, gold, [-0.073, 0.043, -0.0018], 0.0125);
  } },
  { name: 'bunny slippers', h: 0.05, push: -0.6, make({ foot, cuff, m, C }) {
    const f = m(C.pale, { roughness: 0.7, clearcoat: 0.35 }), pink = m('#ff7fae'), k = m('#17131c');
    put(foot, 'bunny', () => last([[-0.054, 0.012, 0, 0.034], [-0.035, 0.031, 0, 0.05], [0, 0.033, 0, 0.056], [0.045, 0.036, 0, 0.056], [0.085, 0.038, 0, 0.06], [0.115, 0.026, 0, 0.046], [0.126, 0.008, 0.012, 0.03]]), f);
    for (const z of [1, -1]) {
      put(foot, 'ear', () => rope([[0.066, 0.045, 0.009], [0.054, 0.075, 0.014], [0.036, 0.1, 0.012], [0.018, 0.108, 0.005]], 0.6), f, [0, 0, z * 0.018], 1, [z * 0.16, 0, 0]);
      put(foot, 'earin', () => rope([[0.066, 0.056, 0.004], [0.057, 0.077, 0.0085], [0.04, 0.099, 0.007], [0.028, 0.105, 0.003]], 0.62), pink, [0.003, 0.001, z * 0.0225], 1, [z * 0.16, 0, 0]);
      ball(foot, k, [0.099, 0.043, z * 0.023], 0.0065);
    }
    ball(foot, pink, [0.126, 0.028, 0], 0.0085); ball(foot, m('#ffffff', { roughness: 0.8 }), [-0.056, 0.03, 0], 0.017);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; ball(cuff, f, [Math.cos(a) * 0.018, 0.004, Math.sin(a) * 0.018], 0.0115); }
  } },
  { name: 'swim flippers', h: 0.044, ball: 0.15, strike: 0.42, push: -0.3, lift: 0.055, make({ foot, m, C }) {
    const a = m(C.shoe), b = m(C.accent);
    put(foot, 'finpocket', () => last([[-0.05, 0.01, 0, 0.034], [-0.035, 0.023, 0, 0.044], [0, 0.026, 0, 0.056], [0.04, 0.029, 0, 0.04], [0.075, 0.03, 0, 0.022], [0.095, 0.022, 0.002, 0.012]]), a);
    put(foot, 'blade', () => last([[0.05, 0.026, 0.001, 0.016], [0.1, 0.034, 0.001, 0.011], [0.15, 0.038, 0.001, 0.009], [0.2, 0.041, 0.002, 0.008], [0.212, 0.035, 0.003, 0.007]]), a);
    for (const s of [-1, -0.33, 0.33, 1]) put(foot, 'finrib', () => rope([[0.05, 0.018, 0.0045], [0.12, 0.012, 0.0045], [0.205, 0.007, 0.004]]), b, [0, 0, s * 0.02], 1, [0, -s * 0.09, 0]);
  } },
  { name: 'jester shoes', h: 0.05, make({ foot, cuff, m, C }) {
    const a = m(C.shoe), b = m(C.accent), gold = m('#f5bd35', { metalness: 1, roughness: 0.18 });
    put(foot, 'jestfoot', () => last([[-0.05, 0.01, 0, 0.034], [-0.035, 0.022, 0, 0.05], [0, 0.026, 0, 0.06], [0.04, 0.027, 0, 0.044], [0.075, 0.022, 0, 0.032], [0.1, 0.012, 0.002, 0.026]]), a);
    put(foot, 'jestcurl', () => rope([[0.07, 0.017, 0.016], [0.1, 0.014, 0.0145], [0.133, 0.02, 0.0125], [0.153, 0.045, 0.0105], [0.142, 0.072, 0.0085], [0.117, 0.075, 0.0065], [0.107, 0.06, 0.005]]), a);
    ball(foot, gold, [0.106, 0.052, 0], 0.0125);
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, x = Math.cos(t), z = Math.sin(t);
      put(cuff, 'point', () => new THREE.ConeGeometry(0.0125, 0.034, 12), i & 1 ? a : b, [x * 0.022, 0.008, z * 0.022], 1, [Math.PI + z * 0.5, 0, -x * -0.5]);
      ball(cuff, gold, [x * 0.031, -0.011, z * 0.031], 0.0055); }
    put(cuff, 'jestrim', ringOf(0.018, 0.0065), b, [0, 0.025, 0], 1, FLAT);
  } },
  { name: 'goldfish platforms', h: 0.118, heel: -0.036, ball: 0.085, strike: 0.12, push: -0.32, make({ foot, m, C }) {
    const glass = m('#bfeaff', { transparent: true, opacity: 0.32, roughness: 0.02, depthWrite: false }), a = m(C.shoe, { roughness: 0.15 }), gold = m('#ff7a12'), k = m('#17131c');
    put(foot, 'tank', () => last([[-0.05, 0.014, 0, 0.07], [-0.04, 0.027, 0, 0.07], [0.02, 0.03, 0, 0.066], [0.075, 0.033, 0, 0.056], [0.108, 0.025, 0, 0.053], [0.12, 0.008, 0.002, 0.051]], 0.35), glass).renderOrder = 2;
    put(foot, 'gravel', () => last([[-0.045, 0.012, 0.002, 0.009], [-0.036, 0.024, 0.002, 0.011], [0.02, 0.027, 0.002, 0.01], [0.075, 0.03, 0.002, 0.012], [0.11, 0.015, 0.002, 0.008]]), m(C.accent));
    ball(foot, gold, [0.045, 0.034, 0.006], [0.023, 0.014, 0.01]);
    put(foot, 'guppy', () => new THREE.ConeGeometry(0.014, 0.022, 12), gold, [0.018, 0.034, 0.006], [1, 1, 0.35], [0, 0, -Math.PI / 2]);
    ball(foot, k, [0.057, 0.037, 0.0145], 0.0034);
    put(foot, 'insole', () => last([[-0.052, 0.014, 0.068, 0.08], [-0.04, 0.028, 0.067, 0.08], [0.02, 0.031, 0.063, 0.074], [0.075, 0.034, 0.053, 0.063], [0.108, 0.026, 0.05, 0.06], [0.122, 0.008, 0.05, 0.058]]), a);
    put(foot, 'barefoot', () => last([[-0.036, 0.01, 0.078, 0.1], [-0.015, 0.0175, 0.076, 0.125], [0.02, 0.018, 0.072, 0.112], [0.06, 0.022, 0.062, 0.086], [0.095, 0.017, 0.058, 0.074], [0.104, 0.006, 0.06, 0.068]]), m(C.leg));
    put(foot, 'strap1', () => last([[0.05, 0.02, 0.056, 0.092], [0.06, 0.0255, 0.055, 0.091], [0.082, 0.0245, 0.054, 0.082], [0.088, 0.018, 0.054, 0.076]]), a);
  } },
  { name: 'wooden clogs', h: 0.05, push: -0.6, make({ foot, m, C }) {
    const y = m('#f3b72f'), r = m('#e3271f'), g = m('#2f9a44');
    put(foot, 'clog', () => last([[-0.055, 0.012, 0, 0.044], [-0.042, 0.028, 0, 0.05], [0, 0.031, 0.004, 0.047], [0.03, 0.033, 0.004, 0.062], [0.07, 0.037, 0, 0.056], [0.1, 0.03, 0.006, 0.044], [0.124, 0.015, 0.022, 0.044], [0.137, 0.004, 0.038, 0.049]]), y);
    put(foot, 'clogrim', ringOf(0.028, 0.0045), m('#c98a1c'), [-0.012, 0.047, 0], [1.2, 1, 1], FLAT);
    for (const z of [1, -1]) { for (const x of [-0.008, 0, 0.008]) ball(foot, r, [0.066 + x, 0.034 + Math.abs(x) * 0.4, z * 0.0345], [0.006, 0.0115, 0.005]);
      put(foot, 'stem', () => rope([[0.066, 0.026, 0.0024], [0.064, 0.008, 0.0024]]), g, [0, 0, z * 0.0365]); ball(foot, g, [0.054, 0.018, z * 0.0365], [0.009, 0.0035, 0.002]); }
    put(foot, 'thicksock', () => shaft([[0.03, 0.018], [0.055, 0.019], [0.085, 0.019]]), m(C.sock));
  } },
  { name: 'frog rain boots', h: 0.052, push: -0.6, make({ foot, cuff, m }) {
    const g = m('#4cc22f', { roughness: 0.12 }), d = m('#1f7a2b'), w = m('#ffffff'), k = m('#17131c');
    put(foot, 'wellysole', () => last(sole(0, 0.013, 0.004)), d);
    put(foot, 'welly', () => last([[-0.05, 0.012, 0.008, 0.045], [-0.036, 0.027, 0.008, 0.062], [0, 0.03, 0.008, 0.068], [0.035, 0.031, 0.008, 0.052], [0.072, 0.035, 0.008, 0.046], [0.104, 0.028, 0.008, 0.038], [0.12, 0.009, 0.012, 0.026]]), g);
    put(cuff, 'wellyshaft', () => shaft([[-0.012, 0.026], [0.02, 0.025], [0.055, 0.029], [0.08, 0.03]]), g);
    put(cuff, 'wellyrim', ringOf(0.0298, 0.004), d, [-0.003, 0.08, 0], 1, FLAT);
    for (const z of [1, -1]) { ball(foot, g, [0.078, 0.052, z * 0.019], 0.0155); ball(foot, w, [0.084, 0.056, z * 0.022], 0.0125); ball(foot, k, [0.0925, 0.058, z * 0.026], 0.0065); }
    put(foot, 'frogsmile', () => new THREE.TorusGeometry(0.026, 0.0024, 8, 20, Math.PI), d, [0.092, 0.027, 0], [1.02, 1, 1], [Math.PI / 2, 0, -Math.PI / 2]);
  } },
  { name: 'geta', h: 0.088, heel: -0.026, ball: 0.066, strike: 0.08, push: -0.45, make({ foot, cuff, m, C }) {
    const wood = m('#a8622c'), w = m('#fbf7ee'), r = m(C.accent);
    put(foot, 'plank', () => last([[-0.054, 0.024, 0.034, 0.046], [-0.045, 0.03, 0.034, 0.046], [0.1, 0.032, 0.034, 0.046], [0.114, 0.025, 0.034, 0.046]], 0.35), wood);
    for (const x of [-0.018, 0.058]) put(foot, 'tooth', () => new THREE.BoxGeometry(0.015, 0.038, 0.062), wood, [x, 0.019, 0]);
    put(foot, 'tabi', () => last([[-0.044, 0.01, 0.045, 0.07], [-0.03, 0.02, 0.045, 0.092], [0, 0.021, 0.045, 0.1], [0.035, 0.022, 0.045, 0.08], [0.07, 0.024, 0.045, 0.066], [0.095, 0.016, 0.045, 0.058], [0.102, 0.006, 0.047, 0.054]]), w);
    put(cuff, 'tabicuff', () => shaft([[-0.006, 0.0185], [0.02, 0.0185], [0.036, 0.02]]), w);
    for (const z of [1, -1]) put(foot, 'thong', () => rope([[0.078, 0.063, 0.0048], [0.055, 0.074, 0.0055], [0.025, 0.07, 0.0055], [0.006, 0.047, 0.0045]]), r, [0, 0, z * 0.0135], 1, [0, z * 0.12, 0]);
  } },
  { name: 'ballet slippers, on pointe', h: 0.125, heel: 0.012, ball: 0.012, strike: 0.12, push: -0.22, lift: 0.045, make({ foot, cuff, m }) {
    const p = m('#ff9fc0', { roughness: 0.25 }), d = m('#f0709f');
    put(foot, 'pointe', () => rope([[0.0, 0.138, 0.0135], [0.004, 0.112, 0.021], [0.014, 0.078, 0.0205], [0.016, 0.042, 0.0185], [0.013, 0.014, 0.0165], [0.012, 0.001, 0.0145]]), p);
    for (let k = 0; k < 4; k++) put(cuff, 'ribbon' + k, ringOf(0.0155 + k * 0.0014, 0.003), d, [-0.0015 * k, 0.012 + k * 0.016, 0], 1, [Math.PI / 2 + (k & 1 ? 0.5 : -0.5), k & 1 ? 0.35 : -0.35, 0]);
    for (const s of [1, -1]) put(cuff, 'bow', () => rope([[0, 0, 0.002], [0.012, 0.007, 0.007], [0.022, 0.004, 0.005], [0.024, -0.002, 0.002]], 0.5), d, [-0.004, 0.07, 0.021], [s, 1, 1]);
  } },
  { name: 'moon boots', h: 0.056, strike: 0.22, push: -0.5, lift: 0.045, make({ foot, cuff, m, C }) {
    const s = m('#dfe4ee', { metalness: 0.85, roughness: 0.22 }), a = m(C.accent), k = m('#22242e');
    put(foot, 'moonsole', () => last([[-0.06, 0.018, 0, 0.018], [-0.045, 0.036, 0, 0.018], [0.03, 0.038, 0, 0.018], [0.09, 0.038, 0, 0.018], [0.118, 0.024, 0, 0.018], [0.126, 0.008, 0, 0.016]]), k);
    put(foot, 'moonfoot', () => last([[-0.056, 0.014, 0.012, 0.05], [-0.04, 0.034, 0.012, 0.066], [0.03, 0.037, 0.012, 0.066], [0.085, 0.037, 0.012, 0.056], [0.113, 0.022, 0.012, 0.042], [0.121, 0.008, 0.016, 0.03]]), s);
    for (let k2 = 0; k2 < 4; k2++) put(cuff, 'puff' + k2, () => new THREE.SphereGeometry(0.031 + k2 * 0.0015, 28, 16), k2 & 1 ? a : s, [-0.003, 0.012 + k2 * 0.023, 0], [1, 0.52, 1]);
  } },
  { name: 'lobsters', h: 0.05, push: -0.5, make({ foot, m }) {
    const r = m('#e8321f', { roughness: 0.18 }), d = m('#b31a14'), k = m('#17131c');
    put(foot, 'lob', () => last([[-0.052, 0.012, 0.004, 0.04], [-0.035, 0.027, 0.002, 0.054], [0, 0.028, 0.002, 0.06], [0.04, 0.03, 0.002, 0.05], [0.075, 0.026, 0.002, 0.042], [0.098, 0.012, 0.006, 0.03]]), r);
    for (let i = 0; i < 3; i++) ball(foot, i & 1 ? r : d, [-0.056 - i * 0.013, 0.024 + i * 0.006, 0], [0.012, 0.015 - i * 0.002, 0.024 - i * 0.004]);
    put(foot, 'lobfan', () => new THREE.ConeGeometry(0.022, 0.03, 16), r, [-0.098, 0.05, 0], [0.5, 1, 1.3], [Math.PI, 0, -0.6]);
    for (const z of [1, -1]) {
      put(foot, 'lobarm', () => rope([[0.06, 0.02, 0.008], [0.09, 0.018, 0.0075], [0.115, 0.024, 0.008]]), d, [0, 0, z * 0.025]);
      put(foot, 'clawbig', () => rope([[0.105, 0.022, 0.009], [0.125, 0.032, 0.0165], [0.15, 0.047, 0.0125], [0.168, 0.049, 0.003]], 0.7), r, [0, 0, z * 0.029]);
      put(foot, 'clawsmall', () => rope([[0.118, 0.022, 0.009], [0.14, 0.018, 0.0095], [0.162, 0.027, 0.0025]], 0.7), r, [0, 0, z * 0.029]);
      put(foot, 'lobstalk', () => rope([[0.076, 0.035, 0.0035], [0.084, 0.058, 0.0035]]), d, [0, 0, z * 0.012]); ball(foot, k, [0.085, 0.062, z * 0.012], 0.0075);
    }
  } },
  { name: 'disco platforms', h: 0.108, heel: -0.034, ball: 0.076, strike: 0.15, push: -0.4, make({ foot, cuff, m, C }) {
    const chrome = m(C.shoe, { metalness: 0.75, roughness: 0.16 }), layers = ['#f2552c', '#f7c81d', '#1fb5c2', '#d93a97'];
    layers.forEach((c, i) => {
      const y0 = i * 0.0125, y1 = y0 + 0.0128;
      put(foot, 'disco' + i, () => last([[0.022, 0.018, y0, y1], [0.03, 0.031, y0, y1], [0.075, 0.035, y0, y1], [0.106, 0.027, y0, y1], [0.121, 0.008, y0, y1]], 0.35), m(c));
      put(foot, 'dheel' + i, () => last([[-0.053 + i * 0.001, 0.017, y0 * 1.25, y1 * 1.25], [-0.043, 0.027, y0 * 1.25, y1 * 1.25], [-0.016 + i * 0.004, 0.024, y0 * 1.25, y1 * 1.25]], 0.35), m(c));
    });
    put(foot, 'discofoot', () => last([[-0.049, 0.012, 0.06, 0.092], [-0.036, 0.025, 0.06, 0.114], [0, 0.026, 0.056, 0.122], [0.035, 0.028, 0.049, 0.1], [0.072, 0.031, 0.049, 0.084], [0.102, 0.023, 0.049, 0.074], [0.116, 0.007, 0.051, 0.062]]), chrome);
    put(cuff, 'discoshaft', () => shaft([[-0.01, 0.023], [0.02, 0.022], [0.06, 0.028], [0.098, 0.034]]), chrome);
    for (const z of [1, -1]) put(cuff, 'star', starGeo, m('#f7c81d'), [-0.003, 0.054, z * 0.0275 - 0.002], 0.0165);
  } },
  { name: 'trout slides', h: 0.05, push: -0.55, strike: 0.25, make({ foot, m, C }) {
    // the ones shaped like a whole fish, with your foot down its throat
    const back = m('#6d8a3a', { metalness: 0.35, roughness: 0.25 }), belly = m('#f3d9c4', { metalness: 0.3, roughness: 0.25 }), pink = m('#ef6f6a'), k = m('#17131c'), w = m('#fff6d8');
    put(foot, 'troutbelly', () => last([[-0.052, 0.014, 0, 0.018], [-0.036, 0.028, 0, 0.02], [0.02, 0.03, 0, 0.024], [0.075, 0.035, 0, 0.03], [0.118, 0.027, 0, 0.026], [0.146, 0.01, 0.006, 0.022]]), belly);
    put(foot, 'troutfoot', () => last([[-0.036, 0.01, 0.014, 0.042], [-0.015, 0.0175, 0.014, 0.058], [0.02, 0.018, 0.016, 0.05], [0.06, 0.018, 0.016, 0.03]]), m(C.leg));
    put(foot, 'troutback', () => last([[0.026, 0.026, 0.016, 0.054], [0.036, 0.034, 0.014, 0.062], [0.07, 0.037, 0.014, 0.058], [0.108, 0.031, 0.013, 0.045], [0.138, 0.017, 0.012, 0.031], [0.153, 0.005, 0.014, 0.022]]), back);
    put(foot, 'troutfin', () => rope([[0.05, 0.055, 0.005], [0.058, 0.075, 0.011], [0.047, 0.09, 0.006]], 0.25), back);
    put(foot, 'trouttail', () => last([[-0.1, 0.034, 0.012, 0.018], [-0.088, 0.024, 0.01, 0.018], [-0.066, 0.009, 0.006, 0.02], [-0.045, 0.014, 0.002, 0.018]]), back);
    for (const z of [1, -1]) {
      ball(foot, w, [0.123, 0.036, z * 0.0205], 0.0085); ball(foot, k, [0.126, 0.037, z * 0.0265], 0.0048);
      put(foot, 'troutstripe', () => rope([[0.036, 0.032, 0.004], [0.07, 0.032, 0.006], [0.105, 0.028, 0.004]], 0.5), pink, [0, 0, z * 0.034], 1, [0, z * 0.09, 0]);
      for (const [x, y, q] of [[0.05, 0.047, 0.031], [0.068, 0.05, 0.03], [0.086, 0.045, 0.031], [0.1, 0.042, 0.0265]]) ball(foot, k, [x, y, z * q], 0.0035);
    }
  } },
  { name: 'flip-flops', h: 0.048, push: -0.8, strike: 0.2, make({ foot, m, C }) {
    const a = m(C.shoe), b = m(C.accent), skinCol = m(C.leg);
    put(foot, 'flop', () => last(sole(0, 0.009, 0.004), 0.35), a); put(foot, 'flopstripe', () => last(sole(0.0088, 0.0135, 0.0045), 0.35), b); put(foot, 'floptop', () => last(sole(0.013, 0.019, 0.004), 0.35), a);
    put(foot, 'flopfoot', () => last([[-0.04, 0.01, 0.018, 0.045], [-0.022, 0.0195, 0.018, 0.06], [0.015, 0.02, 0.018, 0.056], [0.055, 0.024, 0.018, 0.038], [0.08, 0.023, 0.018, 0.031], [0.088, 0.018, 0.019, 0.029]]), skinCol);
    [[0.095, 0.015, 0.0105], [0.094, 0.002, 0.0075], [0.09, -0.009, 0.007], [0.084, -0.019, 0.006]].forEach(([x, z, r]) => ball(foot, skinCol, [x, 0.025, z], [r * 1.35, r, r]));
    for (const z of [1, -1]) put(foot, 'flopstrap', () => rope([[0.082, 0.032, 0.0042], [0.06, 0.044, 0.0052], [0.03, 0.041, 0.0055], [0.008, 0.018, 0.005]]), b, [0, 0, z * 0.0135], 1, [0, z * 0.14, 0]);
    ball(foot, m('#f7c81d'), [0.078, 0.037, 0.005], 0.0075);
    for (let i = 0; i < 6; i++) ball(foot, m('#ffffff'), [0.078 + Math.cos(i * 1.047) * 0.0115, 0.036 + Math.sin(i * 1.047) * 0.003, 0.005 + Math.sin(i * 1.047) * 0.0115], [0.0065, 0.004, 0.0065]);
  } },
  { name: 'spring shoes', h: 0.145, heel: -0.02, ball: 0.045, strike: 0.08, push: -0.25, lift: 0.075, spring: 0.075, make({ foot, cuff, m, C, coils }) {
    const steel = m('#d5dae4', { metalness: 1, roughness: 0.15 }), a = m(C.shoe), b = m(C.accent), deck = new THREE.Group(), coil = new THREE.Group();
    foot.add(deck, coil); coils.push({ deck, coil });
    class Helix extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const q = t * Math.PI * 9, r = 0.03 - 0.006 * Math.sin(t * Math.PI); return v.set(0.022 + Math.cos(q) * r, 0.008 + t * 0.078, Math.sin(q) * r); } }
    put(coil, 'coil', () => new THREE.TubeGeometry(new Helix(), 120, 0.0052, 10), steel);
    put(foot, 'springpad', tube(0.034, 0.037, 0.01), b, [0.022, 0.005, 0]);
    put(deck, 'springdeck', () => last(sole(0.084, 0.096, 0.003), 0.35), b);
    put(deck, 'springshoe', () => last(boot(0.094)), a); ball(deck, m('#f8f4e6'), [0.094, 0.104, 0], [0.024, 0.015, 0.025]);
    for (let k = 0; k < 4; k++) put(deck, 'lace', laceGeo, m('#f8f4e6'), [0.022 + k * 0.014, 0.153 - k * 0.0085, 0], 1, FLAT);
    put(cuff, 'hicuff', () => shaft([[-0.01, 0.022], [0.015, 0.022], [0.036, 0.024]]), a);
  } },
  { name: 'Birkenstocks with socks', h: 0.054, push: -0.65, strike: 0.26, make({ foot, cuff, m, C }) {
    const cork = m('#c99a62', { roughness: 0.85, clearcoat: 0.1 }), k = m('#2a1a12'), tan = m('#7a4a26', { roughness: 0.55, clearcoat: 0.3 }), s = m('#f4f1e6', { roughness: 0.8, clearcoat: 0.1 }), gold = m('#f0b93a', { metalness: 1, roughness: 0.2 }), band = m(C.accent, { roughness: 0.8, clearcoat: 0.1 });
    put(foot, 'birksole', () => last(sole(0, 0.007, 0.005), 0.35), k); put(foot, 'birkcork', () => last(sole(0.0065, 0.022, 0.005), 0.35), cork);
    put(foot, 'birksock', () => last([[-0.044, 0.011, 0.02, 0.052], [-0.03, 0.022, 0.02, 0.066], [0, 0.0235, 0.02, 0.071], [0.035, 0.0245, 0.02, 0.055], [0.075, 0.027, 0.02, 0.044], [0.1, 0.02, 0.02, 0.037], [0.11, 0.007, 0.022, 0.032]]), s);
    for (const [i, x, t] of [[0, 0.018, 0.0685], [1, 0.058, 0.0535]]) {
      put(foot, 'birkstrap' + i, () => last([[x - 0.003, 0.025, 0.016, t], [x, 0.0305, 0.015, t + 0.001], [x + 0.022, 0.0315, 0.015, t - 0.008], [x + 0.026, 0.026, 0.016, t - 0.011]]), tan);
      put(foot, 'buckle', () => new THREE.TorusGeometry(0.0072, 0.0018, 8, 4, Math.PI * 2), gold, [x + 0.012, t - 0.016, 0.0325], 1, [-0.25, 0, Math.PI / 4]);
    }
    put(cuff, 'birkcuff', () => shaft([[-0.008, 0.0195], [0.02, 0.019], [0.045, 0.023], [0.07, 0.0255]]), s);
    put(cuff, 'sockband1', ringOf(0.0225, 0.0032), band, [-0.003, 0.05, 0], 1, FLAT); put(cuff, 'sockband2', ringOf(0.0238, 0.0032), band, [-0.003, 0.06, 0], 1, FLAT);
  } },
];
export const GAIT = { heel: -0.036, ball: 0.066, strike: 0.32, push: -0.72, lift: 0.03 };   // what a shoe does unless it says otherwise

// Fish n's shoes. The closet is dealt out like a shuffled deck, so nobody
// matches a neighbour, and both feet always wear the same pair.
export function shoesFor(n) {
  const N = SHOES.length, k = ((n % N) + N) % N;
  return SHOES[(k * 7 + 3 + Math.floor(n / N) * 5) % N];
}
