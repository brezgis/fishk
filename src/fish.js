// The fish: glossy 3D Go Fish! herring that walk across the pixel landscape.
// They are drawn at full screen resolution on their own layer, on purpose,
// so the glaze contrasts with the chunky pixels behind them. The shape lives
// in fish-shape.js and the painting in paint.js, which runs in a worker.
import * as THREE from '../vendor/three.module.js';
import { topAt, botAt, RING, NS, NR, FINS, finUV } from './fish-shape.js';
import { GAIT, shoesFor } from './shoes.js';
import { PRINTS, printFor } from './prints.js';
import { LEN, STEP } from './parade.js';
import * as music from './music.js';

const S = await new Promise(done => {
  const wait = () => window.FISHK ? done(window.FISHK) : requestAnimationFrame(wait);
  wait();
});
const { W, H } = S;
// legs, in body lengths. HIP_X, HIP_Z and HIP_UP place the hips under the belly, just ahead of the pelvic fin.
const THIGH = 0.148, SHIN = 0.142, HIP_X = 0.06, HIP_Z = 0.031, HIP_UP = 0.055;

const canvas = document.getElementById('fish');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, W, 0, -H, -400, 400);
camera.position.z = 100;

// ---- a little photo studio for the fish to reflect: blue sky above, grass
// below, and a few big white softboxes, which is where the gloss comes from
{
  const env = new THREE.Scene();
  const dome = new THREE.SphereGeometry(60, 48, 24);
  const col = [], p = dome.attributes.position, c = new THREE.Color();
  const sky = new THREE.Color('#2f6fe8'), haze = new THREE.Color('#8fb8f5'), grass = new THREE.Color('#3d8a1c'), deep = new THREE.Color('#16401c');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 60;
    if (y >= 0) c.copy(haze).lerp(sky, Math.pow(y, 0.6)); else c.copy(grass).lerp(deep, Math.pow(-y, 0.7));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  env.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w, h, pos, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setScalar(power); m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(34, 16, [-14, 34, 30], 34);     // the big key light, up and to the left
  panel(7, 30, [34, 8, 30], 22);        // a tall strip to the right
  panel(40, 8, [0, 26, -36], 18);       // a rim light behind
  panel(10, 5, [6, 12, 46], 14);        // a small window straight ahead
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02).texture;
}
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(-0.5, 1, 0.8);
scene.add(sun, new THREE.AmbientLight(0xffffff, 0.25));


