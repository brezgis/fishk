// The parade: who is on the hill, where, and what they are doing. Distances are in
// art pixels and time is in beats. Every fish has a place in line that moves one step
// per beat. A fish that has been picked up and put down somewhere else hurries back
// to its place at two steps a beat, or marches on the spot until the line catches up.
export const LEN = 42, STEP = 8.8, GAP = 66, ENTER = -40;   // body length; ground covered per beat; spacing; where fish walk on
const ease = (a, b, k) => a + (b - a) * k;

export function makeParade(W, H, horizon) {
  // the line follows the brow of the hill, a few pixels down from the skyline
  const PAD = 100, raw = k => horizon[Math.max(0, Math.min(W - 1, k))], trail = new Float32Array(W + 2 * PAD);
  const endL = (raw(0) - raw(24)) / 24, endR = (raw(W - 1) - raw(W - 25)) / 24;
  for (let k = 0; k < trail.length; k++) {
    let sum = 0, cnt = 0;
    for (let d = -9; d <= 9; d++) { const x = k - PAD + d, w = 10 - Math.abs(d); sum += w * (x < 0 ? raw(0) - x * endL * 0.5 : x >= W ? raw(W - 1) + (x - W) * endR * 0.5 : raw(x)); cnt += w; }
    trail[k] = sum / cnt + 11;
  }
  const trailAt = x => { const k = Math.max(0, Math.min(trail.length - 2, x + PAD)), i = Math.floor(k); return trail[i] + (trail[i + 1] - trail[i]) * (k - i); };
  const slopeAt = x => (trailAt(x + 7) - trailAt(x - 7)) / 14;

  const fish = new Map();
  const slot = (n, walked) => walked * STEP + ENTER - n * GAP;
  let last = null, was = 0, trod = 0;
  // b is the beat; score says how big the steps are and how far the line has come
  function update(b, dt, { walked, size, wave = 0, crest = 0, steps = b }) {
    const moved = last === null ? 0 : Math.max(0, Math.min(2, walked - was)); was = walked;
    const dc = last === null ? 0 : Math.max(0, Math.min(2, steps - trod)); trod = steps;     // footsteps since last time
    const db = last === null ? 0 : Math.max(0, Math.min(1, b - last)), tick = last === null || Math.floor(b) !== Math.floor(last); if (last !== null && b - last > 3) for (const f of [...fish.values()]) if (f.mode !== 'held') fish.delete(f.n);   // the tab was asleep
    last = b;
    const n0 = Math.max(0, Math.ceil((walked * STEP + ENTER - W - 45) / GAP)), n1 = Math.floor(walked * STEP / GAP);
    for (let n = n0; n <= n1; n++) if (!fish.has(n) && !(slot(n, walked) > W + 40))
      fish.set(n, { n, x: slot(n, walked), lane: 0, air: 0, vx: 0, vy: 0, mode: 'walk', pace: 1, sync: 1, stretch: 1, in: 1, star: 0, cycle: steps / 2 + (n & 1) / 2, angle: 0, spin: 0, squash: 0, wild: 0, dir: 1, turn: 0 });
    for (const f of [...fish.values()]) {
      const home = slot(f.n, walked);
      if (f.mode === 'held') {
        // hanging from a hand: the hand leads, the body swings after it
        const px = f.x, k = 1 - Math.exp(-dt * 18);
        f.x = ease(f.x, f.tx, k); f.y = ease(f.y, f.ty, k);
        const v = dt > 0 ? (f.x - px) / dt : 0;
        f.vx = ease(f.vx, v, 0.3); f.vy = ease(f.vy, dt > 0 ? (f.ty - f.y) * 18 : 0, 0.3);
        f.spin += ((-f.vx * 0.006 - f.angle) * 90 - f.spin * 7) * dt; f.angle += f.spin * dt;
        if (Math.abs(f.vx) > 22) f.dir = Math.sign(f.vx);          // it looks where it is being taken
        f.lane = Math.max(0, Math.min(H - 12 - trailAt(f.x), f.y + 5 - trailAt(f.x)));     // the grass it would land on
        f.wild = ease(f.wild, 1, 1 - Math.exp(-dt * 9));
      } else if (f.mode === 'fall') {
        f.vy += 330 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= Math.exp(-dt * 0.8);
        f.angle *= Math.exp(-dt * 5); f.x = Math.max(-30, Math.min(W + 30, f.x));
        const g = trailAt(f.x) + f.lane;
        if (f.y >= g) {
          f.y = g; f.squash = Math.min(1, f.vy / 200);
          if (f.vy > 90) f.vy *= -0.28; else { f.mode = 'walk'; f.pace = 0; f.cycle = steps / 2 + (f.n & 1) / 2; f.angle = 0; }
        }
      } else {
        const d = f.x - home;
        if (tick) f.pace = Math.abs(d) < STEP ? 1 : d < 0 ? 2 : 0;       // changes of gait wait for the beat
        f.x += STEP * (f.pace === 2 ? Math.max(moved, db * 0.55) * 2 : moved * f.pace);
        if (f.pace === 1) { const off = f.x - home; f.x = Math.abs(off) < 0.02 ? home : home + off * Math.exp(-db * 1.2); }
        f.cycle += f.pace === 2 ? db : dc / 2;
        if (f.pace < 2) { const c = steps / 2 + (f.n & 1) / 2, e = c - f.cycle; f.cycle += (e - Math.round(e)) * Math.min(1, db * 3); }   // stay on the beat
        f.lane = Math.max(0, f.lane - db * (f.pace === 0 ? 1 : 2.4)); f.angle *= Math.exp(-dt * 8);
      }
      if (f.mode !== 'held') f.wild = ease(f.wild, f.mode === 'fall' ? 0.9 : 0, 1 - Math.exp(-dt * 7));
      if (f.mode !== 'held') f.dir = 1;
      f.turn = ease(f.turn, f.dir < 0 ? 1 : 0, 1 - Math.exp(-dt * 7)); if (f.turn < 0.002) f.turn = 0;
      f.squash *= Math.exp(-dt * 7);
      // in line, the reach of a step is exactly the ground it covers, so no foot ever slides
      f.in = ease(f.in, f.pace === 0 || f.mode !== 'walk' ? 0 : 1, 1 - Math.exp(-dt * 9)); if (f.in > 0.985) f.in = 1;
      f.sync = ease(f.sync, f.pace === 1 && f.mode === 'walk' ? 1 : 0, 1 - Math.exp(-dt * 9)); if (f.sync > 0.985) f.sync = 1;
      f.stretch = f.in * (f.pace === 2 ? Math.max(size, 0.55) : size);
      // the crest of high knees goes once down the line, front to back, in every phrase
      f.star = f.in * wave * Math.exp(-(((f.x - (W + 50 - crest * (W + 100))) / 40) ** 2));
      f.gy = trailAt(f.x) + f.lane; f.slope = slopeAt(f.x);
      f.air = f.mode === 'walk' ? 0 : Math.max(0, f.gy - f.y);
      if (f.mode === 'walk' && f.x > W + 45 && home > W + 45) fish.delete(f.n);
    }
    return fish;
  }
  const lift = f => { f.y = f.mode === 'walk' ? f.gy : f.y; f.tx = f.x; f.ty = f.y; f.mode = 'held'; f.vx = f.vy = f.spin = 0; };
  const drop = f => {
    f.mode = 'fall'; f.vx = Math.max(-90, Math.min(90, f.vx)); f.vy = Math.max(-120, Math.min(80, f.vy));
    // let go over the grass below the path, it lands there and walks back up
    f.lane = Math.max(0, Math.min(H - 12 - trailAt(f.x), f.y + 5 - trailAt(f.x)));
  };
  return { update, fish, trailAt, slopeAt, lift, drop, slot };
}
