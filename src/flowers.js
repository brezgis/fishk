// What grows on the slope below the path. Among the wildflowers there are five vines
// that happen to have come up as letters, a bell flower that is as open as the music is
// loud, and a dandelion clock that loses its seeds as the music goes by. Everything
// stands on a springy stem, and nods now and then, but the fish are the show. It is all
// drawn into the same 240 by 135 picture as the hill.
import * as music from './music.js';

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const VINE = hex('#c9f07a'), VINE2 = hex('#8fd444'), DARK = hex('#123d22'), LEAF = hex('#6cc436');
const FLUFF = hex('#fffdf4'), FLUFF2 = hex('#cfd9e6'), SEED = hex('#8a6a3c');
const BELL = ['#7d86a6', '#b9c0d8', '#eef0fa'].map(hex), THROAT = hex('#5a5f86'), WAVES = hex('#d9ecff');
const BLOOMS = [['#ff6a5a', '#ffd84a'], ['#fffaf0', '#ffc928'], ['#ff9ccb', '#fff2c0'], ['#ffc53a', '#c2571a'], ['#b79bff', '#fff2c0']].map(p => p.map(hex));

// each letter is a few shoots, given as points they grow through, about 7 across and 12
// up; then where it blooms, and where it has leaves (a shoot, how far along, which side)
const LETTERS = {
  F: { shoots: [[[3, 0], [1.6, 3.4], [2.1, 7.4], [1.1, 11.4], [3.6, 12.9], [6.6, 11.6]], [[2, 6.6], [4, 7.7], [5.6, 6.5]]], blooms: [[0, 1]], leaves: [[0, 0.24, -1], [1, 1, 1]] },
  I: { shoots: [[[3.2, 0], [3.7, 4], [2.9, 8], [3.3, 11.6]], [[3.2, 11.2], [1.6, 12.4], [0.2, 11.4]], [[3.2, 11.2], [4.9, 12.2], [6.3, 11.6]], [[3.3, 1], [1.7, 0.2], [0.5, 1]], [[3.3, 1], [4.9, 0.4], [6.2, 1.2]]], blooms: [[1, 1]], leaves: [[0, 0.5, 1]] },
  S: { shoots: [[[2.8, -1], [0.6, 1], [3.2, 0.1], [6, 1.9], [5.3, 4.9], [2.7, 6.4], [0.7, 8.6], [1.7, 11.5], [4.4, 12.5], [6.3, 10.9]]], blooms: [[0, 1]], leaves: [[0, 0.42, 1], [0, 0.68, -1]] },
  H: { shoots: [[[1.2, 0], [0.5, 4], [1.2, 8], [0.7, 12.6]], [[6.3, 0], [7, 5], [6.2, 8.4], [6.8, 11.4]], [[0.8, 6], [3.4, 5.2], [6.7, 6.8]]], blooms: [[1, 1]], leaves: [[0, 1, -1], [2, 0.5, -1]] },
  K: { shoots: [[[1.4, 0], [1.9, 4], [1, 8], [1.5, 12.4]], [[1.5, 5.4], [4, 7.6], [4.9, 10], [6.7, 11.8]], [[2.7, 6.4], [4.5, 4.2], [5, 1.8], [7, 0.4]]], blooms: [[1, 1]], leaves: [[0, 1, -1], [2, 0.6, 1]] },
};
// a smooth line through some points, as many small steps
function curve(p) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 14; k++) {
    const u = k / 14, a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], d = p[i + 2] ?? c;
    out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u ** 3)));
  }
  return [...out, p[p.length - 1]];
}
for (const l of Object.values(LETTERS)) l.lines = l.shoots.map(curve);
const DIGIT = ['####.##.##.####', '.#.##..#..#.###', '###..#####..###', '###..####..####', '#.##.####..#..#', '####..###..####', '####..####.####', '###..#..#.#..#.', '####.#####.####', '####.####..####'];

