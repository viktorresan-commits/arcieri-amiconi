"""Viso dei muscoli: naso, palpebre e bocca chiusa (Z-Anatomy, CC BY-SA 4.0).

Dopo add_face.py il viso aveva tre difetti che lo facevano sembrare un teschio con i muscoli sopra:
- il naso mancava (le cartilagini in Z-Anatomy stanno con le ossa, add_face prendeva solo i muscoli): si vedeva
  il buco dell'osso;
- gli occhi erano tondi e sbarrati: mancavano i tarsi, le lamine delle palpebre;
- la bocca era aperta di 9 mm con i denti in vista: l'orbicolare della bocca in Z-Anatomy è un anello aperto.

Qui si aggiungono cartilagini del naso e tarsi (chiari, come i tendini) e si chiude la bocca: il labbro di sopra
scende e quello di sotto sale di metà dell'apertura misurata, sfumando fino a naso e mento.

    BP3D_MODELS=<human-atlas>/public/models/ python3 fix_face.py ../../public/anatomia/corpo ../../public/anatomia/corpo-leggero ../../public/anatomia/corpo-hd

(ripeterlo non lo rifà: il segno "viso-2" in `ritocchi`)
"""
import gzip
import json
import os
import re
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import add_face  # noqa: E402
from decimate import recompute_normals  # noqa: E402
from za_blend import load as za_load  # noqa: E402
from za_fit2 import bone_field, world as za_world  # noqa: E402

EXTRA = re.compile(r"nasal septal cartilage|major alar cartilage|(superior|inferior) tarsus", re.I)

# bocca: linea delle labbra e apertura dell'anello (m) a distanza |x| dal centro, misurate sull'orbicolare
LIP_Y = 1.536
GAP_X = np.array([0.0, 0.004, 0.008, 0.012, 0.016, 0.020, 0.0235])
GAP = np.array([9.2, 9.0, 9.2, 8.5, 7.3, 4.2, 0.0]) / 1000
REACH = 0.021  # fin dove arriva lo spostamento sopra e sotto la linea (naso, mento)
OVERLAP = 0.0003  # le labbra si toccano appena: di tre quarti non resta una fessura


def lip_shift(P):
    """di quanto si sposta in altezza ogni punto perché le labbra si chiudano"""
    x, y, z = np.abs(P[:, 0]), P[:, 1] - LIP_Y, P[:, 2]
    half = np.interp(x, GAP_X, GAP) / 2
    half = np.where(half > 0, half + OVERLAP, 0)
    d = np.abs(y)
    t = np.clip((d - half - 0.002) / (REACH - half - 0.002), 0, 1)
    fall = 1 - t * t * (3 - 2 * t)
    front = np.clip((z - 0.045) / 0.01, 0, 1)
    return -np.sign(y) * half * fall * front


def close_mouth(raw, meta):
    st, lo, hi = meta['stride'], np.array(meta['lo']), np.array(meta['hi'])
    moved = 0
    for b in meta['batches']:
        if b['layer'] != 'muscle':
            continue
        nv = b['vertices']
        blk = raw[b['vOffset']:b['vOffset'] + nv * st].reshape(nv, st).copy()
        p = lo + blk[:, 0:6].copy().view(np.uint16).reshape(-1, 3).astype(np.float64) / 65535 * (hi - lo)
        dy = lip_shift(p)
        sel = np.abs(dy) > 1e-5
        if not sel.any():
            continue
        p[sel, 1] += dy[sel]
        q = np.round(np.clip((p - lo) / (hi - lo), 0, 1) * 65535).astype(np.uint16)
        blk[sel, 0:6] = np.ascontiguousarray(q[sel]).view(np.uint8).reshape(-1, 6)
        raw[b['vOffset']:b['vOffset'] + nv * st] = blk.reshape(-1)
        moved += int(sel.sum())
    return moved


CART_GROUP = 63  # gruppo riservato alla cartilagine: nell'app è chiara e semitrasparente


