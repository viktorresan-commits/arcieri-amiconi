"""Addominali scolpiti: retti a blocchi in rilievo, solchi alle intersezioni tendinee, linea alba incassata.

Nell'atlante il retto dell'addome è quasi una lastra: le intersezioni tendinee sono solo strisce bianche
(il canale dei tendini) sulla superficie, larghe e dritte, e la linea alba una banda bianca larga 2,5 cm
allo stesso livello dei muscoli. Nelle tavole anatomiche (e nel corpo vero) i retti sono divisi da tre
intersezioni (alla punta dello sterno, a metà e all'ombelico): in mezzo i ventri fanno blocchi tondi,
le intersezioni e la linea alba sono solchi stretti, il bordo laterale (linea semilunare) scende verso
gli obliqui. Qui, sulla faccia davanti del retto (gruppo «addome», senza la copertura del pube):

- ogni vertice si alza lungo la normale con una cupola: piena in mezzo al blocco, zero sulle
  intersezioni, sulla linea alba e sul bordo laterale (3,5 mm sopra l'ombelico, meno sotto);
- vicino alle intersezioni scende in un solco di 2,5 mm;
- le strisce bianche delle intersezioni si stringono (resta crema solo il fondo del solco);
- il bordo verso la linea alba si avvicina al centro di 2,5 mm e la linea alba rientra di 2,5 mm: si
  vede una linea stretta in un solco, come nelle tavole.

Le normali cambiano di quanto cambiano quelle calcolate dai triangoli. Le stesse regole (in metri, sulla
posa di riposo) per i tre corpi. Si fa una volta sola: «addome-scolpito» in «ritocchi» la segna (e cambia
l'impronta del file: il telefono riscarica il corpo). Dopo, rifare l'ombra nei solchi (bake_ao.py).

    python3 sculpt_abs.py ../../public/anatomia/corpo-leggero ../../public/anatomia/corpo ../../public/anatomia/corpo-hd
"""
import gzip
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

TAG = "addome-scolpito"
Y_LO, Y_HI = 0.95, 1.27  # m: dal sotto dell'ombelico all'arcata costale
NAVEL = 1.05
ALBA_HALF = 0.013


def gauss(d, s):
    return np.exp(-((d / s) ** 2))


def vertex_normals(P, I):
    fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    vn = np.zeros_like(P)
    for k in range(3):
        np.add.at(vn, I[:, k], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)


