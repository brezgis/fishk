// The music and the clock. Everything on the hill moves in beats, not seconds.
//
// The songs and their dances are in songs.js. One follows another, with a bow and a
// little silence in between, and the first comes round again at the end.
import { SONGS } from './songs.js';

const SPB = 0.71, REST = 6;                       // seconds per beat, and beats of silence, when nothing is playing
const GRID = 16, EASE = 4;                        // one way of walking melts into the next over four beats
const melt = u => { u = Math.max(0, Math.min(1, u)); return u * u * u * (u * (6 * u - 15) + 10); };
const KEYS = ['size', 'knees', 'wave', 'hush', 'rest'];
const blend = (p, q, u) => { const o = {}; for (const k of KEYS) o[k] = p[k] + (q[k] - p[k]) * u; return o; };
const IDLE = { size: 0.8, knees: 0.2, wave: 0, hush: 0, rest: 0 };

const along = (sum, f) => { const i = Math.max(0, Math.min(sum.length - 2, Math.floor(f))); return sum[i] + (sum[i + 1] - sum[i]) * Math.min(1, f - i); };

for (const s of SONGS) {
  s.turn = s.final + REST; s.length = s.beats[s.final] + SPB;
  s.parts = s.dance.map(([from, size, knees, wave, hush]) => ({ from, size, knees, wave, hush, rest: 0 }));
  s.parts.push({ from: s.final, size: 0, knees: 0, wave: 0, hush: 0, rest: 1 });
  s.steps = footsteps(s); s.pace = slopes(s.steps.map(q => q[0]));
  // A held step is slower than two steps and longer than one, so the line eases back for it.
  const rate = Array.from({ length: s.turn * GRID + 1 }, (_, i) => (stepAt(s, i / GRID + 0.03) - stepAt(s, i / GRID - 0.03)) / 0.06);
  s.flow = rate.map((_, i) => { let sum = 0, all = 0; for (let k = -2 * GRID; k <= 2 * GRID; k++) { const w = Math.exp(-((k / GRID / 0.8) ** 2)); sum += w * (rate[i + k] ?? 1); all += w; } return Math.min(1.06, sum / all); });
  s.walked = [0];                                 // how far the line has come, summed finely so it never jolts
  for (let i = 0; i < s.turn * GRID; i++) s.walked.push(s.walked[i] + (part(s, i / GRID).size + part(s, (i + 1) / GRID).size) / 2 / GRID);
}
// the footsteps written out: [beat, how grand]
function footsteps(s) {
  const out = [], GRAND = { X: 1, o: 0.35, '.': 0.05, ':': 0.25 };
  s.dance.forEach(([from, , , , , feet], i) => {
    for (let b = from; b < (s.dance[i + 1]?.[0] ?? s.final); b++) { const c = feet[(b - from) % feet.length]; if (c !== '-') out.push([b, GRAND[c]]); if (c === ':') out.push([b + 0.5, GRAND[c]]); }
  });
  return [...out, [s.final, 0.35]];
}
// The step clock. The nth footstep of a song falls on beat steps[n][0], and between
// footsteps the count runs on smoothly, faster where the notes come quicker. These are
// its speeds at each footstep, chosen so that it can never run backwards.
function slopes(at) {
  const v = at.slice(1).map((b, i) => 1 / (b - at[i]));
  return at.map((_, i) => i === 0 ? v[0] : i === at.length - 1 ? 1 : 2 / (1 / v[i - 1] + 1 / v[i]));
}
function stepAt(s, b) {                           // beat -> footsteps so far
  const q = s.steps, n = q.length - 1; if (b <= 0) return b; if (b >= q[n][0]) return n + b - q[n][0];
  let i = 0, j = n; while (j - i > 1) { const m = (i + j) >> 1; q[m][0] <= b ? i = m : j = m; }
  const h = q[j][0] - q[i][0], u = (b - q[i][0]) / h, u2 = u * u, u3 = u2 * u;
  return i + (u3 - 2 * u2 + u) * h * s.pace[i] + 3 * u2 - 2 * u3 + (u3 - u2) * h * s.pace[j];
}
function beatOf(s, c) {                           // and back
  const q = s.steps, n = q.length - 1; if (c <= 0) return c; if (c >= n) return q[n][0] + c - n;
  const i = Math.floor(c); let a = q[i][0], z = q[i + 1][0];
  for (let k = 0; k < 18; k++) { const m = (a + z) / 2; stepAt(s, m) < c ? a = m : z = m; }
  return (a + z) / 2;
}
// how to walk at a beat of a song
function part(song, at) {
  let p = song.parts[0];
  for (const q of song.parts.slice(1)) { const u = melt((at - q.from + 2.5) / EASE); if (u <= 0) break; p = blend(p, q, u); }
  return { ...p, size: p.size * along(song.flow, at * GRID) };
}
// seconds from a song's first beat -> beats, and back. The speed changes smoothly too:
// a cubic through the beats, by the tempo either side of each.
function beatAt({ beats: B, final }, s) {
  const t = s + B[0]; let a = 0, b = final;
  if (t >= B[b]) return b + (t - B[b]) / SPB;
  while (b - a > 1) { const m = (a + b) >> 1; B[m] <= t ? a = m : b = m; }
  const h = B[b] - B[a], u = (t - B[a]) / h, pace = k => k <= 0 ? 1 / (B[1] - B[0]) : k >= final ? 1 / SPB : 2 / (B[k + 1] - B[k - 1]);
  const m0 = pace(a) * h, m1 = pace(b) * h, u2 = u * u, u3 = u2 * u;
  return a + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) + (u3 - u2) * m1;
}
const timeOf = ({ beats: B, final }, k) => k <= final ? B[k] - B[0] : B[final] - B[0] + (k - final) * SPB;
// Starting, and jumping about, melt too: from whatever the walk was before.
function setOff(song, from, at, before) {
  const extra = [0], more = i => (1 - melt(i / GRID / EASE)) * (before.size - part(song, at + i / GRID).size);
  for (let i = 0; i < EASE * GRID; i++) extra.push(extra[i] + (more(i) + more(i + 1)) / 2 / GRID);
  return { song, from, beat: from - at, before, extra, walk: before.walked - along(song.walked, at * GRID), count: Math.round(before.steps) - stepAt(song, at), last: join };
}

