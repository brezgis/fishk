"""Cut a stretch out of a recording and find when its beats fall.

The tracker follows note onsets around a tempo curve given by hand, keeps every nth
beat as a footstep, and irons out the jitter so the fish do not twitch.

usage: python3 -I tools/find_beats.py in.mp3 audio/name.mp3 name start end every "0:108 60:120" [fade_out]
Writes the cut and prints the steps with how loud each group of eight is (for writing the dance).
"""
import sys, json, subprocess, site
site.addsitedir(site.getusersitepackages())
import numpy as np, scipy.signal as ss
src, out, name, a, z, every, curve = sys.argv[1:8]; a, z, every = float(a), float(z), int(every); fade = float(sys.argv[8]) if len(sys.argv) > 8 else 0.05
curve = np.array([[float(v) for v in p.split(':')] for p in curve.split()])
sr, hop = 22050, 256; fr = sr / hop
def read(f, *cut): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', f, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)
# the quiet parts come up a little, so nobody reaches for the volume, and every song ends up equally loud
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-t', str(z - a), '-i', src, '-af', f'compand=attacks=0.4:decays=1.5:points=-80/-70|-45/-30|-30/-22|-12/-12|0/-3:gain=0,loudnorm=I=-18:TP=-1.5:LRA=14,afade=t=in:d=0.04,afade=t=out:st={z - a - fade}:d={fade}', '-ar', '44100', '-b:a', '128k', '-map_metadata', '-1', out], check=True)
y = read(out)
_, _, Z = ss.stft(y, sr, nperseg=2048, noverlap=2048 - hop); M = np.log1p(200 * np.abs(Z)); D = np.maximum(0, np.diff(M, axis=1))
def onsets(lo, hi): f = D[lo:hi].sum(0); f = np.maximum(f - ss.medfilt(f, 41), 0); return ss.fftconvolve(f / f.std(), np.hanning(7) / 3.5, 'same')
env, low = onsets(5, 400), onsets(3, 24); n = len(env)
period = 60 / np.interp(np.arange(n) / fr + a, curve[:, 0], curve[:, 1]) * fr
score, back = env.copy(), -np.ones(n, int)
for i in range(int(period[0] * 1.5), n):
    L = np.arange(int(period[i] * .8), int(period[i] * 1.25)); L = L[L <= i]; c = score[i - L] - 40 * np.log(L / period[i]) ** 2; j = c.argmax(); score[i] += c[j]; back[i] = i - L[j]
i = n - 1 - np.argmax(score[::-1][:int(2 * fr)]); b = []
while i >= 0: b.append(i); i = back[i]
b = np.array(b[::-1]); strength = [np.mean([low[max(0, k - 2):k + 3].max() for k in b[p::every]]) for p in range(every)]
raw = b[int(np.argmax(strength))::every] / fr; k = np.arange(len(raw)); sm = raw.copy()
for i in k:
    w = np.exp(-.5 * ((k - i) / 2.2) ** 2); sm[i] = np.polyfit(k - i, raw, 2, w=np.sqrt(w))[-1]
keep = sm > 0.04; sm = sm[keep]; near = np.array([env[max(0, int(t * fr) - 3):int(t * fr) + 4].max() for t in sm])
offs = np.arange(-12, 13); prof = [np.mean([env[min(n - 1, max(0, int(round(t * fr)) + o))] for t in sm]) for o in offs]
db = 20 * np.log10(np.sqrt(ss.fftconvolve(y ** 2, np.ones(sr // 2) / (sr // 2), 'same').clip(1e-9)))
print(name, 'steps', len(sm), 'phase strength', np.round(strength, 2), 'smoothing ms', round(1000 * (sm - raw[keep]).std()), 'onset peak offset ms', round(1000 * offs[int(np.argmax(prof))] / fr), 'contrast', round(max(prof) / np.median(prof), 1), 'spm', [int(60 / d) for d in np.diff(sm)[::10]])
print('  dB per 8 steps', [int(np.mean([db[min(len(db) - 1, int(t * sr))] for t in sm[q:q + 8]])) for q in range(0, len(sm), 8)], 'last onsets', [round(p / fr, 2) for p in ss.find_peaks(env, height=1.5, distance=8)[0][-8:]], 'dur', round(len(y) / sr, 1))
json.dump(sm.round(3).tolist(), open(out.replace('.mp3', '.beats.json'), 'w'))
