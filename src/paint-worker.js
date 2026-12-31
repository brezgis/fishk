// Paints fish off the main thread, so a new fish never stalls the walk.
// Asked for fish n, it answers with that fish's textures as ImageBitmaps,
// already flipped the way WebGL wants them, so the page uploads them as they are.
import { paintFish } from './paint.js';
import { printFor, PRINTS } from './prints.js';

const make = (w, h) => new OffscreenCanvas(w, h);
const bitmap = c => createImageBitmap(c, { imageOrientation: 'flipY' });
const arts = new Map();                          // each museum print is fetched once
const artFor = n => {
  const k = printFor(n);
  if (!arts.has(k)) arts.set(k, fetch(new URL('../' + PRINTS[k].file, import.meta.url)).then(r => r.blob()).then(b => createImageBitmap(b)).catch(() => null));
  return arts.get(k);
};
let chain = Promise.resolve();                   // paint in the order asked
onmessage = ({ data: n }) => {
  chain = chain.then(async () => {
    const f = paintFish(n, make, await artFor(n));
    const [bm, bs, fm, fs] = await Promise.all([f.body.map, f.body.surf, f.fins.map, f.fins.surf].map(bitmap));
    postMessage({ n, ...f, body: { map: bm, surf: bs }, fins: { map: fm, surf: fs } }, [bm, bs, fm, fs]);
  });
};
postMessage('ready');