def mark_cartilage(raw, meta):
    """cartilagini del naso (non i tarsi, che sono fibrosi): gruppo CART_GROUP nel blocco aggiunto da questo script"""
    st, lo, hi = meta['stride'], np.array(meta['lo']), np.array(meta['hi'])
    b = meta['batches'][meta['cartBatch']]
    nv = b['vertices']
    blk = raw[b['vOffset']:b['vOffset'] + nv * st].reshape(nv, st).copy()
    p = lo + blk[:, 0:6].copy().view(np.uint16).reshape(-1, 3).astype(np.float64) / 65535 * (hi - lo)
    nose = np.abs(p[:, 0]) < 0.017
    blk[nose, 12] = CART_GROUP
    raw[b['vOffset']:b['vOffset'] + nv * st] = blk.reshape(-1)
    return int(nose.sum())


def cartilage_only(base):
    meta = json.load(open(base + '.json'))
    if 'cartilagine' in meta.get('ritocchi', []) or 'viso-2' not in meta.get('ritocchi', []):
        return
    plain, packed = base + '.bin', base + '.bin.gz'
    raw = np.fromfile(plain, dtype=np.uint8).copy() if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8).copy()
    # il blocco di naso e palpebre è l'ultimo dei muscoli (1172 vertici)
    meta['cartBatch'] = max(i for i, b in enumerate(meta['batches']) if b['layer'] == 'muscle')
    n = mark_cartilage(raw, meta)
    meta['ritocchi'].append('cartilagine')
    print(os.path.basename(base), 'cartilagine del naso: vertici', n)
    if os.path.exists(plain):
        open(plain, 'wb').write(raw.tobytes())
    with gzip.GzipFile(packed, 'wb', compresslevel=9, mtime=0) as f:
        f.write(raw.tobytes())
    with open(base + '.json', 'w') as f:
        f.write(json.dumps(meta, ensure_ascii=False))


def extra_parts(warp):
    out = []
    for z in za_load():
        nm = z['name']
        if z['mods'] or not EXTRA.search(nm):
            continue
        P, I = add_face.weld(za_world(z), z['I'])
        if np.linalg.det(z['M'][:3, :3]) < 0:
            I = I[:, [0, 2, 1]]
        P = warp(P)
        I = add_face.outward(P, I)
        out.append(dict(name=nm, P=P, I=I, N=recompute_normals(P, I)))
    return out


def main(base, parts):
    meta = json.load(open(base + '.json'))
    if 'viso-2' in meta.get('ritocchi', []):
        print(os.path.basename(base), 'ha già naso, palpebre e bocca chiusa')
        return
    plain, packed = base + '.bin', base + '.bin.gz'
    raw = np.fromfile(plain, dtype=np.uint8).copy() if os.path.exists(plain) else np.frombuffer(gzip.open(packed).read(), dtype=np.uint8).copy()
    raw = raw[:meta['bytes']]
    moved = close_mouth(raw, meta)
    V, I = add_face.encode(parts, meta)
    blob = bytearray(raw.tobytes())
    while len(blob) % 4:
        blob.append(0)
    vo = len(blob)
    blob.extend(V.tobytes())
    while len(blob) % 4:
        blob.append(0)
    io = len(blob)
    blob.extend(I.tobytes())
    meta['batches'].append(dict(layer='muscle', vertices=int(len(V)), indices=int(I.size), vOffset=vo, iOffset=io))
    meta['bytes'] = len(blob)
    meta.setdefault('ritocchi', []).append('viso-2')
    print(os.path.basename(base), 'bocca: vertici spostati', moved, '· naso e palpebre: pezzi', len(parts), 'vertici', len(V), 'triangoli', len(I))
    if os.path.exists(plain):
        open(plain, 'wb').write(blob)
    with gzip.GzipFile(packed, 'wb', compresslevel=9, mtime=0) as f:
        f.write(bytes(blob))
    with open(base + '.json', 'w') as f:
        f.write(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    if os.environ.get('SOLO_CARTILAGINE'):
        # corpi che hanno già naso e palpebre: si segna solo la cartilagine (non serve Z-Anatomy)
        for base in sys.argv[1:]:
            cartilage_only(base)
        sys.exit(0)
    warp, _, info = bone_field()
    print('ossa Z-Anatomy -> BodyParts3D, scarto mediano mm', round(info['err_mm'], 2))
    # cartilagini e tarsi sono chiari come i tendini
    add_face.WHITE = re.compile('.')
    parts = extra_parts(warp)
    print('pezzi:', [x['name'] for x in parts])
    for base in sys.argv[1:]:
        main(base, parts)