let ctx = null, gain = null, voice = null, join = null, next = null, playingNow = [], wanted = true, volume = 0.8, skew = null, zero = null, starting = false;
const bytes = new Map(), buffers = new Map();     // songs as they come down the wire, and decoded
const fetched = song => { if (!bytes.has(song)) bytes.set(song, fetch(new URL('../' + song.file, import.meta.url)).then(r => { if (!r.ok) throw new Error(r.status + ' ' + song.file); return r.arrayBuffer(); })); return bytes.get(song); };
async function load(song) {
  if (buffers.has(song)) return;
  try { buffers.set(song, await ctx.decodeAudioData(await fetched(song))); } finally { bytes.delete(song); }
}
const after = song => SONGS[(SONGS.indexOf(song) + 1) % SONGS.length];
fetched(SONGS[0]).catch(() => {});
const free = () => zero === null ? 0 : (performance.now() - zero) / 1000 / SPB;

// The audio clock ticks in lumps and its latency estimate wanders, and either would show
// up as a stumble. So time runs on the page's own steady clock, nudged toward the audio
// by at most two milliseconds in every hundred.
let latency = null, looked = 0;
function heard() {
  const now = performance.now() / 1000, lag = ctx.outputLatency || ctx.baseLatency || 0;
  latency = latency === null ? lag : latency + (lag - latency) * 0.01;
  const d = ctx.currentTime - latency - now, room = Math.min(0.1, now - looked) * 0.02;
  if (skew === null || Math.abs(d - skew) > 0.15) skew = d;
  else if (now > looked) skew += Math.max(-room, Math.min(room, (d - skew) * 0.05));
  looked = now;
  return now + skew;
}
export function beats() {
  if (!join || ctx.state !== 'running') return join ? join.held ?? join.beat : free();
  if (next && heard() >= next.when) { join = next; next = null; if (join.last) join.last.last = null; for (const s of buffers.keys()) if (s !== join.song) buffers.delete(s); load(after(join.song)).catch(e => console.warn('no next song', e)); }
  const s = heard() - join.at, b = join.beat + (s < 0 ? s / SPB : beatAt(join.song, s));
  // the next song is lined up a few seconds ahead. If it has not arrived yet, everyone waits.
  if (!next && s > timeOf(join.song, join.song.turn) - 3 && buffers.has(after(join.song))) go(after(join.song), 0, Math.max(join.beat + join.song.turn, Math.ceil(b + 0.5)));
  return join.held = b;
}
// Walking with no music to follow: one step to a beat.
export const stroll = (b, size = IDLE.size) => ({ ...IDLE, size, walked: b * size, steps: b, ground: c => c * size, weight: () => 0.5, crest: 0, bow: -9 });
const far = (j, b) => j.walk + along(j.song.walked, (b - j.beat) * GRID) + along(j.extra, (b - j.from) * GRID);
// Which part of the walk a footstep belongs to: the song playing, the one before, or the
// one that is lined up. Nothing at all means the stroll before the music.
const whose = c => { let j = next && c >= next.count + stepAt(next.song, next.from - next.beat) ? next : join; while (j && c < j.count + stepAt(j.song, j.from - j.beat)) j = j.last; return j; };
// how far the line will have come, or had come, at footstep c. A planted foot stays on this.
const ground = c => { const j = whose(c); return j ? far(j, j.beat + beatOf(j.song, c - j.count)) : c * IDLE.size; };
// how hard the note under footstep k is struck
const weight = k => { const j = whose(k); return j ? j.song.steps[Math.round(k - j.count)]?.[1] ?? 0.3 : 0.5; };
// what the line should be doing at beat b: how it is walking, how far it has come (in
// ordinary steps), where the wave of high knees is (0 to 1), and how long ago it should
// have started to bow
export function score(b) {
  if (!join || b < join.from) return stroll(b);
  const { song } = join, at = b - join.beat, since = b - join.from, now = since < EASE ? blend(join.before, part(song, at), melt(since / EASE)) : part(song, at);
  return { ...now, walked: far(join, b), steps: join.count + stepAt(song, at), ground, weight, crest: (at % song.phrase) / song.phrase, bow: at - song.final };
}
export const begin = () => { if (zero === null) zero = performance.now(); };
function play({ song, at }, from) {              // a song, coming in on one of its beats
  const src = ctx.createBufferSource(), out = ctx.createGain(); src.buffer = buffers.get(song); src.connect(out); out.connect(gain);
  const lead = from ? 0.02 : Math.min(0.15, song.beats[0]);
  src.start(Math.max(ctx.currentTime, at + timeOf(song, from) - lead), song.beats[from] - lead); playingNow = [...playingNow.slice(-2), { src, out }];
}
// Go to a beat of a song. It comes in on step B of the walk, so the fish never lose
// their footing, and whatever was playing dies away underneath.
function go(song, i, B) {
  while (stepAt(join.song, B - join.beat) % 1 > 1e-6) B++;          // not in the middle of a held step
  const when = join.at + (B - join.beat >= 0 ? timeOf(join.song, B - join.beat) : (B - join.beat) * SPB);
  for (const { src, out } of playingNow) { out.gain.setTargetAtTime(0, when, 0.15); try { src.stop(when + 0.9); } catch { /* it never started */ } }
  playingNow = []; next = { ...setOff(song, B, i, score(B - 1e-6)), at: when - timeOf(song, i), when };
  play(next, i);
}
// Browsers only allow sound after a click or a key, so the fish set off in silence
// and the orchestra comes in under them, exactly on a step.
export async function start() {
  if (starting) { if (ctx?.state === 'suspended') ctx.resume(); return; }
  starting = true;
  try {
    ctx = new AudioContext(); gain = ctx.createGain(); gain.gain.value = level() * 1.05; gain.connect(ctx.destination);
    voice = ctx.createGain(); voice.gain.value = level() * 0.6; voice.connect(ctx.destination);
    await ctx.resume();
    await load(SONGS[0]);
    begin();
    const now = free(), beat = Math.ceil(now + 0.5);
    join = { ...setOff(SONGS[0], beat, 0, stroll(beat)), at: ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) + (beat - now) * SPB };
    play(join, 0); load(SONGS[1]).catch(e => console.warn('no next song', e));
  } catch (e) { console.warn('no music', e); }
}
export const playing = () => !!join && wanted;
export const muted = () => !wanted;
const level = () => (wanted ? volume : 0);
const setLevel = () => { gain?.gain.setTargetAtTime(level() * 1.05, ctx.currentTime, 0.06); voice?.gain.setTargetAtTime(level() * 0.6, ctx.currentTime, 0.03); };
export const loudness = level;
export function setVolume(v) { volume = Math.max(0, Math.min(1, v)); wanted = volume > 0.03; setLevel(); }
export function toggle() { wanted = !wanted; if (wanted && volume < 0.1) volume = 0.8; setLevel(); }

