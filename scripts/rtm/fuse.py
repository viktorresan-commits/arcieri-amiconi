"""MediaPipe + RTMW nel formato dell'app (133 punti). Stesse regole di src/lib/arcieri/rtm-fuse.ts.

uso: python3 -I fuse.py <id> <tag rtm> <uscita.json> [--face]
"""
import json
import sys

import numpy as np
import os

BASE = os.environ.get("RTM_DIR", "rtmeval")  # fotogrammi in BASE/frames/<id>/f0001.jpg, risultati in BASE/out

MP2C = {0: 0, 2: 1, 5: 2, 7: 3, 8: 4, 11: 5, 12: 6, 13: 7, 14: 8, 15: 9, 16: 10, 23: 11, 24: 12, 25: 13, 26: 14, 27: 15, 28: 16,
        29: 19, 30: 22, 31: 17, 32: 20}
# occhi e bocca del corpo MediaPipe dai 68 punti del viso (23 + indice iBUG)
MPFACE = {1: 42, 3: 45, 4: 39, 6: 36, 9: 48, 10: 54}
# nocche del corpo MediaPipe dai 21 punti della mano: mignolo, indice, pollice
MPHAND = {17: (91, 17), 19: (91, 5), 21: (91, 2), 18: (112, 17), 20: (112, 5), 22: (112, 2)}
PARENT = {13: 11, 14: 12, 15: 13, 16: 14, 25: 23, 26: 24, 27: 25, 28: 26}
# 58 punti del viso dell'app (FACE_IDS di MediaPipe) dai 68 iBUG: un indice o la media di due
FACE58 = [48, 59, (59, 58), 58, (58, 57), 57, (57, 56), 56, (56, 55), 55, 54, 53, (53, 52), 52, (52, 51), 51, (51, 50), 50, (50, 49), 49,
          30, 30, 29, 28, 31, 35,
          36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47,
          17, 19, 21, 22, 24, 26,
          8, 7, (7, 6), 6, 5, 4, 3, 9, (9, 10), 10, 11, 12, 13, None]


def vis(s):
    return float(min(1.0, max(0.0, s / 0.8)))


def fuse(mpf, K, S, W, H, face=False):
    if np.isnan(K[0, 0]) or S[5:13].mean() < 0.3:
        return mpf  # niente lettura RTMW utile: resta MediaPipe
    P = lambda c: {"x": float(K[c, 0] / W), "y": float(K[c, 1] / H)}
    if mpf is None:
        out = [{"x": 0.0, "y": 0.0, "z": 0.0, "visibility": 0.0} for _ in range(133)]
    else:
        out = [dict(p) for p in mpf]
    sh = np.array([(K[5, 0] + K[6, 0]) / 2, (K[5, 1] + K[6, 1]) / 2])
    hp = np.array([(K[11, 0] + K[12, 0]) / 2, (K[11, 1] + K[12, 1]) / 2])
    torso = max(20.0, float(np.hypot(*(sh - hp))))
    moved = set()
    for i, c in MP2C.items():
        if S[c] < 0.3:
            continue
        q = out[i]
        if mpf is not None:
            d = np.hypot(q["x"] * W - K[c, 0], q["y"] * H - K[c, 1])
            if d > 0.2 * torso:
                moved.add(i)
        q.update(P(c))
        q["visibility"] = vis(S[c])
    for i, c in MPFACE.items():
        c = 23 + c
        if S[c] >= 0.3:
            out[i].update(P(c))
            out[i]["visibility"] = vis(S[c])
    for i, (base, k) in MPHAND.items():
        if S[base:base + 21].mean() >= 0.35:
            out[i].update(P(base + k))
            out[i]["visibility"] = vis(S[base + k])
    # dove MediaPipe aveva sbagliato il punto, la sua profondità non vale: si prende quella del punto padre
    for i in sorted(moved):
        p = PARENT.get(i)
        for k in ("xw", "yw", "zw"):
            out[i].pop(k, None)
        if p is not None:
            out[i]["z"] = out[p].get("z", 0.0)
    if mpf is None:
        for i in range(33):
            out[i]["z"] = 0.0
    # mani: 21 + 21 punti RTMW (profondità delle dita da MediaPipe se la sua mano c'era, altrimenti piatta)
    for slot, base, wr in ((33, 91, 15), (54, 112, 16)):
        if S[base:base + 21].mean() < 0.35:
            continue
        had = mpf is not None and mpf[slot]["visibility"] > 0 and np.hypot(mpf[slot]["x"] * W - K[base, 0], mpf[slot]["y"] * H - K[base, 1]) < 0.15 * torso
        for k in range(21):
            z = mpf[slot + k].get("z", 0.0) if had else 0.0
            out[slot + k] = {"x": float(K[base + k, 0] / W), "y": float(K[base + k, 1] / H), "z": z, "visibility": max(0.55, vis(S[base + k]))}
    if face and S[23:91].mean() >= 0.4:
        for j, f in enumerate(FACE58):
            if f is None:  # fronte: sopra le sopracciglia, quanto il naso sta sotto
                br = (K[23 + 19] + K[23 + 24]) / 2
                xy = br + (br - K[23 + 30]) * 0.9
                s = min(S[23 + 19], S[23 + 24])
            elif isinstance(f, tuple):
                xy = (K[23 + f[0]] + K[23 + f[1]]) / 2
                s = min(S[23 + f[0]], S[23 + f[1]])
            else:
                xy = K[23 + f]
                s = S[23 + f]
            out[75 + j] = {"x": float(xy[0] / W), "y": float(xy[1] / H), "z": 0.0, "visibility": vis(s)}
    return out


def main():
    vid, tag, dst = sys.argv[1], sys.argv[2], sys.argv[3]
    mp = json.load(open(f"{BASE}/out/{vid}_mp.json"))
    r = np.load(f"{BASE}/out/{vid}_{tag}.npz")
    W, H = int(r["W"]), int(r["H"])
    out = [fuse(mp[i], r["kp"][i], r["sc"][i], W, H, "--face" in sys.argv) for i in range(len(mp))]
    json.dump(out, open(dst, "w"))
    print(dst, sum(1 for f in out if f), "fotogrammi")


main()
