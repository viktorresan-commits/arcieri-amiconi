"""Copertura del pube e dell'inguine, come nelle tavole anatomiche per tutti (anche per i minori).

Tra il legamento inguinale e l'interno delle cosce l'atlante lasciava un vuoto: l'osso del pube scoperto, i
nervi e i vasi del triangolo femorale e, in mezzo alle cosce, il fondo scuro. Nelle tavole quella parte è il
basso ventre senza organi: il retto dell'addome (e il piramidale) scende rosso fino al pube restringendosi a
«V», con una fascia color crema stretta lungo il legamento inguinale ai due lati e un piccolo tratto crema
arrotondato sul pube. Una fascia tutta bianca, larga, sembrava una mutanda.

La superficie non viene da nessun modello del corpo: è costruita qui, appena davanti a muscoli e ossa visti di
fronte, con una palla di 5 cm fatta rotolare sopra (copre solchi e fessure come una membrana tesa), poi levigata.
In basso, tra le cosce, si ripiega indietro e si arrotonda. Ogni punto segue i segmenti del muscolo più vicino
(bacino e cosce): si muove con il corpo. Nei dati è un muscolo del gruppo «addome»: rosso con le fibre che
scendono verso il pube nel mezzo, canale dei tendini pieno (crema) lungo i lati, sul pube e sulla linea alba.

    python3 add_pube.py ../../public/anatomia/corpo-hd ../../public/anatomia/corpo ../../public/anatomia/corpo-leggero

(il primo corpo, il più fitto, dà la forma; tutti ricevono la stessa copertura). Con --rifai si toglie prima
quella già aggiunta (l'ultimo pezzo dei dati) e la si rifà.
"""
import gzip
import json
import os
import sys

import numpy as np
from matplotlib.path import Path as MPath
from scipy.ndimage import grey_dilation, gaussian_filter, map_coordinates
from scipy.spatial import Delaunay, cKDTree

from fibre_retto import evaluate, models, rectus

H = 0.004  # m, passo della griglia
X0, X1, Y0, Y1 = -0.15, 0.15, 0.74, 1.01
# contorno visto di fronte (x verso la sinistra della persona): la «V» del legamento inguinale in alto, i lati
# lungo l'interno delle cosce fino all'inforcatura
OUTLINE = [(-0.118, 0.982), (0.0, 0.897), (0.118, 0.982), (0.034, 0.776), (0.0, 0.762), (-0.034, 0.776)]
BALL = 0.05
LIFT = 0.0025  # davanti ai muscoli
TOP_LIFT = 0.0005  # sul bordo alto, appoggiata al retto
PUBE_VER = 5  # da aumentare quando si rifà la copertura
SKIN_SMOOTH = 30  # passate di media dei pesi dei segmenti sulla copertura
# le fibre delle bande crema (lungo i legamenti inguinali) le disegna anatomy-render.ts dalla posizione: con
# coordinate nei vertici, dove cambiavano direzione le righe venivano spezzate


def load(base):
    meta = json.load(open(base + '.json'))
    plain, packed = base + '.bin', base + '.bin.gz'
    raw = np.fromfile(plain, dtype=np.uint8).copy() if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8).copy()
    return meta, raw[:meta['bytes']]


def verts(meta, raw, b):
    st, lo, hi = meta['stride'], np.array(meta['lo']), np.array(meta['hi'])
    nv = b['vertices']
    blk = raw[b['vOffset']:b['vOffset'] + nv * st].reshape(nv, st)
    p = lo + blk[:, 0:6].copy().view(np.uint16).reshape(-1, 3).astype(np.float64) / 65535 * (hi - lo)
    return p, blk