// ---- geometry, shared by every fish
function bodyGeometry() {
  const pos = [], uv = [], idx = [], half = Math.max(...RING.map(r => Math.max(r.up, r.down))) * 1.1;
  for (let i = 0; i <= NS; i++) {
    const { s: s0, ry: r0, yc, rz, h } = RING[i], s = Math.max(0, s0), ry = s0 < 0 ? 0 : r0;      // it ends inside the tail fin, out of sight
    for (let j = 0; j < NR; j++) {
      const a = 2 * Math.PI * j / NR;
      pos.push(s - 0.5, yc + ry * Math.cos(a), rz * Math.sin(a));
      uv.push((s + 0.04) / 1.04, 0.5 + h(a <= Math.PI ? a : 2 * Math.PI - a) / (2 * half));   // both sides share the paint
    }
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
    const a = i * NR + j, b = i * NR + (j + 1) % NR, c = a + NR, d = b + NR;
    idx.push(a, b, c, b, d, c);           // wound to face outward, so the near side hides what is behind it
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('loose', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Fins grow out of the body: thick at the root, where they flare to meet the skin,
// and thin at the edge. Each is a sheet drawn from its root line out to its outline.
function finGeometry(f) {
  const out = [], V = 12, n0 = f.pts.length;
  for (let i = 0; i < n0 - 1; i++) for (let k = 0; k < 4; k++) out.push([0, 1].map(c => f.pts[i][c] + (f.pts[i + 1][c] - f.pts[i][c]) * k / 4));
  out.push(f.pts[n0 - 1]);
  const N = out.length, a = out[0], b = out[N - 1], tail = f.cell === 0, pos = [], uv = [], idx = [], loose = [];
  const len = [0]; for (let i = 1; i < N; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  for (const side of [1, -1]) for (let i = 0; i < N; i++) for (let k = 0; k <= V; k++) {
    const u = len[i] / len[N - 1], v = k / V, x = a[0] + (b[0] - a[0]) * u + (out[i][0] - a[0] - (b[0] - a[0]) * u) * v, y = a[1] + (b[1] - a[1]) * u + (out[i][1] - a[1] - (b[1] - a[1]) * u) * v;
    const off = Math.max(0, tail ? -0.485 - x : y > 0 ? y - topAt(x + 0.5) : -y - botAt(x + 0.5));   // how far out of the body
    const thick = 0.0035 + (tail ? 0.0165 * Math.exp(-off / 0.03) : 0.013 * Math.exp(-off / 0.014));
    pos.push(x, y, side * thick * Math.sqrt(1 - v ** 6)); uv.push(...finUV(f, x, y)); loose.push(off);
  }
  const S0 = N * (V + 1);
  const at = (i, k) => i * (V + 1) + k, area = (out.reduce((s, p, i) => { const q = out[(i + 1) % N]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) > 0;
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < V; k++) {
    const p = at(i, k), q = at(i + 1, k), r = at(i, k + 1), s = at(i + 1, k + 1), t = area ? [p, r, q, q, r, s] : [p, q, r, q, s, r];
    idx.push(...t, ...t.map(j => j + S0).reverse());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('loose', new THREE.Float32BufferAttribute(loose, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a limb hanging down from its joint. The profile lists [how far down, radius,
// how far the flesh sits forward], so a thigh can be full and a calf can bulge back.
function limb(len, profile) {
  const at = u => {
    let k = 0; while (k < profile.length - 2 && u > profile[k + 1][0]) k++;
    const [u0, r0, f0] = profile[k], [u1, r1, f1] = profile[k + 1], q = (u - u0) / (u1 - u0), e = q * q * (3 - 2 * q);
    return [r0 + (r1 - r0) * e, f0 + (f1 - f0) * e];
  };
  const pts = [], rTop = profile[0][1], rEnd = profile[profile.length - 1][1];
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * (1 - k / 8); pts.push(new THREE.Vector2(rEnd * Math.cos(a), -len - rEnd * Math.sin(a))); }
  for (let k = 23; k > 0; k--) pts.push(new THREE.Vector2(at(k / 24)[0], -len * k / 24));
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * k / 8; pts.push(new THREE.Vector2(rTop * Math.cos(a), rTop * Math.sin(a))); }
  const g = new THREE.LatheGeometry(pts, 28), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + at(Math.max(0, Math.min(1, -p.getY(i) / len)))[1]);
  g.computeVertexNormals();
  const uv = g.attributes.uv;                    // stockings are woven at one scale all the way down
  for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * 3, p.getY(i) / 0.036);
  return g;
}
const GEO = {
  body: bodyGeometry(),
  fins: Object.fromEntries(Object.entries(FINS).map(([k, f]) => [k, finGeometry(f)])),
  thigh: limb(THIGH, [[0, 0.013, 0], [0.42, 0.025, 0.002], [0.85, 0.0175, 0], [1, 0.0175, 0]]),
  shin: limb(SHIN, [[0, 0.0175, 0], [0.32, 0.0195, -0.005], [0.8, 0.0125, 0], [1, 0.0125, 0]]),
};

// a coat of clear glaze over everything: the paint underneath stays satin and
// grainy, the glaze on top is mirror smooth
const glaze = opts => new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.0, ...opts });
const toy = (col, opts) => glaze({ color: col, roughness: 0.32, ...opts });     // legs and shoes: glossy plastic, mostly

// The tail beat bends the whole fish, body and fins together, in one wave that
// grows toward the tail, so nothing hinges and nothing can come apart.
// `flap` ripples the loose part of the fins when a fish is waving them about.
const swims = (mat, sea) => {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, sea);
    sh.vertexShader = 'uniform float beat, big, flap; attribute float loose;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float back = max(0.0, 0.02 - position.x), wave = beat + back * 3.2;
        float swing = 0.30 * big * back * back * sin(wave) + flap * loose * sin(beat * 1.3 + position.x * 14.0);
        float turn = -big * (0.60 * back * sin(wave) + 0.96 * back * back * cos(wave));
        objectNormal = normalize(vec3(objectNormal.x - turn * objectNormal.z, objectNormal.yz));`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += swing;');
  };
  return mat;
};
// stockings: a small repeating pattern, in the leg's colour and one other
function stocking(kind, a, b) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.fillStyle = g.strokeStyle = b;
  if (kind === 'stripes') g.fillRect(0, 0, 64, 32);
  else if (kind === 'dots') for (const [x, y] of [[16, 16], [48, 48]]) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); }
  else { g.lineWidth = 7; g.beginPath(); for (const d of [-64, 0, 64]) { g.moveTo(d, 0); g.lineTo(d + 64, 64); g.moveTo(d + 64, 0); g.lineTo(d, 64); } g.stroke(); }   // fishnets, naturally
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function textures(set) {
  const out = {};
  for (const [k, img] of Object.entries(set)) {
    // the worker's bitmaps come already flipped; a canvas painted here gets flipped on upload
    const bitmap = typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap;
    const t = bitmap ? new THREE.Texture(img) : new THREE.CanvasTexture(img);
    if (bitmap) { t.flipY = false; t.needsUpdate = true; }
    t.anisotropy = 4;
    if (k === 'map') t.colorSpace = THREE.SRGBColorSpace;
    out[k] = t;
  }
  return out;
}
const painted = t => glaze({ map: t.map, roughnessMap: t.surf, metalnessMap: t.surf, roughness: 1, metalness: 1, bumpMap: t.surf, bumpScale: 0.6 });

// A fish's paint arrives all at once, but goes to the GPU one texture per
// frame, so no single frame has to swallow a whole fish.
const uploads = [];
function arrived(n, data) {
  const e = { ...data, body: textures(data.body), fins: textures(data.fins), left: 4 };
  for (const t of [...Object.values(e.body), ...Object.values(e.fins)]) uploads.push([e, t]);
  paints.set(n, e);
}
function makeFish(n, paint, shoeNo) {
  const { body, fins } = paint;
  const sea = { beat: { value: 0 }, big: { value: 1 }, flap: { value: 0 } }, hose = paint.hose === 'plain' ? null : stocking(paint.hose, paint.leg, paint.hoseCol);
  const mats = { body: swims(painted(body), sea), fin: swims(painted(fins), sea), leg: hose ? toy('#ffffff', { map: hose }) : toy(paint.leg) };
  const m = (col, opts) => mats[col + JSON.stringify(opts || '')] ??= toy(col, opts);
  const root = new THREE.Group(), body3 = new THREE.Group(), limbs = new THREE.Group(), pose = new THREE.Group(), fish = new THREE.Group();
  root.add(body3, limbs); body3.add(pose); pose.add(fish); limbs.scale.setScalar(LEN); fish.scale.setScalar(LEN);
  const add = (geo, mat, parent = fish) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };

  add(GEO.body, mats.body);
  for (const k in GEO.fins) add(GEO.fins[k], mats.fin);

  const f = { limbs, mats, m, paint };
  putOn(f, shoeNo);
  scene.add(root);
  return Object.assign(f, { root, body3, pose, fish, sea, texs: [...Object.values(body), ...Object.values(fins), ...(hose ? [hose] : [])], wobble: (n * 2.399) % 6.283,
    bounce: f.shoe.spring ? 0.024 : 0.007 + 0.003 * Math.sin(n * 2.9), paddle: 0, was: 0 });
}
// legs, and whatever is on the end of them; called again when the shoes change
function putOn(f, shoeNo) {
  const { limbs, mats, m, paint } = f, shoe = { ...GAIT, ...shoesFor(shoeNo) };
  const add = (geo, mat, parent) => { const o = new THREE.Mesh(geo, mat); parent.add(o); return o; };
  limbs.clear(); f.shoe = shoe; f.shoeNo = shoeNo;
  f.legs = [1, -1].map(side => {
    const wheels = [], coils = [];
    // hip, knee and foot are siblings: the walk places each one directly
    const hip = new THREE.Group(), knee = new THREE.Group(), foot = new THREE.Group();
    limbs.add(hip, knee, foot);
    add(GEO.thigh, mats.leg, hip);
    add(GEO.shin, mats.leg, knee);
    const cuff = new THREE.Group(), last = new THREE.Group();
    cuff.position.y = -SHIN; knee.add(cuff); last.position.y = -shoe.h; foot.add(last);
    shoe.make({ foot: last, cuff, wheels, coils, m, C: { ...paint.shoes, leg: paint.leg } });
    return { hip, knee, foot, last, side, wheels, coils };
  });
}

// ---- the walk. Feet come first: a foot lands heel first, stays nailed to one
// spot on the grass while the body passes over it, rolls up onto its toes, and
// swings through to the next spot. The knees are then solved to reach the feet.
// Everything here is in body lengths, with y up.
const EARLY = 0.12;                              // feet land a little nearer the body than they leave it, in steps
const DUTY = 0.62;                               // share of the cycle each foot spends on the ground
const LEAN = 0.2, FACING = 0.38, TOES = 0.22;    // seen a little from above, turned a little to the viewer
const smooth = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
// the feet's own axes, tipped toward the viewer just like the body
const tip = new THREE.Euler(LEAN, 0, 0), UPV = new THREE.Vector3(0, 1, 0).applyEuler(tip), AHEAD = new THREE.Vector3(Math.cos(TOES), 0, Math.sin(TOES)).applyEuler(tip), SIDE = new THREE.Vector3().crossVectors(AHEAD, UPV);
const vX = new THREE.Vector3(), vY = new THREE.Vector3(), vZ = new THREE.Vector3(), basis = new THREE.Matrix4();
const hipAt = [new THREE.Vector3(), new THREE.Vector3()], ankles = [new THREE.Vector3(), new THREE.Vector3()], kneeAt = new THREE.Vector3(), mid = new THREE.Vector3();

// where a foot is at point p of its cycle: ahead of the hips, off the ground, and its pitch
function footAt(p, reach, { strike, push, lift }) {
  if (p < DUTY) {
    const pitch = strike * (1 - smooth(0, 0.1, p)) + push * smooth(0.36, DUTY + 0.04, p);
    return [reach - p / DUTY * 2 * reach, 0, pitch];       // moves back exactly as fast as the body moves on
  }
  const u = (p - DUTY) / (1 - DUTY), u2 = u * u, u3 = u2 * u, m = -2 * reach * (1 - DUTY) / DUTY;
  const x = -reach * (2 * u3 - 3 * u2 + 1) + m * (u3 - 2 * u2 + u) + reach * (-2 * u3 + 3 * u2) + m * (u3 - u2);
  const toe = push * smooth(0.36, DUTY + 0.04, p) * (1 - smooth(0.08, 0.72, u));
  return [x, lift * Math.sin(Math.PI * u ** 0.88) ** 2, toe + strike * smooth(0.5, 1, u)];
}
// lay a limb along from -> to, with its front facing the way the fish is going
function aim(o, from, to) {
  vY.subVectors(from, to).normalize();
  vX.copy(AHEAD).addScaledVector(vY, -AHEAD.dot(vY)).normalize();
  vZ.crossVectors(vX, vY);
  o.position.copy(from); o.quaternion.setFromRotationMatrix(basis.makeBasis(vX, vY, vZ));
}
const STRIDE = 2 * STEP / LEN;                     // two steps, one to a beat
const NEAR = 0.185, REACH = (THIGH + SHIN) * 0.985;      // the shortest and the longest a leg gets
const soft = (a, b, k) => b + k * Math.log1p(Math.exp((a - b) / k));      // the larger of the two, without a corner
const L0 = THIGH + SHIN, turnZ = new THREE.Vector3(0, 0, 1), kick = new THREE.Vector3();
function poseFish(f, st, t) {
  const { body3, pose, shoe } = f, X = st.x / LEN, w = st.wild, aloft = st.mode !== 'walk';
  // on wheels, a long cycle and a short step make a glide
  const cycle = shoe.roll ? st.cycle / 2 : st.cycle, reach = DUTY * STRIDE / 2 * st.stretch * (shoe.roll ? 0.85 : 1), phi = 2 * Math.PI * cycle;
  // the dance: see PARTS in music.js
  const { knees, hush, rest } = S.score, star = st.star * (1 - w), sneak = hush * (1 - w), loud = Math.max(knees, star), still = st.pace === 1 && !aloft ? rest : 0;
  // the bow, after the last chord, running down the line from the front
  const late = Math.max(0, 1 - st.x / W) * 0.9, bow = still * smooth(0.9 + late, 1.9 + late, S.score.bow) * (1 - smooth(3.4 + late, 4.6 + late, S.score.bow));
  // which way it is facing: 0 is along the path, and 1 is back the way it came. It turns through facing you.
  const turn = st.turn, toes = TOES + turn * (Math.PI - 2 * TOES); AHEAD.set(Math.cos(toes), 0, Math.sin(toes)).applyEuler(tip); SIDE.crossVectors(AHEAD, UPV);
  const lift = (shoe.lift * (st.pace === 2 ? 1.5 : 0.6 + loud * 1.25) + (st.pace === 0 ? 1 - Math.min(1, st.stretch) : 0) * 0.045) ;
  const ground = aloft ? () => -st.y / LEN : wx => -(S.trailAt(wx * LEN) + st.lane) / LEN, slope = aloft ? 0 : st.slope;
  // the body rocks over whichever foot is down, and the hips turn with the stepping leg
  const over = Math.cos(phi - Math.PI * DUTY);              // 1 over the near foot, -1 over the far one
  pose.rotation.set(LEAN + over * (0.02 + loud * 0.045), -FACING - turn * (Math.PI - 2 * FACING) - bow * 0.3 + Math.sin(phi - 0.4) * 0.06 + w * Math.sin(t * 3.6 + f.wobble) * 0.14, Math.sin(phi * 2 - 0.6) * 0.018 * (1 - w) + w * Math.sin(t * 5.2) * 0.045);
  body3.rotation.z = -Math.atan(slope) * (1 - bow * 0.5) + st.angle - bow * 0.5 + loud * 0.035 * (1 - w) - sneak * 0.04;
  pose.updateMatrix(); body3.updateMatrix();
  mid.set(0, 0, 0);
  f.legs.forEach((leg, i) => { hipAt[i].set(HIP_X, -botAt(0.5 + HIP_X) + HIP_UP, leg.side * HIP_Z).applyEuler(pose.rotation).applyEuler(body3.rotation); mid.addScaledVector(hipAt[i], 0.5); });
  const hipX = X + HIP_X * Math.cos(FACING);
  // the weight comes down with the note, and lifts off it again
  const n = Math.floor(S.score.steps), u = S.score.steps - n, stomp = 29 * u * u * (1 - u) ** 3 * S.score.weight(n) * 0.026 * st.sync * (1 - w) * (1 - still);
  // highest when a foot is right underneath, lowest with both feet spread
  const high = L0 * 0.98, low = Math.min(high - 2 * f.bounce, Math.sqrt(Math.max(0.01, L0 * L0 - reach * reach)) + 0.008);
  const hipY = ground(hipX) + shoe.h - (shoe.spring || 0) * 0.12 - L0 * st.squash * 0.3 - bow * 0.02 - sneak * 0.03 - stomp
    + high - (high - low) * (0.5 - 0.5 * Math.cos(2 * (phi - Math.PI * DUTY))) * (1 - w) * (1 - still);
  const by = aloft ? hipY + 0.139 : hipY - mid.y, sway = Math.sin(st.angle) * 0.12;      // a held fish hangs from its back
  body3.position.set(st.x + sway * LEN, by * LEN, 0);
  f.fish.scale.set(LEN * (1 + st.squash * 0.1), LEN * (1 - st.squash * 0.2), LEN * (1 + st.squash * 0.1));
  f.root.position.z = st.lane * 1.2 + (aloft ? 150 : Math.min(1, Math.abs(st.pace - 1)) * 14);      // whoever is held or overtaking goes in front
  f.legs.forEach((leg, i) => {
    const hip = hipAt[i], ankle = ankles[i]; hip.x += X + sway; hip.y += by;
    let p = cycle + 0.015 + (leg.side > 0 ? 0 : 0.5); p -= Math.floor(p);         // a hair early, so the sole is down on the beat
    // in line, each footstep has its own place on the grass and its own note. The place is
    // where the body will be halfway through standing on it, and a heavy note is a high knee.
    const mine = S.score.steps - 2 * p, heavy = shoe.roll ? 0.5 : S.score.weight(Math.round(mine + 0.03) + 2), foot = footAt(p, reach, { ...shoe, lift: lift * (1 + st.sync * (0.95 * heavy - 0.4)) * (shoe.roll ? 1 - still : 1) });
    if (st.sync > 0 && !shoe.roll && !aloft) {
      const here = S.score.ground(mine + DUTY - EARLY), u = Math.max(0, (p - DUTY) / (1 - DUTY)), there = u > 0 ? S.score.ground(mine + DUTY - EARLY + 2) : here;
      // It leaves and arrives at rest, in one unbroken swing. A grand step is the same
      // swing drawn larger, never a different one.
      foot[1] += smooth(0.4, 1, heavy) * (0.014 + 0.03 * loud) * Math.sin(Math.PI * u ** 0.94) ** 2 * st.sync;
      foot[0] += ((here + (there - here) * u * u * (3 - 2 * u) - S.score.walked) * STEP / LEN - foot[0]) * st.sync;
      foot[1] *= 1 - still * (1 - Math.min(1, (there - here) / 0.5));      // a foot with nowhere to go stays down
    }
    const [fx, up, roll0] = foot, gx = hipX + fx, roll = roll0 * (0.35 + 0.65 * Math.min(1.15, st.stretch)) * (1 - still);
    // springs give under the weight and stretch in the air
    const h = shoe.h - (shoe.spring ? shoe.spring * (p < DUTY ? 0.5 * Math.sin(Math.PI * p / DUTY) : -0.18 * Math.sin(Math.PI * (p - DUTY) / (1 - DUTY))) * (1 - w) : 0);
    leg.last.position.y = -h;
    for (const { deck, coil } of leg.coils) { deck.position.y = h - shoe.h; coil.scale.y = (0.086 + h - shoe.h) / 0.086; }
    const pivot = roll > 0 ? shoe.heel : shoe.ball;
    // roll the shoe about its heel or its ball, so the part that touches the grass stays put
    const c = Math.cos(roll), s = Math.sin(roll), dx = pivot - pivot * c - h * s, dy = -pivot * s + h * c;
    ankle.set(gx, ground(gx) + up + dy * 0.98, -L0 * Math.tan(LEAN)).addScaledVector(AHEAD, dx).addScaledVector(SIDE, leg.side * 0.043);
    for (const wheel of leg.wheels) wheel.rotation.z = -(X + fx) / 0.019 - w * t * 9;
    leg.pitch = roll - Math.atan(slope); leg.at = p;
    (st.feet ??= [{}, {}])[i] = { x: ankle.x * LEN, on: gx * LEN, rolls: !!shoe.roll, up: aloft ? 99 : up * LEN };
  });
  // The hips sink just enough for both feet to reach their places, so a knee never snaps straight.
  let room = 0;
  f.legs.forEach((leg, i) => { const a = ankles[i], h = hipAt[i], flat = (a.x - h.x) ** 2 + (a.z - h.z) ** 2; room = -soft(-room, h.y - a.y - Math.sqrt(Math.max(0.0004, REACH * REACH - flat)), 0.006); });
  room *= 1 - w; body3.position.y += room * LEN;
  f.legs.forEach((leg, i) => {
    const hip = hipAt[i], ankle = ankles[i]; hip.y += room; let pitch = leg.pitch; const p = leg.at;
    if (w > 0.002) {                                // picked up: pedalling at the air
      const a = t * 6.4 + f.wobble + (leg.side > 0 ? 0 : Math.PI), tired = 0.72 + 0.28 * Math.sin(t * 2.1 + f.wobble);
      kick.set(0, -L0 * (0.84 + 0.1 * Math.cos(a) * tired), -L0 * 0.2).addScaledVector(AHEAD, Math.sin(a) * 0.105 * tired + 0.01).addScaledVector(SIDE, leg.side * 0.012).applyAxisAngle(turnZ, st.angle).add(hip);
      ankle.lerp(kick, w); pitch += (st.angle + Math.sin(a - 1.1) * 0.38 - 0.15 - pitch) * w;
    }
    // two-bone reach: the knee always bends forward
    vY.subVectors(ankle, hip);
    const far = L0 * 0.998, long = vY.length(), d = Math.min(far, soft(long, NEAR, 0.008)); vY.normalize();      // it folds only so far, so the knee stays clear of the belly
    const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d), b = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
    vX.copy(AHEAD).addScaledVector(vY, -AHEAD.dot(vY)).normalize();
    kneeAt.copy(hip).addScaledVector(vY, a).addScaledVector(vX, b); ankle.copy(hip).addScaledVector(vY, d);
    aim(leg.hip, hip, kneeAt); aim(leg.knee, kneeAt, ankle);
    leg.foot.position.copy(ankle);
    st.feet[i].x = ankle.x * LEN;
    vX.copy(AHEAD).multiplyScalar(Math.cos(pitch)).addScaledVector(UPV, Math.sin(pitch));
    vY.copy(UPV).multiplyScalar(Math.cos(pitch)).addScaledVector(AHEAD, -Math.sin(pitch));
    leg.foot.quaternion.setFromRotationMatrix(basis.makeBasis(vX, vY, SIDE));
  });
  // the tail keeps time while walking, and goes like mad in the air
  f.paddle += w * Math.min(0.05, t - f.was) * 8; f.was = t;
  f.sea.beat.value = -Math.PI * (S.beats() + (st.n & 1)) + f.wobble - f.paddle; f.sea.big.value = 0.55 + loud * 0.85 + w * 0.9; f.sea.flap.value = 0.08 + loud * 0.14 + bow * 0.4 + w * 0.6;
}

// ---- painting, off the main thread when the browser allows it. A fish joins
// the parade once its paint is dry; the next ones are started ahead of time.
const paints = new Map(), asked = new Set();
let worker = null, ready = false, local = null, queue = [];
function useLocal() {
  if (local) return;
  worker?.terminate(); worker = null;
  local = import('./paint.js');
  queue = [...asked].filter(n => !paints.has(n));
}
try {
  worker = new Worker(new URL('./paint-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data === 'ready') { ready = true; for (const n of asked) if (!paints.has(n)) worker.postMessage(n); return; }
    arrived(data.n, data);
  };
  worker.onerror = e => { e.preventDefault?.(); console.warn('fish paint worker failed, painting on the main thread', e.message); useLocal(); };
  setTimeout(() => { if (!ready) useLocal(); }, 4000);
} catch (e) { useLocal(); }
function ask(n) {
  if (asked.has(n)) return;
  asked.add(n);
  if (local) queue.push(n); else if (ready) worker.postMessage(n);
}
let painting = false;
const localArt = new Map();
function paintLocally() {                        // one fish at a time, between frames
  if (!local || painting || !queue.length) return;
  painting = true;
  local.then(async m => {
    const n = queue.shift(), k = printFor(n ?? 0);
    if (!localArt.has(k)) localArt.set(k, fetch(PRINTS[k].file).then(r => r.blob()).then(b => createImageBitmap(b)).catch(() => null));
    const art = await localArt.get(k);
    setTimeout(() => {
      if (n !== undefined && !paints.has(n)) arrived(n, m.paintFish(n, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, art));
      painting = false;
    }, 0);
  });
}

// ---- picking fish up. Press on one and it comes with you, swimming and pedalling,
// and tells you which painting it is. Let go and it drops, then hurries back in line.
const bubble = document.getElementById('bubble');
const flowers = S.flowers;
let held = null, grab = [0, 0], hush = () => {}, talk = null;
const toArt = e => { const r = S.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
function under(e, slack = 0) {
  const [x, y] = toArt(e); let best = null, bd = 1;
  for (const st of S.fish.values()) {
    const f = school.get(st.n); if (!f) continue;
    const cy = -f.body3.position.y, feet = st.mode === 'walk' ? st.gy : st.y;
    let d = ((x - st.x) / (26 + slack)) ** 2 + ((y - cy) / (11 + slack)) ** 2;
    if (Math.abs(x - st.x - 3) < 8 + slack && y > cy && y < feet + 2 + slack) d = Math.min(d, 0.5);
    if (d < bd) { bd = d; best = st; }
  }
  return best;
}
const line = st => { const p = PRINTS[printFor(st.look)]; return `I am \u201c${p.title},\u201d ${p.verb} by ${p.by} ${p.year}!`; };
function say(st) {
  const text = line(st), said = music.phrase(text);
  hush(); hush = music.speak(said, 170 + ((st.n * 67) % 9) * 21);
  // the bubble is its full size from the start, and the words come up in it one by one
  bubble.replaceChildren(...said.words.flatMap(w => { const s = document.createElement('span'); s.textContent = w.word; return [s, ' ']; }), Object.assign(document.createElement('small'), { textContent: PRINTS[printFor(st.look)].museum })); bubble.hidden = false;
  talk = { st, said, spans: bubble.querySelectorAll('span'), from: performance.now(), until: null };
  document.getElementById('spoken').textContent = text;
}
addEventListener('pointerdown', e => {
  if (e.button || held) return;
  music.start();
  const st = under(e, e.pointerType === 'touch' ? 5 : 1);
  if (!st) { const f = flowers.under(...toArt(e)); if (!f) return;
    if (f === flowers.volume || f === flowers.clock) { tuning = { f, id: e.pointerId, y: e.clientY, was: music.loudness(), moved: f === flowers.clock }; if (tuning.moved) flowers.turn(f, ...toArt(e)); }
    else { music.noise('hop'); flowers.poke(f); does[f.is]?.(); } return; }
  e.preventDefault(); e.stopPropagation(); caught = true;       // a fish walking past a window comes before the window
  S.lift(st); held = { st, id: e.pointerId }; const [x, y] = toArt(e); grab = [st.x - x, st.y - y - 5];
  st.tx = x + grab[0]; st.ty = y + grab[1]; document.body.classList.add('holding'); say(st);
}, true);
let caught = false, tuning = null;
addEventListener('click', e => { if (caught) { e.preventDefault(); e.stopPropagation(); caught = false; } }, true);
addEventListener('pointermove', e => {
  if (tuning && e.pointerId === tuning.id) { if (Math.abs(e.clientY - tuning.y) > 5) tuning.moved = true; if (tuning.moved) flowers.turn(tuning.f, ...toArt(e), tuning.was + (tuning.y - e.clientY) / 120); return; }
  if (!held) { if (e.pointerType !== 'touch') document.body.classList.toggle('over', !!under(e)); document.body.classList.toggle('poke', !!flowers.under(...toArt(e))); return; }
  if (e.pointerId !== held.id) return;
  const [x, y] = toArt(e); held.st.tx = Math.max(-10, Math.min(W + 10, x + grab[0])); held.st.ty = Math.max(22, Math.min(H + 6, y + grab[1]));
});
const letGo = e => {
  if (tuning) { const { f, moved } = tuning; tuning = null; if (moved) flowers.settle(f); else { music.toggle(); flowers.poke(f); } return; }
  if (!held || (e.pointerId !== undefined && e.pointerId !== held.id)) return; const st = held.st; held = null; setTimeout(() => { caught = false; }, 0);
  S.drop(st); document.body.classList.remove('holding'); if (talk) talk.until = Math.max(performance.now() + 1500, talk.from + talk.said.length * 1000 + 3000); };
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); addEventListener('blur', letGo);
function placeBubble() {
  if (!talk) return;
  const now = performance.now(), f = school.get(talk.st.n);
  if (!f || (talk.until && now > talk.until)) { talk = null; bubble.hidden = true; hush(); return; }
  talk.spans.forEach((s, i) => s.classList.toggle('said', now - talk.from > talk.said.words[i].t * 1000));
  const r = S.canvas.getBoundingClientRect(), k = r.width / W, x = r.left + (talk.st.x + 16) * k, top = r.top + (-f.body3.position.y - 10) * k;
  const bw = bubble.offsetWidth, bh = bubble.offsetHeight, below = top - bh - 16 < 6;
  const left = Math.max(10, Math.min(innerWidth - bw - 10, x - bw * 0.4)), y = below ? r.top + (talk.st.y + 6) * k + 14 : top - bh - 16;
  bubble.classList.toggle('below', below);
  bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.min(y, innerHeight - bh - 10))}px)`; bubble.style.setProperty('--tip', Math.max(16, Math.min(bw - 30, x - left)) + 'px');
}

// ---- K goes on to the next song, F brings out another set of paintings and S another set of shoes, changed one fish
// after another down the line. A fish's `look` says which painting it wears.
let painted_ = 0, shoeing = 0;
const lookOf = n => n + painted_ * (PRINTS.length * 1000 + 5);
const retire = (n, f) => { scene.remove(f.root); f.texs.forEach(x => x.dispose()); Object.values(f.mats).forEach(m => m.dispose()); asked.delete(f.look); };
const present = () => [...S.fish.values()].filter(w => w.shown && w.mode !== 'held' && w.x > -30 && w.x < W + 30).sort((a, b) => b.x - a.x);
const does = {
  K: () => music.skip(),
  F() { painted_++; present().forEach((w, i) => setTimeout(() => { w.look = lookOf(w.n); }, i * 160)); for (const w of S.fish.values()) if (!w.shown) w.look = lookOf(w.n); },
  S() { shoeing++; const next = w => { w.shoeNo = w.n + shoeing * 3; }; present().forEach((w, i) => setTimeout(() => { next(w); music.noise('hop'); }, i * 160)); for (const w of S.fish.values()) if (!w.shown) next(w); },
};

// ---- run
const school = new Map();
let boxKey = '', opened = false;
function frame() {
  const st = S.canvas.style, key = st.left + st.top + st.width + st.height + devicePixelRatio;
  if (key !== boxKey) {
    boxKey = key;
    for (const k of ['left', 'top', 'width', 'height']) canvas.style[k] = st[k];
    const dpr = Math.min(devicePixelRatio || 1, 1.5);   // retina at 1.5x: smooth enough, and far less to fill
    renderer.setSize(Math.round(parseFloat(st.width) * dpr), Math.round(parseFloat(st.height) * dpr), false);
  }
  const t = S.frozen ? 0 : performance.now() / 1000;
  // nobody sets off until the first fish is dressed and its shaders are built, so
  // the parade walks on from the edge instead of popping up in the middle
  if (!opened) {
    ask(0); ask(1); ask(2);
    if (paints.has(0) && !paints.get(0).left && !school.has(0)) {
      school.set(0, makeFish(0, paints.get(0), 0)); school.get(0).look = 0; paints.delete(0); school.get(0).root.position.x = -999;
      const go = () => { school.get(0).root.position.x = 0; opened = true; S.open(); };
      Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, 2500))]).then(go, go);
    }
  } else {
    S.step(t);
    let newest = -1;
    for (const w of S.fish.values()) {
      newest = Math.max(newest, w.n);
      w.look ??= lookOf(w.n); w.shoeNo ??= w.n + shoeing * 3;
      const f = school.get(w.n);
      if (f && f.look !== w.look) {              // a new painting: change into it as soon as it is dry
        if (paints.has(w.look) && !paints.get(w.look).left) {
          const g = makeFish(w.n, paints.get(w.look), w.shoeNo); paints.delete(w.look); g.look = w.look; g.paddle = f.paddle; g.was = f.was;
          retire(w.n, f); school.set(w.n, g); w.squash = 0.4; if (w.mode === 'walk') music.noise('hop');
        } else ask(w.look);
      }
      if (f && f.shoeNo !== w.shoeNo) putOn(school.get(w.n), w.shoeNo);
      if (!f) {
        if (!paints.has(w.look) || paints.get(w.look).left > 0) { ask(w.look); w.shown = false; continue; }
        const g = makeFish(w.n, paints.get(w.look), w.shoeNo); g.look = w.look; school.set(w.n, g); paints.delete(w.look);
        if (w.x > 0 && !S.frozen) { w.mode = 'fall'; w.y = -10; w.vx = w.vy = 0; }      // late, so it drops in from the sky
      }
      w.shown = school.get(w.n).root.visible = true; poseFish(school.get(w.n), w, t);
    }
    ask(lookOf(newest + 1)); ask(lookOf(newest + 2));            // the next two to walk in from the left
    for (const [n, f] of school) if (!S.fish.has(n) && n < newest) {
      retire(n, f); school.delete(n);
    }
  }
  paintLocally();
  if (uploads.length) { const [e, tex] = uploads.shift(); renderer.initTexture(tex); e.left--; }
  placeBubble();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