// where we are in the song, in seconds, and how long it is
export const time = () => { if (!join) return 0; const s = heard() - join.at; return s < 0 ? 0 : Math.min(join.song.length, join.song.beats[0] + s); };
export const length = () => (join?.song ?? SONGS[0]).length;
export const song = () => join?.song ?? null;
const ready = () => join && !next && ctx.state === 'running';
export function seek(seconds) {                   // another moment in this song
  if (!ready()) return;
  const { beats: B, final } = join.song; let i = 0; while (i < final - 2 && (B[i] + B[i + 1]) / 2 < seconds) i++;
  while (!join.song.steps.some(q => q[0] === i)) i++;
  go(join.song, i, Math.ceil(beats() + 0.25));
}
export async function skip() {                    // the next song
  if (!ready()) return;
  const to = after(join.song); try { await load(to); } catch { return; }
  if (ready() && after(join.song) === to) go(to, 0, Math.ceil(beats() + 0.25));
}
// How a sentence is spoken: when each word starts, and its syllables. The bubble shows
// each word as it is said, so the two always keep together, at an easy reading pace.
export function phrase(text) {
  let t = 0.12; const words = [];
  for (const word of text.split(' ')) {
    const n = Math.max(1, (word.match(/[aeiouyà-ÿ]+/gi) || []).length); words.push({ word, t, n });
    t += 0.1 + n * 0.125 + (/[,.!”]$/.test(word) ? 0.16 : 0);
  }
  return { words, length: t };
}
// a fish talking: one soft, round burble to a syllable, with the music ducked under it
export function speak({ words, length }, pitch) {
  if (!ctx || ctx.state !== 'running') return () => {};
  const t0 = ctx.currentTime + 0.02, out = ctx.createGain(); out.connect(voice);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.connect(out);
  words.forEach(({ word, t, n }, i) => {
    for (let k = 0; k < n; k++) {
      const at = t0 + t + k * 0.125, tune = [0, 2, 4, 7, 9][(word.charCodeAt(k % word.length) + i) % 5] - (i === words.length - 1 ? 3 : 0), f = pitch * 2 ** (tune / 12);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(f * 0.86, at); o.frequency.exponentialRampToValueAtTime(f * 1.06, at + 0.06); o.frequency.exponentialRampToValueAtTime(f * 0.94, at + 0.13);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.42, at + 0.025); g.gain.linearRampToValueAtTime(0, at + 0.135);
      o.connect(g); g.connect(lp); o.start(at); o.stop(at + 0.15);
    }
  });
  gain.gain.setTargetAtTime(level() * 0.6, t0, 0.15); gain.gain.setTargetAtTime(level() * 1.05, t0 + length, 0.4);
  return () => out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
}
// little noises: a hop and a landing
export function noise(kind) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, g = ctx.createGain(); g.connect(voice);
  {
    const o = ctx.createOscillator(), up = kind === 'hop'; o.type = 'triangle';
    o.frequency.setValueAtTime(up ? 220 : 190, t); o.frequency.exponentialRampToValueAtTime(up ? 520 : 80, t + 0.12);
    g.gain.setValueAtTime(up ? 0.22 : 0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.connect(g); o.start(t); o.stop(t + 0.16);
  }
}