def seg_d(P, A, B):
    A, B = np.array(A), np.array(B)
    ab = B - A
    tt = np.clip(((P - A) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - (A + tt[:, None] * ab), axis=1)


def sm(e0, e1, x):
    u = np.clip((x - e0) / (e1 - e0), 0, 1)
    return u * u * (3 - 2 * u)


def tend_of(P2):
    """crema (fascia, tendine) dove serve: lungo i legamenti inguinali ai lati, sul pube in basso, la linea alba"""
    side = np.minimum(seg_d(P2, OUTLINE[0], OUTLINE[5]), seg_d(P2, OUTLINE[2], OUTLINE[3]))
    # bordi netti come le intersezioni del retto (una sfumatura larga 1 cm sembrava sfocata)
    band = 1 - sm(0.0185, 0.0235, side)
    pubis = 1 - sm(0.795, 0.806, P2[:, 1])
    # linea alba: stretta, fino al pube (sotto il mezzo dei due retti, dove si incontrano le loro fibre)
    alba = 1 - sm(0.0016, 0.0038, np.abs(P2[:, 0]))
    return np.clip(np.maximum(np.maximum(band, pubis), alba), 0, 1)


def surface(bodies):
    """bodies: (meta, raw) di tutti i corpi; la fascia sta davanti a muscoli, ossa e nervi di ognuno (i corpi
    semplificati non coincidono con quello fitto: con un corpo solo, negli altri i muscoli bucavano la fascia)"""
    pts = []
    for meta, raw in bodies:
        for b in meta['batches']:
            # anche i nervi: la fascia li copre (quelli del triangolo femorale restano sotto)
            if b['layer'] not in ('muscle', 'bone', 'nerve') or b.get('parte') == 'pube':
                continue
            p, _ = verts(meta, raw, b)
            m = (p[:, 1] > Y0 - BALL) & (p[:, 1] < Y1 + BALL) & (np.abs(p[:, 0]) < X1 + BALL) & (p[:, 2] > -0.05)
            pts.append(p[m])
    P = np.concatenate(pts)
    nx = int(round((X1 - X0) / H)) + 1
    ny = int(round((Y1 - Y0) / H)) + 1
    pad = int(np.ceil(BALL / H))
    Z = np.full((ny + 2 * pad, nx + 2 * pad), -1.0)
    ix = np.round((P[:, 0] - X0) / H).astype(int) + pad
    iy = np.round((P[:, 1] - Y0) / H).astype(int) + pad
    ok = (ix >= 0) & (ix < Z.shape[1]) & (iy >= 0) & (iy < Z.shape[0])
    np.maximum.at(Z, (iy[ok], ix[ok]), P[ok, 2])
    # palla che rotola sul davanti: chiusura con una sfera (dilatazione, poi erosione)
    offs = [(dy, dx) for dy in range(-pad, pad + 1) for dx in range(-pad, pad + 1) if (dy * dy + dx * dx) * H * H <= BALL * BALL]
    sph = {o: np.sqrt(BALL * BALL - (o[0] ** 2 + o[1] ** 2) * H * H) - BALL for o in offs}
    D = np.full_like(Z, -1.0)
    for (dy, dx), s in sph.items():
        D = np.maximum(D, np.roll(np.roll(Z, dy, 0), dx, 1) + s)
    C = np.full_like(Z, 1.0)
    for (dy, dx), s in sph.items():
        C = np.minimum(C, np.roll(np.roll(D, dy, 0), dx, 1) - s)
    C = C[pad:-pad, pad:-pad]
    Zc = Z[pad:-pad, pad:-pad]
    # levigata come una membrana, mai dentro i muscoli. Dove i muscoli sotto spingono più della membrana, la si
    # solleva con un rigonfiamento morbido (dilatato e sfumato); il massimo punto per punto faceva una
    # superficie ondulata a ogni quadretto (4 mm), che di sbieco piegava a zig-zag le righe dei tendini
    R = gaussian_filter(np.where(Zc > -0.5, Zc, C), 1.0) + 0.001
    S = gaussian_filter(C, 2.5)
    for _ in range(3):
        E = np.clip(R - S, 0, None)
        S = S + gaussian_filter(grey_dilation(E, size=(5, 5)), 1.5)
    print('copertura del pube: muscoli sopra la membrana prima del distacco, al massimo %.1f mm' % (max(0.0, float((R - S).max())) * 1000))
    S = S + LIFT
    xs = X0 + np.arange(nx) * H
    ys = Y0 + np.arange(ny) * H
    X, Y = np.meshgrid(xs, ys)
    # in basso, tra le cosce, la fascia si ripiega indietro (fino a 4 cm) e si arrotonda
    k = np.clip((0.805 - Y) / 0.043, 0, 1)
    S = S - 0.04 * k * k
    # maglia: punti della griglia dentro il contorno (lontani dal bordo) e punti sul contorno ogni H, uniti con
    # Delaunay; restano i triangoli con baricentro e lati dentro. Il bordo è il contorno stesso: niente gradini
    # né triangoli rovesciati (la griglia tagliata e i punti del bordo spostati facevano denti lungo i lati)
    path = MPath(OUTLINE)
    O = np.array(OUTLINE + OUTLINE[:1])

    def dist_outline(Q):
        d = np.full(len(Q), 1e9)
        for k_ in range(len(O) - 1):
            a_, b2 = O[k_], O[k_ + 1]
            ab = b2 - a_
            tt = np.clip(((Q - a_) @ ab) / (ab @ ab), 0, 1)
            d = np.minimum(d, np.linalg.norm(Q - (a_ + tt[:, None] * ab), axis=1))
        return d
    # punti della griglia appena spostati a caso (sempre gli stessi): su una griglia regolare l'arrotondamento
    # delle coordinate delle fibre (un byte) si ripeteva uguale e la luce sui fasci faceva un disegno a rombi
    # (solo nel rosso lontano dai bordi crema: lì la griglia regolare tiene dritti i bordi)
    G2 = np.c_[X.ravel(), Y.ravel()]
    red = np.ones(len(G2), bool)
    for dx, dy in ((0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        red &= tend_of(G2 + np.array([dx, dy]) * H) < 0.002
    G2 = G2 + np.random.default_rng(7).uniform(-0.3 * H, 0.3 * H, G2.shape) * red[:, None]
    keep = path.contains_points(G2) & (dist_outline(G2) > 0.6 * H)
    # punti anche sulle linee dove il crema comincia e finisce (lati, linea alba, pube): il passaggio dal rosso al
    # crema segue quelle linee invece dei triangoli della griglia (bordi dritti, senza scalini)
    feat = []
    cen = np.array(OUTLINE).mean(0)
    for a_, b2 in ((OUTLINE[0], OUTLINE[5]), (OUTLINE[2], OUTLINE[3])):
        a_, b2 = np.array(a_), np.array(b2)
        u = (b2 - a_) / np.linalg.norm(b2 - a_)
        nrm = np.array([-u[1], u[0]])
        if np.dot(cen - a_, nrm) < 0:
            nrm = -nrm
        n_ = int(np.ceil(np.linalg.norm(b2 - a_) / H)) + 1
        for d in (0.0185, 0.021, 0.0235):
            for j in range(-4, n_ + 4):
                feat.append(a_ + u * (j * H) + nrm * d)
    for xv in (-0.0038, -0.0016, 0.0, 0.0016, 0.0038):
        for yv in np.arange(Y0, Y1, H):
            feat.append((xv, yv))
    for yv in (0.795, 0.8005, 0.806):
        for xv in np.arange(X0, X1, H):
            feat.append((xv, yv))
    feat = np.array(feat)
    feat = feat[path.contains_points(feat) & (dist_outline(feat) > 0.3 * H)]
    # niente punti doppi sugli incroci delle linee
    feat = feat[np.unique(np.round(feat / (0.1 * H)).astype(np.int64), axis=0, return_index=True)[1]]
    near = cKDTree(feat).query(G2[keep])[0] < 0.45 * H
    gk = G2[keep][~near]
    edge = []
    for k_ in range(len(O) - 1):
        a_, b2 = O[k_], O[k_ + 1]
        n_ = max(2, int(np.ceil(np.linalg.norm(b2 - a_) / H)))
        for j in range(n_):
            edge.append(a_ + (b2 - a_) * (j / n_))
    P2 = np.r_[gk, feat, np.array(edge)]
    tri = Delaunay(P2).simplices
    A_, B_, C_ = P2[tri[:, 0]], P2[tri[:, 1]], P2[tri[:, 2]]
    ok = path.contains_points((A_ + B_ + C_) / 3)
    for M_ in ((A_ + B_) / 2, (B_ + C_) / 2, (C_ + A_) / 2):
        ok &= path.contains_points(M_, radius=-1e-6) | (dist_outline(M_) < 1e-6)
    tri = tri[ok]
    # visti da davanti (+z) in senso antiorario
    A_, B_, C_ = P2[tri[:, 0]], P2[tri[:, 1]], P2[tri[:, 2]]
    cw = (B_[:, 0] - A_[:, 0]) * (C_[:, 1] - A_[:, 1]) - (B_[:, 1] - A_[:, 1]) * (C_[:, 0] - A_[:, 0]) < 0
    tri[cw] = tri[cw][:, [0, 2, 1]]
    used = np.unique(tri)
    remap = -np.ones(len(P2), np.int64)
    remap[used] = np.arange(len(used))
    I = remap[tri]
    V = np.c_[P2[used], np.zeros(len(used))]
    V[:, 2] = map_coordinates(S, [(V[:, 1] - Y0) / H, (V[:, 0] - X0) / H], order=1, mode='nearest')
    # in alto, dove la copertura si appoggia sulle punte del retto, il distacco cala fino a mezzo millimetro:
    # niente gradino
    # (si gonfia come il retto sotto: anatomy-render.ts, uPubeV)
    top = np.minimum(seg_d(V[:, :2], OUTLINE[0], OUTLINE[1]), seg_d(V[:, :2], OUTLINE[1], OUTLINE[2]))
    # solo in mezzo, sulle punte del retto: ai lati sotto il bordo ci sono gli obliqui, che bucherebbero
    V[:, 2] -= (LIFT - TOP_LIFT) * (1 - sm(0.0, 0.015, top)) * (1 - sm(0.024, 0.036, np.abs(V[:, 0])))
    N = np.zeros_like(V)
    fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]])
    for k_ in range(3):
        np.add.at(N, I[:, k_], fn)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    tend = tend_of(V[:, :2])
    print('copertura del pube: vertici', len(V), 'triangoli', len(I), 'crema', round(float((tend > 0.5).mean()), 2))
    return V, N, I, tend


