"""Fibre del retto dell'addome lisce, come negli altri muscoli.

Le coordinate delle fibre (lungo e di traverso, canali 13 e 14) sono state calcolate su un retto ancora
stropicciato; poi «sculpt_abs.py» ha levigato la faccia davanti e spostato i vertici di qualche millimetro
lungo la superficie senza ricalcolarle. Rispetto alla nuova forma le coordinate restavano mosse a caso
(di traverso: un terzo della distanza tra due fibre): le righe delle fibre e l'immagine dei fasci si
spezzavano a ogni triangolo e il retto sembrava fatto di piume e schegge, diverso da tutti gli altri muscoli.

Qui, per ciascun retto (destro e sinistro), le due coordinate tornano funzioni lineari della posizione:
si prende la retta che meglio le spiega (minimi quadrati, la direzione delle fibre e quella di traverso di
prima) e si rifanno su quella. Le strisce delle tre intersezioni tendinee non stanno più nei vertici: le
disegna la scheda grafica sulla nuova coordinata lungo le fibre (stesse altezze), strette e con il bordo pulito.

    python3 fibre_retto.py ../../public/anatomia/corpo-leggero ../../public/anatomia/corpo ../../public/anatomia/corpo-hd

Dopo, rifare la copertura del pube (add_pube.py --rifai) e l'ombra nei solchi (bake_ao.py).
"""
import gzip
import json
import os
import sys

import numpy as np

TAG = "retto-fibre"
SMOOTH_N = 4  # passate di media delle normali sui vicini


def load(base):
    meta = json.load(open(base + ".json"))
    plain, packed = base + ".bin", base + ".bin.gz"
    raw = (np.fromfile(plain, dtype=np.uint8) if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8)).copy()
    return meta, raw


def save(base, meta, raw):
    with open(base + ".json", "w") as f:
        f.write(json.dumps(meta, ensure_ascii=False))
    if os.path.exists(base + ".bin"):
        raw.tofile(base + ".bin")
    if os.path.exists(base + ".bin.gz"):
        with gzip.GzipFile(base + ".bin.gz", "wb", compresslevel=9, mtime=0) as f:
            f.write(raw.tobytes())


def rectus(meta, raw):
    """lotto del retto (il più grande del gruppo «addome», non la copertura del pube), record e posizioni"""
    st = meta["stride"]
    lo, hi = np.array(meta["lo"]), np.array(meta["hi"])
    G = meta["groups"].index("addome")
    best = None
    for b in meta["batches"]:
        if b["layer"] != "muscle" or b.get("parte") == "pube":
            continue
        rec = raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st].reshape(-1, st)
        n = int((rec[:, 12] == G).sum())
        if n and (best is None or n > best[1]):
            best = (b, n)
    b = best[0]
    rec = raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st].reshape(-1, st)
    P = lo + rec[:, 0:6].copy().view("<u2").astype(np.float64) / 65535.0 * (hi - lo)
    return b, rec, P, rec[:, 12] == G


def models(P, rec, sel):
    """per i due retti (x > 0 e x < 0): coefficienti lineari di lungo (13) e traverso (14)"""
    X = np.c_[P, np.ones(len(P))]
    out = {}
    for side, m in (("L", sel & (P[:, 0] > 0)), ("R", sel & (P[:, 0] <= 0))):
        out[side] = {ch: np.linalg.lstsq(X[m], rec[m, ch].astype(np.float64) / 255.0, rcond=None)[0] for ch in (13, 14)}
    return out


def evaluate(mod, P):
    X = np.c_[P, np.ones(len(P))]
    left = P[:, 0] > 0
    T = np.where(left, X @ mod["L"][13], X @ mod["R"][13])
    A = np.where(left, X @ mod["L"][14], X @ mod["R"][14])
    return T, A


