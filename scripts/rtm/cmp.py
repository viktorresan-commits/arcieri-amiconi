"""Confronto MediaPipe / RTMPose: tremolio, disaccordo, mani, scambi sinistra-destra; immagini dei fotogrammi più diversi."""
import json
import sys

import cv2
import numpy as np

BASE = os.environ.get("RTM_DIR", "rtmeval")  # fotogrammi in BASE/frames/<id>/f0001.jpg, risultati in BASE/out

# indice MediaPipe -> indice COCO-WholeBody
MP2C = {0: 0, 2: 1, 5: 2, 7: 3, 8: 4, 11: 5, 12: 6, 13: 7, 14: 8, 15: 9, 16: 10, 23: 11, 24: 12, 25: 13, 26: 14, 27: 15, 28: 16}
NAMES = {11: "spallaS", 12: "spallaD", 13: "gomitoS", 14: "gomitoD", 15: "polsoS", 16: "polsoD", 23: "ancaS", 24: "ancaD", 25: "ginocchioS", 26: "ginocchioD", 27: "cavigliaS", 28: "cavigliaD"}
LINKS = [(11, 13), (13, 15), (12, 14), (14, 16), (11, 12), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28)]


def load(vid):
    mp = json.load(open(f"{BASE}/out/{vid}_mp.json"))
    import os
    r = np.load(f"{BASE}/out/{vid}_{os.environ.get('TAG', 'rtm')}.npz")
    W, H = int(r["W"]), int(r["H"])
    n = len(mp)
    A = np.full((n, 33, 2), np.nan)
    Av = np.zeros((n, 33))
    hand_mp = np.zeros((n, 2))
    for i, f in enumerate(mp):
        if not f:
            continue
        for j in range(33):
            A[i, j] = [f[j]["x"] * W, f[j]["y"] * H]
            Av[i, j] = f[j]["visibility"]
        hand_mp[i] = [f[33]["visibility"] > 0, f[54]["visibility"] > 0]
    return mp, A, Av, r["kp"], r["sc"], W, H, hand_mp


def jitter(X):
    d2 = X[2:] - 2 * X[1:-1] + X[:-2]
    m = np.linalg.norm(d2, axis=-1)
    return np.nanmedian(m), np.nanpercentile(m, 95)


def main(vids):
    tot = {}
    for vid in vids:
        mp, A, Av, K, S, W, H, hand_mp = load(vid)
        n = len(mp)
        print(f"\n== {vid}  {n} fotogrammi, MediaPipe trova la persona in {np.sum(~np.isnan(A[:, 11, 0]))}")
        rows = []
        for j, nm in NAMES.items():
            a = A[:, j]
            b = K[:, MP2C[j]]
            ja = jitter(a)
            jb = jitter(b)
            dis = np.linalg.norm(a - b, axis=-1)
            rows.append((nm, ja[0], jb[0], ja[1], jb[1], np.nanmedian(dis), np.nanpercentile(dis, 95), np.nanmedian(Av[:, j]), np.median(S[:, MP2C[j]])))
            tot.setdefault(nm, []).append((ja[0], jb[0], ja[1], jb[1]))
        print(f"{'punto':12s} trem.MP trem.RTM  p95MP p95RTM | disacc.med p95 | vis.MP score.RTM")
        for r in rows:
            print(f"{r[0]:12s} {r[1]:6.2f} {r[2]:7.2f} {r[3]:7.2f} {r[4]:6.2f} | {r[5]:8.1f} {r[6]:5.1f} | {r[7]:.2f} {r[8]:.2f}")
        # mani: MediaPipe (hand landmarker) vs RTMPose (punteggio medio dei 21 punti)
        hs = np.stack([S[:, 91:112].mean(1), S[:, 112:133].mean(1)], 1)
        print("mani trovate  MP S/D:", hand_mp.mean(0).round(2), " RTM (punteggio>0.5) S/D:", (hs > 0.5).mean(0).round(2), " punteggio medio", hs.mean(0).round(2))
        # scambi sinistra/destra improvvisi (spalle che si invertono da un fotogramma all'altro)
        def swaps(X, a, b):
            dx = X[:, a, 0] - X[:, b, 0]
            s = np.sign(dx)
            big = np.abs(dx) > 20
            return int(np.sum((s[1:] != s[:-1]) & big[1:] & big[:-1]))
        print("scambi spalle  MP", swaps(A, 11, 12), " RTM", swaps(K, 5, 6), "| polsi MP", swaps(A, 15, 16), " RTM", swaps(K, 9, 10))
    print("\n== media sui video (tremolio mediano / p95, px su 960)")
    for nm, v in tot.items():
        v = np.array(v)
        print(f"{nm:12s} MP {v[:, 0].mean():5.2f}/{v[:, 2].mean():5.2f}   RTM {v[:, 1].mean():5.2f}/{v[:, 3].mean():5.2f}")


if __name__ == "__main__":
    main(sys.argv[1:])
