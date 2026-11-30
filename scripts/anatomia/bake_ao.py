"""Ombra nei solchi (occlusione ambientale) del corpo anatomico, calcolata una volta sola.

Per ogni vertice di ossa, muscoli e nervi si guarda quanta luce arriva da sopra la superficie: si tirano
raggi verso l'esterno (distribuiti come la luce diffusa, più fitti attorno alla normale) e si conta quanti
incontrano un altro muscolo o un osso entro 6 cm. Nei solchi tra un muscolo e l'altro (addominali, tra
pettorale e deltoide, tra i ventri delle cosce) il valore scende: l'app li scurisce e i volumi si leggono.

Solo ombra vicina e solo tra parti che restano vicine anche in movimento: il corpo è nella posizione
anatomica (braccia lungo i fianchi), quindi il braccio non fa ombra sul busto né una gamba sull'altra
(alzando il braccio per tirare quell'ombra sarebbe rimasta sul fianco).

Le superfici diventano una griglia di celle da 3 mm (punti presi su ogni triangolo). Il risultato si
ammorbidisce sui vicini del mesh e si scrive in <corpo>-ao.bin: un byte per vertice, nell'ordine dei
vertici del file del corpo (la pelle vale 255). Il file del corpo non cambia.

    python3 bake_ao.py ../../public/anatomia/corpo-leggero ../../public/anatomia/corpo ../../public/anatomia/corpo-hd
"""
import gzip
import json
import os
import sys
import time

import numpy as np

VOX = 0.003  # m
R = 0.06  # m: ombra solo da quello che sta entro 6 cm
LIFT = 0.006  # m: i raggi partono appena sopra la superficie, lungo la normale (fuori dalla sua stessa cella)
T0 = 0.0
STEP = 0.003
RAYS = 40
SMOOTH = 2

# parti del corpo: l'ombra conta solo tra parti ammesse (vedi sopra)
PART_BITS = {"tronco": 1, "clav_L": 2, "clav_R": 4, "braccio_L": 8, "braccio_R": 16, "gamba_L": 32, "gamba_R": 64}
ALLOWED = {
    1: 1 | 2 | 4 | 32 | 64,
    2: 1 | 2 | 4 | 8,
    4: 1 | 2 | 4 | 16,
    8: 8 | 2,
    16: 16 | 4,
    32: 32 | 1,
    64: 64 | 1,
}


def part_of(seg):
    if seg in ("bacino", "torace", "testa"):
        return PART_BITS["tronco"]
    if seg.startswith("clav_"):
        return PART_BITS[seg]
    side = seg[-1]
    if seg.split("_")[0] in ("omero", "avambr", "mano", "dita", "pollice"):
        return PART_BITS["braccio_" + side]
    if seg.split("_")[0] in ("coscia", "gamba", "piede"):
        return PART_BITS["gamba_" + side]
    return PART_BITS["tronco"]


def load(base):
    meta = json.load(open(base + ".json"))
    plain, packed = base + ".bin", base + ".bin.gz"
    raw = np.fromfile(plain, dtype=np.uint8) if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8)
    return meta, raw


def fib_hemisphere(n):
    """direzioni con densità ∝ coseno attorno a z (luce diffusa)"""
    i = np.arange(n) + 0.5
    r = np.sqrt(i / n)
    phi = i * np.pi * (3 - np.sqrt(5))
    return np.stack([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - r * r)], 1)


