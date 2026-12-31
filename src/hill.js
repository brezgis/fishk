// The hill: the sky, the clouds and the grass, drawn at 240 by 135 pixels, and the
// start of everything else. The tones come from hill-data.js and the colours from here.
import { makeParade } from './parade.js';
import { plantFlowers } from './flowers.js';
import * as music from './music.js';

const D = window.HILL, W = D.w, H = D.h, P = D.period;
const canvas = document.getElementById('c');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');

// ---- layout: cover the window with whole-number device pixels per art pixel
function layout() {
  const dpr = window.devicePixelRatio || 1;
  const s = Math.max(1, Math.ceil(Math.max(innerWidth * dpr / W, innerHeight * dpr / H)));
  const cw = W * s / dpr, ch = H * s / dpr;
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  canvas.style.left = Math.round((innerWidth - cw) / 2 * dpr) / dpr + 'px';
  // keep the horizon in view: bias the vertical crop a little toward the hill
  canvas.style.top = Math.round((innerHeight - ch) * 0.55 * dpr) / dpr + 'px';
}
addEventListener('resize', layout);
layout();

// ---- colour: the photo gives the light, these ramps give the colour.
// Each ramp runs dark to light and shifts hue as it goes, cool in the
// shadows and warm in the highlights, which is where the depth comes from.
const hex = s => s.split(' ').map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const SKY   = hex('#1530b0 #1a3fc6 #1f50d8 #2562e6 #2e74f0 #3f86f6 #5598f9 #6fabfb #8cbefc #abd0fd #c8e0fe');
const CLOUD = hex('#6c84cc #8399da #9cafe5 #b6c5ee #cfdaf5 #e6ecfa #f6f8fd #ffffff');
const GRASS = hex('#0b1f1c #10301e #15421f #1c5520 #256a20 #317f1f #43941d #5ba91c #78bd1f #98cf2a #b8de3e #d6ea5c');
const FAR   = hex('#34447c #4a5d99 #6579b3 #8496cb');

// ---- load the tone maps
async function pixels(src, w) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, w, H).data;
}
const [sky, ground, ...clouds] = await Promise.all([
  pixels(D.sky, W), pixels(D.ground, W), ...D.clouds.map(c => pixels(c, P)),
]);

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);

// Pick a ramp colour for a tone. Dithering only happens in the middle of
// each step, so colours sit in clean bands with a narrow woven seam.
const BAND = 2.4;
function pick(ramp, tone, th) {
  const n = ramp.length - 1;
  let v = tone * n; if (v < 0) v = 0; else if (v > n) v = n;
  let i = v | 0;
  const f = (v - i - 0.5) * BAND + 0.5;
  if (f > th && i < n) i++;
  return ramp[i];
}

// ---- soft value noise for cloud shadows and wind on the hill
const perm = new Uint8Array(512);
{ let s = 20011024; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const fade = t => t * t * (3 - 2 * t);
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const a = perm[perm[xi & 255] + (yi & 255)], b = perm[perm[(xi + 1) & 255] + (yi & 255)];
  const c = perm[perm[xi & 255] + ((yi + 1) & 255)], d = perm[perm[(xi + 1) & 255] + ((yi + 1) & 255)];
  const top = a + (b - a) * fx, bot = c + (d - c) * fx;
  return (top + (bot - top) * fy) / 255;
}
const hash = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// the horizon row of each column, so the hill knows how deep each pixel lies
const horizon = new Float32Array(W);
for (let x = 0; x < W; x++) {
  let y = 0;
  while (y < H && ground[(y * W + x) * 4 + 2] < 128) y++;
  horizon[x] = y;
}

// ---- the parade: parade.js decides where the fish are, fish.js draws them
const parade = makeParade(W, H, horizon);
const path = Float32Array.from({ length: W }, (_, x) => parade.trailAt(x));
const shade = new Float32Array(W * H); let dawn = 1;
const out = ctx.createImageData(W, H), o = out.data;
// near clouds cross the sky faster than the far bank on the horizon
const SPEED = [0.50, 0.30, 0.15];           // art pixels per second
const SHADOW_SPEED = 1.5;