def main(base):
    meta = json.load(open(base + ".json"))
    if TAG in meta.get("ritocchi", []):
        print(os.path.basename(base), "già fatto")
        return
    plain, packed = base + ".bin", base + ".bin.gz"
    raw = (np.fromfile(plain, dtype=np.uint8) if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8)).copy()
    st = meta["stride"]
    lo, hi = np.array(meta["lo"]), np.array(meta["hi"])
    G = meta["groups"].index("addome")

    def decode(b):
        rec = raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st].reshape(-1, st)
        P = lo + rec[:, 0:6].copy().view("<u2").astype(np.float64) / 65535.0 * (hi - lo)
        N = rec[:, 6:9].view(np.int8).astype(np.float64) / 127.0
        I = np.frombuffer(raw[b["iOffset"] : b["iOffset"] + b["indices"] * 2].tobytes(), dtype="<u2").reshape(-1, 3).astype(np.int64)
        return rec, P, N, I

    def encode(b, rec, P, N, T=None):
        q = np.clip(np.round((P - lo) / (hi - lo) * 65535.0), 0, 65535).astype("<u2")
        rec[:, 0:6] = q.view(np.uint8).reshape(-1, 6)
        nn = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        rec[:, 6:9] = np.clip(np.round(nn * 127.0), -127, 127).astype(np.int8).view(np.uint8)
        if T is not None:
            rec[:, 15] = T
        raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st] = rec.reshape(-1)

    # il retto: il lotto con più vertici del gruppo (l'altro è la copertura del pube)
    best = None
    for b in meta["batches"]:
        if b["layer"] != "muscle":
            continue
        rec = raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st].reshape(-1, st)
        n = int((rec[:, 12] == G).sum())
        if n and (best is None or n > best[1]):
            best = (b, n)
    b = best[0]
    rec, P, N, I = decode(b)
    T = rec[:, 15].copy()
    rect = (rec[:, 12] == G) & (P[:, 1] > Y_LO - 0.03) & (P[:, 1] < Y_HI + 0.01)
    front = rect & (N[:, 2] > 0.0)
    # intersezioni: le strisce del canale dei tendini sulla faccia davanti
    tend = front & (T > 127) & (P[:, 1] < 1.235) & (np.abs(P[:, 0]) > 0.02)
    tree = cKDTree(P[tend][:, :2])
    d_band = tree.query(P[:, :2])[0]
    # bordo laterale del retto, per fasce di 1 cm
    ax = np.abs(P[:, 0])
    xl = np.zeros(len(P))
    for y in np.arange(Y_LO - 0.03, Y_HI + 0.02, 0.01):
        s = front & (P[:, 1] >= y - 0.01) & (P[:, 1] < y + 0.02)
        if s.sum() < 5:
            continue
        m = (P[:, 1] >= y) & (P[:, 1] < y + 0.01)
        xl[m] = np.percentile(ax[s], 98)
    d_lat = np.maximum(0.0, xl - ax)
    d_mid = np.maximum(0.0, ax - ALBA_HALF)
    # quanto conta la faccia davanti e l'altezza (sfuma ai due capi)
    wf = np.clip(N[:, 2] / 0.5, 0, 1) ** 2
    wy = np.clip((P[:, 1] - (Y_LO - 0.02)) / 0.03, 0, 1) * np.clip((Y_HI - P[:, 1]) / 0.03, 0, 1)
    k = rect * wf * wy
    # prima si leviga la faccia davanti (le piccole pieghe dell'atlante facevano un muscolo stropicciato):
    # Taubin sulle posizioni saldate (i vertici doppi dei bordi restano insieme). Più forte apriva buchi
    # tra la faccia davanti e quella dietro
    key = np.round(P / 1e-5).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    U = P[first].copy()
    ku = np.zeros(len(U))
    np.maximum.at(ku, inv, k)
    E = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    E = inv[E]
    E = E[E[:, 0] != E[:, 1]]
    E = np.unique(np.sort(E, axis=1), axis=0)
    deg = np.zeros(len(U))
    np.add.at(deg, E[:, 0], 1)
    np.add.at(deg, E[:, 1], 1)
    for it in range(24):
        lam = 0.5 if it % 2 == 0 else -0.53
        acc = np.zeros_like(U)
        np.add.at(acc, E[:, 0], U[E[:, 1]])
        np.add.at(acc, E[:, 1], U[E[:, 0]])
        L = acc / np.maximum(deg, 1)[:, None] - U
        U += (lam * ku)[:, None] * L
    Ps = U[inv]
    Ns = vertex_normals(Ps, I)
    b0 = np.where(P[:, 1] > NAVEL, 0.0055, 0.003)
    dome = b0 * (1 - gauss(d_band, 0.012)) * (1 - gauss(d_mid, 0.011)) * (1 - gauss(d_lat, 0.013))
    groove = 0.0032 * gauss(d_band, 0.0055) * (P[:, 1] < 1.235)
    h = (dome - groove) * k
    # spostamento lungo la normale della superficie levigata (quella del file per i vertici fuori zona)
    Nd = np.where((k > 0)[:, None], Ns, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9))
    newP = Ps + Nd * h[:, None]
    # bordo verso la linea alba un poco più vicino al centro
    shift = 0.0025 * gauss(ax - 0.022, 0.012) * k
    newP[:, 0] -= np.sign(P[:, 0]) * shift
    # strisce bianche più strette: resta crema il fondo del solco
    t = T[rect].astype(np.float64) / 255.0
    T2 = T.copy()
    T2[rect] = np.round(np.clip((t - 0.45) / 0.4, 0, 1) * 255).astype(np.uint8)
    vn0 = vertex_normals(P, I)
    vn1 = vertex_normals(newP, I)
    moved = np.linalg.norm(newP - P, axis=1) > 1e-6
    newN = N.copy()
    newN[moved] = N[moved] + (vn1[moved] - vn0[moved])
    encode(b, rec, newP, newN, T2)
    print(os.path.basename(base), "retto: vertici mossi", int(moved.sum()), "rilievo max %.1f mm, solco max %.1f mm" % (h.max() * 1000, -h.min() * 1000), "intersezioni", int(tend.sum()))

    # linea alba: la striscia del canale dei tendini senza gruppo, sul mezzo dell'addome, rientra
    for b in meta["batches"]:
        if b["layer"] != "muscle":
            continue
        rec, P, N, I = decode(b)
        zone = (rec[:, 12] == 0) & (np.abs(P[:, 0]) < 0.03) & (P[:, 1] > Y_LO - 0.03) & (P[:, 1] < Y_HI + 0.01) & (P[:, 2] > 0.03)
        alba = zone & (rec[:, 15] > 127)
        # solo la striscia della linea alba (tutta canale dei tendini), non le altre fasce che passano di lì
        if alba.sum() < 20 or alba.sum() < 0.6 * zone.sum():
            continue
        wy = np.clip((P[:, 1] - (Y_LO - 0.03)) / 0.03, 0, 1) * np.clip((Y_HI + 0.01 - P[:, 1]) / 0.03, 0, 1)
        newP = P.copy()
        newP[alba, 2] -= 0.0025 * wy[alba]
        encode(b, rec, newP, N)
        print("  linea alba: vertici", int(alba.sum()))

    meta.setdefault("ritocchi", []).append(TAG)
    with open(base + ".json", "w") as f:
        f.write(json.dumps(meta, ensure_ascii=False))
    if os.path.exists(plain):
        raw.tofile(plain)
    if os.path.exists(packed):
        with gzip.GzipFile(packed, "wb", compresslevel=9, mtime=0) as f:
            f.write(raw.tobytes())


if __name__ == "__main__":
    for b in sys.argv[1:]:
        main(b)