def main(base):
    t_start = time.time()
    meta, raw = load(base)
    st = meta["stride"]
    lo, hi = np.array(meta["lo"]), np.array(meta["hi"])
    segs = meta["segments"]
    seg_part = np.array([part_of(s) for s in segs] + [1] * (256 - len(segs)), dtype=np.uint8)
    n_tot = sum(b["vertices"] for b in meta["batches"])
    ao = np.full(n_tot, 255, dtype=np.uint8)

    batches = []
    base_i = 0
    for b in meta["batches"]:
        rec = raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st].reshape(-1, st)
        P = lo + rec[:, 0:6].copy().view("<u2").astype(np.float64) / 65535.0 * (hi - lo)
        N = rec[:, 6:9].view(np.int8).astype(np.float64) / 127.0
        nl = np.linalg.norm(N, axis=1, keepdims=True)
        N = np.where(nl > 1e-3, N / np.maximum(nl, 1e-6), np.array([[0.0, 1.0, 0.0]]))
        ja, jb, w = rec[:, 9], rec[:, 10], rec[:, 11]
        dom = np.where(w >= 128, ja, jb)
        I = np.frombuffer(raw[b["iOffset"] : b["iOffset"] + b["indices"] * 2].tobytes(), dtype="<u2").reshape(-1, 3).astype(np.int64)
        batches.append(dict(layer=b["layer"], base=base_i, P=P, N=N, part=seg_part[dom], I=I))
        base_i += b["vertices"]

    # griglia delle celle occupate (bit della parte), da punti presi su ogni triangolo di ossa e muscoli
    g0 = lo - 0.02
    dims = np.ceil((hi - lo + 0.04) / VOX).astype(int)
    grid = np.zeros(dims, dtype=np.uint8)
    for bt in batches:
        if bt["layer"] not in ("bone", "muscle"):
            continue
        P, I, part = bt["P"], bt["I"], bt["part"]
        A, B, C = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
        L = np.maximum(np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(C - B, axis=1)), np.linalg.norm(A - C, axis=1))
        k = np.clip(np.ceil(L / (VOX * 0.8)).astype(int), 1, 40)
        tp = part[I[:, 0]]
        for kk in np.unique(k):
            sel = np.nonzero(k == kk)[0]
            u, v = np.meshgrid(np.arange(kk + 1), np.arange(kk + 1), indexing="ij")
            m = (u + v) <= kk
            bu, bv = (u[m] / kk), (v[m] / kk)
            for c0 in range(0, len(sel), 20000):
                s = sel[c0 : c0 + 20000]
                pts = A[s, None, :] * (1 - bu - bv)[None, :, None] + B[s, None, :] * bu[None, :, None] + C[s, None, :] * bv[None, :, None]
                ijk = np.floor((pts - g0) / VOX).astype(int).reshape(-1, 3)
                pp = np.repeat(tp[s], m.sum())
                ok = np.all((ijk >= 0) & (ijk < dims), axis=1)
                np.bitwise_or.at(grid, (ijk[ok, 0], ijk[ok, 1], ijk[ok, 2]), pp[ok])
    print(f"{os.path.basename(base)}: griglia {dims.tolist()} piene {np.count_nonzero(grid)} ({time.time() - t_start:.0f}s)")

    H = fib_hemisphere(RAYS)
    ts = np.arange(T0, R + 1e-9, STEP)
    fall = 1.0 - ts / R  # vicino pesa di più
    rng = np.random.default_rng(7)
    for bt in batches:
        if bt["layer"] == "skin":
            continue
        P, N, part = bt["P"], bt["N"], bt["part"]
        n = len(P)
        occ = np.zeros(n)
        allowed = np.array([ALLOWED.get(int(p), 1) for p in range(256)], dtype=np.uint8)[part]
        for c0 in range(0, n, 4000):
            sl = slice(c0, min(n, c0 + 4000))
            n0 = N[sl]
            # terna attorno alla normale, girata a caso per vertice (niente disegni regolari)
            a = np.where(np.abs(n0[:, :1]) < 0.9, np.array([[1.0, 0, 0]]), np.array([[0, 1.0, 0]]))
            t1 = np.cross(n0, a)
            t1 /= np.linalg.norm(t1, axis=1, keepdims=True)
            t2 = np.cross(n0, t1)
            ang = rng.uniform(0, 2 * np.pi, len(n0))[:, None]
            t1, t2 = t1 * np.cos(ang) + t2 * np.sin(ang), -t1 * np.sin(ang) + t2 * np.cos(ang)
            D = H[None, :, 0:1] * t1[:, None, :] + H[None, :, 1:2] * t2[:, None, :] + H[None, :, 2:3] * n0[:, None, :]  # m x RAYS x 3
            hit_w = np.zeros((len(n0), RAYS))
            alive = np.ones((len(n0), RAYS), dtype=bool)
            al = allowed[sl][:, None]
            for ti, t in enumerate(ts):
                q = (P[sl] + n0 * LIFT)[:, None, :] + D * t
                ijk = np.floor((q - g0) / VOX).astype(int)
                ok = np.all((ijk >= 0) & (ijk < dims), axis=2)
                ijk = np.clip(ijk, 0, dims - 1)
                cell = grid[ijk[..., 0], ijk[..., 1], ijk[..., 2]]
                hit = ok & alive & ((cell & al) != 0)
                hit_w[hit] = fall[ti]
                alive &= ~hit
            occ[sl] = hit_w.mean(1)
        # ammorbidito sui vicini del mesh
        I = bt["I"]
        for _ in range(SMOOTH):
            acc = occ.copy()
            cnt = np.ones(n)
            for e0, e1 in ((0, 1), (1, 2), (2, 0)):
                np.add.at(acc, I[:, e0], occ[I[:, e1]])
                np.add.at(cnt, I[:, e0], 1)
                np.add.at(acc, I[:, e1], occ[I[:, e0]])
                np.add.at(cnt, I[:, e1], 1)
            occ = acc / cnt
        vis = np.clip(1.0 - occ * 1.6, 0.0, 1.0)
        ao[bt["base"] : bt["base"] + n] = np.round(vis * 255).astype(np.uint8)
        print(f"  {bt['layer']:6s} {n:6d} vertici  luce media {vis.mean():.2f}  p10 {np.percentile(vis, 10):.2f} ({time.time() - t_start:.0f}s)")
    ao.tofile(base + "-ao.bin")
    print(f"  scritto {base}-ao.bin ({len(ao)} byte)")


if __name__ == "__main__":
    for b in sys.argv[1:]:
        main(b)