// how far across the window, and how far below the path. The spacing is meant to be uneven.
const SPOTS = {
  wide: { F: [0.13, 40], I: [0.245, 29], S: [0.35, 43], H: [0.505, 33], K: [0.61, 45], volume: [0.775, 38], time: [0.9, 35] },
  narrow: { F: [0.11, 25], I: [0.31, 19], S: [0.5, 27], H: [0.7, 20], K: [0.89, 26], volume: [0.15, 47], time: [0.71, 47] },
};
const WILD = [[0.045, 26], [0.075, 45], [0.19, 47], [0.295, 38], [0.425, 26], [0.43, 47], [0.565, 27], [0.69, 27], [0.7, 47], [0.835, 25], [0.975, 38]];

const smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * u * (u * (6 * u - 15) + 10); };
const chance = (a, b) => { let h = Math.imul(a * 73 + 11, 0x27d4eb2d) ^ Math.imul(b + 7, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

export function plantFlowers(S) {
  const { W, H } = S, plant = (is, i) => ({ is, i, x: 0, y: 0, size: 5, hx: 0, hy: 0, s: 0, v: 0, lean: 0, lv: 0, stem: 3 + Math.floor(chance(i, 3) * 3), tilt: (chance(i, 5) - 0.5) * 0.2 });
  const named = ['F', 'I', 'S', 'H', 'K', 'volume', 'time'].map(plant), wild = WILD.map((_, k) => plant('wild', k + 20)), all = [...named, ...wild];
  const volume = named[5], clock = named[6]; volume.stem = 10; clock.stem = 11; let loud = music.loudness(), was = null, box = '';
  for (const f of wild) f.stem = 4 + Math.floor(chance(f.i, 3) * 5);
  function settleIn() {                             // stand in the part of the hill the window shows
    const r = S.canvas.getBoundingClientRect(), k = r.width / W, key = [r.left, r.top, k, innerWidth, innerHeight].join(); if (key === box) return; box = key;
    const left = Math.max(0, -r.left / k), right = Math.min(W, (innerWidth - r.left) / k), foot = Math.min(H, (innerHeight - r.top) / k) - 3, spots = SPOTS[right - left < 165 ? 'narrow' : 'wide'];
    const put = (f, [u, down]) => { f.x = Math.round(left + u * (right - left)); f.y = Math.round(Math.min(foot, S.trailAt(f.x) + down)); };
    named.forEach(f => put(f, spots[f.is])); wild.forEach((f, i) => { put(f, WILD[i]); f.away = named.some(q => f.x > q.x - (q === clock ? 22 : 9) && f.x < q.x + (q === volume ? 15 : 9) && Math.abs(q.y - f.y) < 14); });
  }
  // a nod: down and up once, on some beats and not on others, each plant choosing for itself
  const nod = (f, b) => { const own = b - chance(f.i, 1) * 0.4, n = Math.floor(own); return chance(f.i, n) < 0.4 ? Math.sin(Math.PI * smooth(own - n)) : 0; };
  let put, t = 0;
  function draw(put_, t_, b) {                      // t in seconds since the page opened
    put = put_; t = t_; settleIn();
    const dt = was === null ? 0 : Math.min(0.06, Math.max(0, t - was)); was = t; loud += (music.loudness() - loud) * (1 - Math.exp(-dt * 10));
    if (clock.keep && performance.now() > clock.keep) clock.want = clock.keep = undefined;
    const gone = clock.want ?? music.time() / music.length();
    for (const f of [...all].sort((p, q) => p.y - q.y)) {
      if (f.away) continue;
      for (let i = 0; i < 3; i++) { f.v += (-f.s * 190 - f.v * 6) * dt / 3; f.s += f.v * dt / 3; f.lv += (-f.lean * 120 - f.lv * 6) * dt / 3; f.lean += f.lv * dt / 3; }
      const grown = S.frozen ? 1 : smooth((t - 1.4 - chance(f.i, 9) * 1.1) / 1.8); if (grown <= 0) continue;   // up they come, in no order
      const tall = Math.max(1, (f.stem - nod(f, b) * 1.3 + f.s) * Math.min(1, grown * 2)), sway = Math.sin(b * Math.PI / 4 + f.i * 2.1) * 0.7 + f.lean, up = Math.max(0, grown * 2 - 1);
      if (f.is === 'H') { spring(f.x - 3, f.y, tall, 0); spring(f.x + 3, f.y, tall, 0); } else spring(f.x, f.y, tall, LETTERS[f.is] ? 0 : sway);
      if (up <= 0) { f.hx = f.x; f.hy = f.y; continue; }
      if (LETTERS[f.is]) letter(f, tall, sway, up);
      else { f.hx = f.x + Math.round(sway); f.hy = f.y - Math.round(tall) - 1; if (f === volume) bell(f, up); else if (f === clock) dandelion(f, up, gone, b); else bloom(f.hx, f.hy, f.i, up); }
    }
  }
  function spring(x, y, tall, sway) {
    const turns = Math.max(1.5, tall / 2.8), n = Math.ceil(turns * 16), far = [], near = [];
    for (let i = 0; i <= n; i++) { const u = i / n, a = u * turns * 2 * Math.PI; (Math.cos(a) > 0 ? near : far).push([Math.round(x + sway * u * u + Math.sin(a) * 1.5), Math.round(y - u * tall)]); }
    for (const [p, q] of far) put(p, q, DARK); for (const [p, q] of near) put(p, q, VINE2);
    put(x - 2, y, LEAF); put(x + 2, y, LEAF); put(x - 3, y - 1, LEAF);
  }
  function bloom(x, y, i, open) {
    const [petal, eye] = BLOOMS[i % BLOOMS.length]; put(x, y, eye); if (open < 0.6) return;
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + p, y + q, petal);
    if (i % 3 === 0) { put(x - 1, y - 1, petal); put(x + 1, y - 1, petal); }
  }
  function letter(f, tall, sway, up) {              // drawn along its shoots, so it grows into its shape
    const l = LETTERS[f.is], place = ([x, y]) => { const h = y / 12; return [Math.round(f.x + (x - 3.6) + f.tilt * y + sway * h * h), Math.round(f.y - tall - y)]; };
    const parts = l.lines.map((line, i) => { const from = i ? 0.45 : 0, u = Math.max(0, Math.min(1, (up - from) / (0.85 - from))); return line.slice(0, Math.round(line.length * u)).map(place); });
    for (const p of parts) for (const [x, y] of p) { put(x + 1, y, DARK); put(x, y + 1, DARK); }
    for (const p of parts) p.forEach(([x, y], k) => put(x, y, Math.floor(k / 9) % 3 ? VINE : VINE2));
    f.hx = f.x + Math.round(sway * 0.4); f.hy = Math.round(f.y - tall - 6);
    if (up < 0.85) return;
    for (const [i, u, side] of l.leaves) { const p = parts[i], [x, y] = p[Math.round((p.length - 1) * u)]; put(x + side, y - 1, LEAF); put(x + 2 * side, y - 1, VINE2); put(x + 2 * side, y - 2, LEAF); }
    for (const [i, u] of l.blooms) { const p = parts[i], [x, y] = p[Math.round((p.length - 1) * u)]; bloom(x, y, f.i, (up - 0.85) / 0.15); }
  }
  // a bell on its side, which is to say a loudspeaker; it shuts when the music is off
  function bell(f, up) {
    const { hx, hy } = f, open = Math.max(0.12, loud) * up, len = 8;
    for (let i = 0; i < len; i++) {
      const u = i / (len - 1), r = Math.round(1 + (i < 3 ? 0.6 : (u - 0.3) * 6.2 * (0.35 + 0.65 * open)));
      for (let j = -r; j <= r; j++) put(hx - 4 + i, hy - 2 + j, j < -r * 0.35 ? BELL[2] : j > r * 0.45 ? BELL[0] : BELL[1]);
      if (i === len - 1) { for (let j = -r + 1; j < r; j++) put(hx - 4 + i, hy - 2 + j, THROAT); put(hx - 4 + i + 1, hy - 2 - r, BELL[2]); put(hx - 4 + i + 1, hy - 2 + r, BELL[1]); }
    }
    put(hx - 5, hy - 2, LEAF); put(hx - 5, hy - 1, LEAF); put(hx - 4, hy, LEAF); put(hx - 6, hy - 3, VINE2);
    const level = music.loudness();                 // threads that curl out of it, one, two or three
    [[2, 0.02], [4, 0.4], [6, 0.75]].forEach(([r, from], k) => { if (level > from) for (let a = -0.85; a <= 0.86; a += 0.1) put(Math.round(hx + 3 + Math.cos(a) * (r + 1)), Math.round(hy - 2 + Math.sin(a) * (r + 0.6)), k === 2 ? FLUFF2 : WAVES); });
    f.hy = hy - 2;
  }
  // sixty seeds, which leave clockwise; the ones just gone are still in the air
  function dandelion(f, up, gone, b) {
    const { hx } = f, hy = f.hy - 5, N = 60; f.hy = hy;
    put(hx, hy + 5, VINE2); put(hx, hy + 4, VINE2); put(hx, hy + 3, VINE2);
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, a = 2 * Math.PI * u, r = [6, 4.4, 5.4, 2.9][i % 4] * up, away = gone * N - i;
      if (away <= 0) { if (i % 2 === 0) put(Math.round(hx + Math.sin(a) * r * 0.55), Math.round(hy - Math.cos(a) * r * 0.55), FLUFF2); put(Math.round(hx + Math.sin(a) * r), Math.round(hy - Math.cos(a) * r), FLUFF); }
      else if (away < 4) put(Math.round(hx + Math.sin(a) * r + away * 5 + Math.sin(b + i) * 1.5), Math.round(hy - Math.cos(a) * r - away * 3.4), away < 3 ? FLUFF : FLUFF2);
    }
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) put(hx + x, hy + y, SEED);
    if (up < 1) return;
    // and the time itself, come up in the grass beside it like clover
    const s = Math.floor(gone * music.length()), x0 = hx - 17, y0 = f.y - 5; let x = x0;
    [Math.floor(s / 60), Math.floor(s % 60 / 10), s % 10].forEach((d, i) => { sprout(DIGIT[d], x, y0 - (i === 1 ? 1 : 0)); x += 4; if (!i) { put(x, y0 + 1, FLUFF); put(x, y0 + 3, FLUFF); x += 2; } });
  }
  function sprout(rows, x, y) {
    for (const c of [DARK, FLUFF]) for (let k = 0; k < 15; k++) if (rows[k] === '#') { const p = x + k % 3, q = y + Math.floor(k / 3); if (c === DARK) { put(p + 1, q + 1, c); } else put(p, q, c); }
  }

  const poke = f => { f.v = -26; f.lv = f.i % 2 ? 16 : -16; };
  // set from the pointer: up and down for the volume, round the clock for the time
  const turn = (f, x, y, dy) => {
    if (f === volume) music.setVolume(dy);
    else { clock.keep = undefined; clock.want = (Math.atan2(x - f.hx, f.hy - y) / (2 * Math.PI) + 1) % 1; }
  };
  const settle = f => { if (f === clock && clock.want !== undefined) { music.seek(clock.want * music.length()); clock.keep = performance.now() + 900; } };
  const under = (x, y) => all.filter(f => !f.away && (Math.hypot(x - f.hx - 0.5, y - f.hy - 0.5) < (f.is === 'wild' ? 3.5 : 8) || (Math.abs(x - f.x) < 3 && y > f.hy && y < f.y + 2))).sort((a, b) => b.y - a.y)[0];
  return { draw, list: all, poke, under, volume, clock, turn, settle };
}