def main(base):
    meta, raw = load(base)
    if TAG in meta.get("ritocchi", []):
        print(os.path.basename(base), "già fatto")
        return
    b, rec, P, sel = rectus(meta, raw)
    mod = models(P, rec, sel)
    T, A = evaluate(mod, P[sel])
    oldT = rec[sel, 13].astype(np.float64) / 255.0
    oldA = rec[sel, 14].astype(np.float64) / 255.0
    print(os.path.basename(base), "retto: vertici", int(sel.sum()), "scarto lungo %.4f traverso %.4f (distanza tra due fibre %.4f)" % (np.abs(T - oldT).mean(), np.abs(A - oldA).mean(), 1 / 34))
    T = np.clip(T, 0, 1)
    A = np.clip(A, 0, 1)
    # intersezioni tendinee: le disegna la scheda grafica dalla coordinata lungo le fibre (anatomy-render.ts,
    # uAbs), alle stesse altezze dei solchi di sculpt_abs.py. Nei vertici erano strisce larghe 3-7 mm su
    # triangoli da 5-10 mm: venivano a denti. Qui si tolgono (restano i capi tendinei in alto e in basso)
    TD = rec[sel, 15].astype(np.float64) / 255.0
    mid = (T > 0.40) & (T < 0.90)
    TD[mid] = 0.0
    # il capo tendineo in basso sta sotto la copertura del pube: dove spuntava, le punte del retto finivano con
    # una sfumatura bianca sopra la copertura
    TD[T < 0.12] = 0.0
    # normali della faccia davanti levigate (la forma resta): le piccole pieghe rimaste dall'atlante facevano
    # sui blocchi dei riflessi a scaglie, come un muscolo stropicciato
    I = np.frombuffer(raw[b["iOffset"] : b["iOffset"] + b["indices"] * 2].tobytes(), dtype="<u2").reshape(-1, 3).astype(np.int64)
    N = rec[:, 6:9].view(np.int8).astype(np.float64) / 127.0
    key = np.round(P / 1e-5).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    U = np.zeros((len(first), 3))
    for k in range(3):
        np.add.at(U, inv[I[:, k]], fn)
    U /= np.maximum(np.linalg.norm(U, axis=1, keepdims=True), 1e-12)
    E = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    E = inv[E]
    E = E[E[:, 0] != E[:, 1]]
    E = np.unique(np.sort(E, axis=1), axis=0)
    # solo tra vertici del retto con la stessa faccia (davanti con davanti: il bordo resta netto)
    srec = np.zeros(len(first), bool)
    srec[inv[sel]] = True
    E = E[srec[E[:, 0]] & srec[E[:, 1]] & ((U[E[:, 0]] * U[E[:, 1]]).sum(1) > 0.5)]
    deg = np.zeros(len(U))
    np.add.at(deg, E[:, 0], 1)
    np.add.at(deg, E[:, 1], 1)
    for _ in range(SMOOTH_N):
        acc = U.copy()
        np.add.at(acc, E[:, 0], U[E[:, 1]])
        np.add.at(acc, E[:, 1], U[E[:, 0]])
        U = acc / np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)
    wf = np.clip((N[:, 2] - 0.1) / 0.4, 0, 1)[sel]
    Nn = U[inv[sel]] * wf[:, None] + N[sel] * (1 - wf[:, None])
    Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
    print("  normali levigate: cambio medio %.1f gradi" % np.degrees(np.arccos(np.clip((Nn * N[sel]).sum(1) / np.maximum(np.linalg.norm(N[sel], axis=1), 1e-9), -1, 1))).mean())
    r = rec[sel]
    r[:, 6:9] = np.clip(np.round(Nn * 127.0), -127, 127).astype(np.int8).view(np.uint8)
    r[:, 13] = np.round(T * 255)
    r[:, 14] = np.round(A * 255)
    r[:, 15] = np.round(np.clip(TD, 0, 1) * 255)
    rec[sel] = r
    st = meta["stride"]
    raw[b["vOffset"] : b["vOffset"] + b["vertices"] * st] = rec.reshape(-1)
    meta.setdefault("ritocchi", []).append(TAG)
    save(base, meta, raw)


if __name__ == "__main__":
    for x in sys.argv[1:]:
        main(x)