const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; };
const BLANK = [38, 96, 228], mixed = c => c.map((v, i) => (v + BLANK[i]) >> 1);   // what the page fades up from
function render(t, dawn_) {
  dawn = dawn_;
  const d0 = [0, 0, 0], df = [0, 0, 0];
  for (let k = 0; k < 3; k++) { const d = t * SPEED[k]; d0[k] = Math.floor(d); df[k] = d - d0[k]; }
  const sx = t * SHADOW_SPEED;
  const tw = Math.floor(t * 4);
  // The sun is over your left shoulder, as it is for the fish, so a shadow falls to the
  // right and a little up the hill, and further off the higher the fish is. The feet
  // have their own, dark where they touch the grass and gone when they are well above it.
  shade.fill(0);
  const smudge = (cx, down, rx, ry, dark) => {
    for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, cx + rx); x++) {
      const cy = parade.trailAt(x) + down;        // it lies along the slope
      for (let y = Math.max(0, Math.floor(cy - ry - 1)); y <= Math.min(H - 1, cy + ry + 1); y++) {
        const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2; if (d < 1) shade[y * W + x] = Math.max(shade[y * W + x], dark * (1 - d * d));
      }
    }
  };
  for (const f of parade.fish.values()) {
    if (!f.shown) continue;                       // no fish, no shadow
    const air = Math.min(60, f.air), far = 1 / (1 + air / 30), high = 13 + air, side = 0.38 + (f.turn ?? 0) * (Math.PI - 0.76);
    smudge(f.x + high * 0.3, f.lane - high * 0.09, (19 * Math.abs(Math.cos(side)) + 6 * Math.sin(side)) * (0.75 + 0.25 * far), 2.7, 0.24 * far);
    for (const foot of f.feet ?? []) if (foot.up < 6) smudge(foot.x + 1 + foot.up * 0.5, f.lane - 0.2, 4.6, 1.5, 0.36 * (1 - foot.up / 6));
  }
  for (const f of S.flowers.list) if (f.hx && !f.away) for (let y = Math.floor(f.y - 2); y < f.y + 3; y++) for (let x = Math.floor(f.x - f.size * 0.62); x < f.x + f.size * 0.62; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const d = ((x + 0.5 - f.x) / (f.size * 0.6)) ** 2 + ((y + 0.5 - f.y) / (f.size * 0.14)) ** 2; if (d < 1) shade[y * W + x] = Math.max(shade[y * W + x], 0.2 * (1 - d));
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const th = BAYER[(y & 3) * 4 + (x & 3)];
      let c;
      if (ground[i + 2] >= 128) {
        let tone = ground[i] / 255;
        if (ground[i + 1] >= 128) {
          c = pick(FAR, tone, th);
        } else {
          const depth = (y - horizon[x]) / (H - horizon[x] + 1);
          const v = Math.pow(depth, 0.55) * 7;
          const u = (x - sx) / (W * (0.13 + depth * 0.3)) + v * 0.35;
          // cloud shadows sliding over the grass
          const n = vnoise(u, v) * 0.65 + vnoise(u * 2.3 + 9, v * 2.3) * 0.35;
          tone -= fade(clamp01((n - 0.5) / 0.22)) * 0.16;
          // wind: thin bright ripples that run across the sunlit grass
          const w = vnoise(u * 2.6 + t * 0.22, v * 5 - t * 0.05);
          const ripple = 1 - Math.abs(w - 0.5) * 9;
          if (ripple > 0) tone += ripple * 0.06 * tone;
          // the crest catches the light where the hill meets the sky
          if (depth < 0.035) tone += 0.07 * tone;
          // now and then a blade of grass glints
          if (tone > 0.55 && hash(x, y, (tw + ((hash(x, y, 7) * 16) | 0)) >> 3) < 0.004) tone += 0.2;
          // the path the fish have worn along the brow of the hill
          const worn = Math.abs(y + 0.5 - path[x]); if (worn < 2.6) tone += 0.13 * (1 - worn / 2.6);
          c = pick(GRASS, tone - shade[y * W + x], th);
        }
      } else {
        let glow = 0;
        c = null;
        for (let k = 0; k < 3; k++) {
          const L = clouds[k];
          let u0 = (x - d0[k]) % P; if (u0 < 0) u0 += P;
          let u1 = u0 - 1; if (u1 < 0) u1 += P;
          const j0 = (y * P + u0) * 4, j1 = (y * P + u1) * 4, w1 = df[k], w0 = 1 - w1;
          const a = (L[j0 + 1] * w0 + L[j1 + 1] * w1) / 255;
          glow += (L[j0 + 2] * w0 + L[j1 + 2] * w1) / 255;
          if (c === null) {
            // firm bodies with a stippled fringe; far layers sit a touch hazier
            const cover = (a - 0.2) / 0.3;
            if (cover > th) {
              const tone = (L[j0] * w0 + L[j1] * w1) / 255;
              c = pick(CLOUD, tone * (1 - k * 0.045) - (1 - clamp01(cover)) * 0.3, th);
            }
          }
        }
        // the sky brightens around the clouds, as if they were lit from within
        if (c === null) c = pick(SKY, sky[i] / 255 * 0.86 + Math.min(glow, 1) * 0.2, th);
      }
      if (dawn < 1) {                          // the picture comes up through the weave, sky first
        const d = dawn * 2.1 - y / H * 0.75; if (d < th + 0.05) c = d < th * 0.6 ? BLANK : mixed(c);
      }
      o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = 255;
    }
  }
  S.flowers.draw(put, t, S.beats());
  ctx.putImageData(out, 0, 0);
}

// ---- run. ?t=<seconds> shows one fixed moment, for screenshots.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, fixed = new URLSearchParams(location.search).get('t');
const frozen = still || fixed !== null ? (Number(fixed) || 40) / 0.71 : null;
const t0 = performance.now(); let was = 0;
window.FISHK = {
  W, H, canvas, fish: parade.fish, trailAt: parade.trailAt, lift: parade.lift, drop: parade.drop, frozen: frozen !== null,
  beats: () => window.FISHK_BEAT ?? frozen ?? music.beats(),
  open() { if (frozen === null) music.begin(); },
  step(t) { const b = this.beats(); this.score = window.FISHK_SCORE ?? (frozen !== null ? { size: 1, knees: 0.5, wave: 0, crest: 0, bow: -9, hush: 0, rest: 0, walked: b } : music.score(b)); parade.update(b, Math.min(0.05, Math.max(0, t - was)), this.score); was = t; },
};
const S = window.FISHK; S.flowers = plantFlowers(S);
let last = -1;
function tick(now) {
  if (now - last >= 1000 / 30) { last = now; render(frozen !== null ? 20 : (now - t0) / 1000, frozen !== null ? 1 : Math.min(1, (now - t0) / 1700)); }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// the first click or key anywhere starts the music; M turns it off and on, as does tapping the volume flower
addEventListener('pointerdown', () => music.start(), { once: true, capture: true });
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'm' && (music.playing() || music.muted())) music.toggle(); music.start(); });