ADDOME = 38  # gruppo «addome» (retto dell'addome): colore e lavoro dei muscoli come il resto del ventre


def drop_old(meta, raw):
    """toglie la copertura già aggiunta: è l'ultimo pezzo dei dati, un muscolo che arriva fino in fondo"""
    b = meta['batches'][-1]
    end = b['iOffset'] + b['indices'] * 2
    if b['layer'] != 'muscle' or end + 3 < meta['bytes'] - 3 or (b.get('parte') not in (None, 'pube')):
        raise SystemExit('la copertura del pube non è l\'ultimo pezzo dei dati: non la tolgo')
    meta['batches'].pop()
    meta['ritocchi'].remove('pube')
    meta['bytes'] = b['vOffset']
    return raw[:b['vOffset']]


def main(base, shape, redo=False):
    meta, raw = load(base)
    if 'pube' in meta.get('ritocchi', []):
        if not redo:
            print(os.path.basename(base), 'ha già la copertura del pube')
            return
        raw = drop_old(meta, raw)
    V, N, I, tend = shape
    # fibre come quelle del retto dello stesso corpo, prolungate in basso (stessa distanza tra le righe e stessa
    # scala dell'immagine dei fasci): la parte rossa sembra il retto che scende al pube, non un pezzo a sé.
    # Lungo le fibre si aggiunge un giro intero dell'immagine (1/1,6): stesso disegno, valori dentro 0..1
    # (il gonfiore della copertura non dipende da questa coordinata: anatomy-render.ts lo prende dall'altezza)
    _, rrec, rP, rsel = rectus(meta, raw)
    t, a = evaluate(models(rP, rrec, rsel), V)
    t = np.clip(t + 0.625, 0, 1)
    # di traverso il retto parte da 0 sul suo bordo interno: verso la linea alba sarebbe sotto zero (tagliato,
    # l'immagine si stirava). Mezzo valore in più è lo stesso disegno (due giri dell'immagine per 1, 17 righe
    # per mezzo): per ogni lato si sceglie lo spostamento che non taglia la parte rossa
    red = tend < 0.95
    for side in (V[:, 0] > 0, V[:, 0] <= 0):
        cut = [int((((a[side] + s_) < 0) | ((a[side] + s_) > 1))[red[side]].sum()) for s_ in (0.0, 0.5)]
        a[side] += 0.5 if cut[1] < cut[0] else 0.0
    a = np.clip(a, 0, 1)
    print(os.path.basename(base), 'fibre del pube: lungo %.2f..%.2f traverso %.2f..%.2f' % (t.min(), t.max(), a.min(), a.max()))
    lo, hi = np.array(meta['lo']), np.array(meta['hi'])
    # segmenti e gruppo dal muscolo più vicino
    mp, mj = [], []
    for b in meta['batches']:
        if b['layer'] != 'muscle':
            continue
        p, blk = verts(meta, raw, b)
        m = (p[:, 1] > Y0 - 0.06) & (p[:, 1] < Y1 + 0.06) & (np.abs(p[:, 0]) < X1 + 0.06)
        mp.append(p[m])
        mj.append(blk[m, 9:13].copy())
    mp = np.concatenate(mp)
    mj = np.concatenate(mj)
    _, k = cKDTree(mp).query(V)
    n = len(V)
    # pesi dei segmenti levigati sulla copertura: presi dal muscolo più vicino cambiavano da un vertice all'altro
    # (muscoli della coscia accanto a quelli del bacino) e con l'anca piegata la copertura si increspava e si
    # sovrapponeva a sé stessa (righe dei tendini a zig-zag)
    mj = mj[k].copy()
    W = np.zeros((n, 32))
    wa = mj[:, 2].astype(np.float64) / 255.0
    np.add.at(W, (np.arange(n), mj[:, 0].astype(int)), wa)
    np.add.at(W, (np.arange(n), mj[:, 1].astype(int)), 1.0 - wa)
    Ed = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    Ed = np.unique(np.sort(Ed, axis=1), axis=0)
    deg = np.zeros(n)
    np.add.at(deg, Ed[:, 0], 1)
    np.add.at(deg, Ed[:, 1], 1)
    for _ in range(SKIN_SMOOTH):
        acc = np.zeros_like(W)
        np.add.at(acc, Ed[:, 0], W[Ed[:, 1]])
        np.add.at(acc, Ed[:, 1], W[Ed[:, 0]])
        W = 0.5 * W + 0.5 * acc / np.maximum(deg, 1)[:, None]
    top = np.argsort(-W, axis=1)[:, :2]
    wA = W[np.arange(n), top[:, 0]]
    wB = W[np.arange(n), top[:, 1]]
    mj[:, 0] = top[:, 0]
    mj[:, 1] = top[:, 1]
    mj[:, 2] = np.round(wA / np.maximum(wA + wB, 1e-9) * 255)
    q = np.round(np.clip((V - lo) / (hi - lo), 0, 1) * 65535).astype(np.uint16)
    nq = np.round(np.clip(N, -1, 1) * 127).astype(np.int8)
    R = np.zeros((n, 16), np.uint8)
    R[:, 0:6] = np.ascontiguousarray(q).view(np.uint8).reshape(-1, 6)
    R[:, 6:9] = np.ascontiguousarray(nq).view(np.uint8).reshape(-1, 3)
    R[:, 9:13] = mj
    R[:, 12] = ADDOME
    R[:, 13] = np.round(t * 255)
    R[:, 14] = np.round(a * 255)
    R[:, 15] = np.round(tend * 255)
    blob = bytearray(raw.tobytes())
    while len(blob) % 4:
        blob.append(0)
    vo = len(blob)
    blob.extend(R.tobytes())
    while len(blob) % 4:
        blob.append(0)
    io = len(blob)
    blob.extend(I.astype(np.uint16).tobytes())
    meta['batches'].append(dict(layer='muscle', vertices=int(n), indices=int(I.size), vOffset=vo, iOffset=io, parte='pube'))
    meta['bytes'] = len(blob)
    meta.setdefault('ritocchi', []).append('pube')
    # versione della copertura: cambia la descrizione del corpo, così i telefoni riscaricano anche i dati
    # (il corpo salvato sul telefono si riconosce dall'impronta della descrizione)
    meta['pubeVer'] = PUBE_VER
    print(os.path.basename(base), 'copertura del pube aggiunta')
    plain = base + '.bin'
    if os.path.exists(plain):
        open(plain, 'wb').write(blob)
    with gzip.GzipFile(base + '.bin.gz', 'wb', compresslevel=9, mtime=0) as f:
        f.write(bytes(blob))
    with open(base + '.json', 'w') as f:
        f.write(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    redo = '--rifai' in sys.argv
    bases = [x for x in sys.argv[1:] if x != '--rifai']
    bodies = []
    for b_ in bases:
        m0, r0 = load(b_)
        if 'pube' in m0.get('ritocchi', []):
            r0 = drop_old(m0, r0)
        bodies.append((m0, r0))
    shape = surface(bodies)
    for base in bases:
        main(base, shape, redo)
