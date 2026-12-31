"""Split the Bliss photo into tone maps: sky, three cloud layers, and ground.

Everything is stored as a tone from 0 to 1. The page maps tones onto its own
hand-picked colour ramps, so the photo supplies the light and the page the colour.

usage: python3 -I tools/bake_hill.py photo.jpg src/hill-data.js [debug_dir]
"""
import sys, io, json, base64, site
site.addsitedir(site.getusersitepackages())  # so `python3 -I` still finds numpy
import numpy as np
from PIL import Image
from scipy import ndimage

W, H = 240, 135          # pixel-art grid
PAD = 30                 # empty sky added to the cloud loop so it wraps cleanly
LAYER_CUTS = (0.26, 0.50) # cloud blobs are sorted into near / middle / far by height

src, out = sys.argv[1], sys.argv[2]
dbg = sys.argv[3] if len(sys.argv) > 3 else None

im = np.asarray(Image.open(src).convert("RGB")).astype(np.float64)
h, w, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]
yy, xx = np.mgrid[0:h, 0:w]

# ---- ground mask: grass is green-dominant, far mountains are dark and low
grass = g > b + 12
mount = (im.max(axis=2) < 165) & (yy > 0.52 * h)
cand = ndimage.binary_opening(grass | mount, iterations=2)
lab, n = ndimage.label(cand)
sizes = ndimage.sum(cand, lab, range(1, n + 1))
cand = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 400])
top = np.where(cand.any(axis=0), cand.argmax(axis=0), h)
top = ndimage.median_filter(top, size=9, mode="nearest")
ground = yy >= top[None, :]

# ---- clear-sky model: cubic polynomial in (x, y), fitted robustly
u, v = xx / w - 0.5, yy / h - 0.5
terms = [u**i * v**j for i in range(4) for j in range(4 - i)]
A = np.stack(terms, axis=-1)
clear = (~ground) & (b - r > 120)
sky = np.zeros_like(im)
for it in range(4):
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A[clear], im[..., c][clear], rcond=None)
        sky[..., c] = A @ coef
    clear = (~ground) & (np.abs(r - sky[..., 0]) < 10)
sky = np.clip(sky, 0, 255)

# ---- clouds: how far each sky pixel sits between clear sky and white
alpha = np.clip((r - sky[..., 0] - 6) / (248 - sky[..., 0]), 0, 1)
alpha[ground] = 0
a3 = alpha[..., None]
ccol = np.where(a3 > 0.08, (im - (1 - a3) * sky) / np.maximum(a3, 1e-3), 255.0)
ccol = np.clip(ccol, 0, 255)

def down(arr):
    """Area-average an (h, w[, c]) float array down to the pixel grid."""
    chans = arr[..., None] if arr.ndim == 2 else arr
    res = [np.asarray(Image.fromarray(chans[..., c].astype(np.float32), "F")
                      .resize((W, H), Image.BOX)) for c in range(chans.shape[-1])]
    res = np.stack(res, axis=-1).astype(np.float64)
    return res[..., 0] if arr.ndim == 2 else res

LUM = np.array([0.30, 0.59, 0.11])

# ---- ground: tone from the photo's light, plus a flag for the far blue mountains
gm = down(ground.astype(float))
gmask = gm >= 0.5
glum = down((im @ LUM) * ground) / np.maximum(gm, 1e-3)
lo, hi = np.percentile(glum[gmask], [1.5, 99.7])
glum_fill = np.where(gmask, glum, 0.0)   # smooth the grass a little, without sky bleeding in
wsum = ndimage.gaussian_filter(gmask * 1.0, (0.7, 1.6))
glum = np.where(gmask, ndimage.gaussian_filter(glum_fill, (0.7, 1.6)) / np.maximum(wsum, 1e-3), glum)
gtone = np.clip((glum - lo) / (hi - lo), 0, 1)
gtone = gtone + 0.10 * np.sin(2 * np.pi * (gtone - 0.5)) * -0.5   # gentle S-curve
far = down(((b > g + 4) & ground).astype(float)) / np.maximum(gm, 1e-3) > 0.5
far &= (np.mgrid[0:H, 0:W][0] < 0.78 * H)
mlum = glum[far & gmask]
if mlum.size:
    gtone[far] = np.clip((glum[far] - mlum.min()) / (np.ptp(mlum) + 1e-6), 0, 1)

# ---- sky: tone 0 is the deep blue overhead, 1 the pale air at the horizon
slum = down(sky @ LUM)
vis = ~gmask
skytone = np.clip((slum - slum[vis].min()) / (np.ptp(slum[vis]) + 1e-6), 0, 1)

# ---- clouds: sort each blob into a depth layer by how high it floats
core = ndimage.binary_opening(alpha > 0.30, iterations=1)
lab, n = ndimage.label(core)
cy = np.array(ndimage.center_of_mass(core, lab, range(1, n + 1)))[:, 0] / h
layer_of_blob = np.digitize(cy, LAYER_CUTS)            # 0 near/high, 2 far/low
_, (iy, ix) = ndimage.distance_transform_edt(lab == 0, return_indices=True)
layer_full = layer_of_blob[lab[iy, ix] - 1]

ctone_full = np.clip(((ccol @ LUM) - 150) / 100, 0, 1)
fade = np.clip(np.minimum(np.arange(W), W - 1 - np.arange(W)) / 8.0, 0, 1)
P = W + PAD
layers = []
for k in range(3):
    ak = alpha * (layer_full == k)
    a = down(ak)
    tone = down(ctone_full * ak) / np.maximum(a, 1e-3)
    tone[a < 0.02] = 1
    a = a * fade[None, :]
    A2 = np.zeros((H, P)); A2[:, :W] = a
    T2 = np.ones((H, P)); T2[:, :W] = tone
    # relief: light comes from the upper left, so lower-right flanks fall into shade
    soft = ndimage.gaussian_filter(A2, 1.6, mode=("nearest", "wrap"))
    d = np.roll(soft, (3, 1), axis=(0, 1)) - np.roll(soft, (-3, -1), axis=(0, 1))
    body = ndimage.gaussian_filter(A2, 3.0, mode=("nearest", "wrap"))
    T2 = np.clip(T2 - 2.4 * np.maximum(d, 0) * np.sqrt(body) + 0.25 * np.maximum(-d, 0), 0, 1)
    glow = ndimage.gaussian_filter(A2, (4.0, 6.0), mode=("nearest", "wrap"))
    layers.append(np.dstack([T2, A2, np.clip(glow * 1.4, 0, 1)]) * 255)

def png(arr, mode):
    buf = io.BytesIO()
    Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), mode).save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

groundRGB = np.dstack([gtone, far * 1.0, gmask * 1.0]) * 255
data = dict(w=W, h=H, period=P,
            sky=png(skytone * 255, "L"), ground=png(groundRGB, "RGB"),
            clouds=[png(L, "RGB") for L in layers])
with open(out, "w") as f:
    f.write("// generated by tools/bake_hill.py\nwindow.HILL = " + json.dumps(data) + ";\n")
print("data.js", len(json.dumps(data)) // 1024, "KB; blobs per layer", np.bincount(layer_of_blob, minlength=3))
