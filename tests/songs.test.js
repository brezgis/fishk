// node --test. Checks what can be checked without a browser: that every file a page asks
// for is there, that the beats make sense, and that the walk never lurches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SONGS } from '../src/songs.js';
import { PRINTS } from '../src/prints.js';
import { makeParade, GAP } from '../src/parade.js';

const at = p => new URL('../' + p, import.meta.url);

test('every file the page asks for is there', () => {
  for (const s of SONGS) assert.ok(existsSync(at(s.file)), s.file);
  for (const p of PRINTS) assert.ok(existsSync(at('prints/' + p.file.replace(/^prints\//, ''))), p.file);
  for (const [, f] of readFileSync(at('index.html'), 'utf8').matchAll(/(?:href|src)="([^":]+)"/g)) assert.ok(existsSync(at(f)), f);
});

test('beats come in order, at a walking pace, without jumping about', () => {
  for (const s of SONGS) {
    assert.equal(s.beats.length, s.final + 1, s.title);
    const gaps = s.beats.slice(1).map((b, i) => b - s.beats[i]);
    gaps.forEach((g, i) => assert.ok(g > 0.45 && g < 1.3, `${s.title}: beat ${i} lasts ${g}`));
    gaps.slice(1).forEach((g, i) => assert.ok(Math.abs(g - gaps[i]) < 0.08, `${s.title}: beat ${i + 1} changes by ${g - gaps[i]}`));
  }
});

test('every dance starts at the beginning and leaves room to change', () => {
  for (const s of SONGS) {
    assert.equal(s.dance[0][0], 0);
    [...s.dance.map(d => d[0]), s.final].reduce((a, b) => (assert.ok(b - a >= 4, `${s.title}: ${a} to ${b}`), b));
  }
});

test('fish keep their places in line, and go back to them', () => {
  const p = makeParade(240, 135, new Float32Array(240).fill(80)), step = (b, n = 1) => { for (let i = 0; i < n; i++) { b += 1 / 42; p.update(b, 1 / 60, { walked: b, size: 1 }); } return b; };
  let b = step(20, 200); const [f, g] = [...p.fish.values()];
  assert.ok(Math.abs(Math.abs(f.x - g.x) - GAP) < 0.01);
  assert.ok(Math.abs(f.x - p.slot(f.n, b)) < 0.05, 'a fish keeps up with its place');
  p.lift(g); g.tx = g.x - 60; g.ty = 30; b = step(b, 40); assert.equal(g.dir, -1); p.drop(g); b = step(b, 900);
  const left = [...p.fish.values()].filter(q => q.mode !== 'walk'); assert.equal(left.length, 0);
});

test('the choreography can be danced', () => {
  for (const s of SONGS) s.dance.forEach(([from, , , , , feet], i) => {
    const to = s.dance[i + 1]?.[0] ?? s.final;
    assert.match(feet, /^[Xo.:][Xo.:-]*$/, `${s.title}, beat ${from}`);
    assert.ok(!feet.includes('--'), 'nobody can hold a step for three beats');
    for (let b = from; b < to; b++) if (feet[(b - from) % feet.length] === ':') assert.ok(s.beats[b + 1] - s.beats[b] > 0.6, `${s.title}: too fast for two steps on beat ${b}`);
  });
});
