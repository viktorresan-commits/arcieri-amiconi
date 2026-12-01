"""Generatore di foto sintetiche: bersaglio WA a 10 anelli con frecce piantate, viste da dietro le frecce.

Per ogni immagine scrive il punto esatto in cui ogni freccia entra nel bersaglio (coordinate immagine e
coordinate faccia), il punto e l'omografia faccia -> immagine.

Uso: python3 gen.py OUT N [SEED]
"""
import json
import math
import os
import sys

import cv2
import numpy as np

RING_COLORS = {
    "gold": (245, 212, 40),
    "red": (226, 52, 48),
    "blue": (38, 150, 222),
    "black": (32, 32, 36),
    "white": (240, 240, 236),
}
VANE_COLORS = [(220, 30, 30), (230, 70, 20), (245, 210, 30), (250, 250, 250), (30, 30, 30), (40, 180, 70),
               (30, 120, 220), (240, 120, 180), (160, 60, 200), (250, 140, 0), (200, 240, 60)]


def jitter(rng, c, a=18):
    return tuple(int(np.clip(v + rng.normal(0, a), 0, 255)) for v in c)


# ---------------------------------------------------------------- bersaglio piatto (texture)

def foam(rng, n):
    """Fondo: paglione scuro a pori, coriandoli colorati, legno truciolare o paglia."""
    kind = rng.choice(["pori", "coriandoli", "osb", "pori", "paglia"])
    if kind == "pori":
        base = rng.uniform(55, 95)
        img = np.full((n, n, 3), base, np.float32) + rng.normal(0, 6, (n, n, 1))
        for _ in range(int(rng.uniform(800, 3000))):
            x, y = rng.integers(0, n, 2)
            r = int(rng.uniform(1, 5))
            cv2.circle(img, (int(x), int(y)), r, (base * 0.35,) * 3, -1)
        for _ in range(int(rng.uniform(0, 60))):
            x, y = rng.integers(0, n, 2)
            cv2.circle(img, (int(x), int(y)), int(rng.uniform(3, 9)), (230, 230, 225), -1)
    elif kind == "coriandoli":
        img = np.full((n, n, 3), rng.uniform(20, 50), np.float32)
        cols = [(255, 255, 255), (230, 230, 230), (40, 40, 40), (200, 40, 40), (40, 90, 200), (230, 200, 40),
                (40, 160, 90), (120, 120, 120)]
        for _ in range(int(rng.uniform(6000, 14000))):
            x, y = rng.integers(0, n, 2)
            c = cols[rng.integers(0, len(cols))] if rng.random() < 0.85 else cols[0]
            w, h = int(rng.uniform(2, 7)), int(rng.uniform(1, 4))
            box = cv2.boxPoints(((float(x), float(y)), (w, h), float(rng.uniform(0, 180))))
            cv2.fillConvexPoly(img, box.astype(np.int32), jitter(rng, c, 20))
    elif kind == "osb":
        img = np.full((n, n, 3), 0, np.float32)
        img[:] = (200, 160, 110)
        for _ in range(4000):
            x, y = rng.integers(0, n, 2)
            c = jitter(rng, (190, 150, 100), 30)
            box = cv2.boxPoints(((float(x), float(y)), (float(rng.uniform(8, 30)), float(rng.uniform(3, 10))), float(rng.uniform(0, 180))))
            cv2.fillConvexPoly(img, box.astype(np.int32), c)
    else:
        img = np.full((n, n, 3), 0, np.float32)
        img[:] = (180, 150, 80)
        for _ in range(6000):
            x, y = rng.integers(0, n, 2)
            a = rng.uniform(0, math.pi)
            l = rng.uniform(10, 40)
            p1 = (int(x), int(y))
            p2 = (int(x + l * math.cos(a)), int(y + l * math.sin(a)))
            cv2.line(img, p1, p2, jitter(rng, (200, 170, 90), 35), 1)
    return np.clip(img, 0, 255)


def face_texture(rng, n, R):
    """Texture n x n che copre il piano [-S, S]^2 (in raggi faccia); la faccia ha raggio 1."""
    S = 3.2
    px = n / (2 * S)  # pixel per raggio
    img = foam(rng, n)
    c = n / 2

    def P(x, y):
        return (int(round(c + x * px)), int(round(c + y * px)))

    # nastro adesivo dietro la carta
    for _ in range(int(rng.integers(0, 6))):
        horiz = rng.random() < 0.5
        off = rng.uniform(-2.5, 2.5)
        w = rng.uniform(0.06, 0.16)
        col = jitter(rng, (215, 210, 190), 15)
        if horiz:
            cv2.rectangle(img, P(-S, off - w / 2), P(S, off + w / 2), col, -1)
        else:
            cv2.rectangle(img, P(off - w / 2, -S), P(off + w / 2, S), col, -1)
    # carta (a volte ruotata a rombo)
    side = rng.uniform(1.05, 1.3)
    ang = 0 if rng.random() < 0.7 else (45 if rng.random() < 0.6 else rng.uniform(-15, 15))
    paper = cv2.boxPoints(((c + rng.normal(0, 0.03) * px, c + rng.normal(0, 0.03) * px), (2 * side * px, 2 * side * px * rng.uniform(0.95, 1.1)), ang))
    pb = rng.uniform(222, 248)
    pcol = (pb, pb * rng.uniform(0.98, 1.0), pb * rng.uniform(0.94, 0.99))
    if rng.random() < 0.95:
        cv2.fillConvexPoly(img, paper.astype(np.int32), pcol)
        # scritte e logo negli angoli
        for _ in range(int(rng.integers(1, 5))):
            q = paper[rng.integers(0, 4)]
            cx, cy = q[0] + (c - q[0]) * 0.12, q[1] + (c - q[1]) * 0.12
            w, h = rng.uniform(0.1, 0.3) * px, rng.uniform(0.03, 0.1) * px
            for k in range(int(rng.integers(1, 5))):
                cv2.rectangle(img, (int(cx), int(cy + k * h * 0.6)), (int(cx + w), int(cy + k * h * 0.6 + h * 0.3)), (120, 120, 120), -1)
    # anelli
    order = [("white", 1.0), ("white", 0.9), ("black", 0.8), ("black", 0.7), ("blue", 0.6), ("blue", 0.5),
             ("red", 0.4), ("red", 0.3), ("gold", 0.2), ("gold", 0.1)]
    tint = {k: jitter(rng, v, 10) for k, v in RING_COLORS.items()}
    for name, r in order:
        cv2.circle(img, P(0, 0), int(round(r * px)), tint[name], -1, lineType=cv2.LINE_AA)
    lw = max(1, int(round(0.006 * px)))
    for name, r in order:
        col = (215, 215, 215) if name == "black" else (25, 25, 25)
        cv2.circle(img, P(0, 0), int(round(r * px)), col, lw, lineType=cv2.LINE_AA)
    cv2.circle(img, P(0, 0), int(round(0.05 * px)), (25, 25, 25), lw, lineType=cv2.LINE_AA)
    # buchi vecchi (strappi scuri con lembi chiari), più fitti verso il centro
    nh = int(rng.choice([0, rng.uniform(10, 80), rng.uniform(80, 400)]))
    spread = rng.uniform(0.2, 0.6)
    for _ in range(nh):
        if rng.random() < 0.7:
            x, y = rng.normal(0, spread, 2)
        else:
            x, y = rng.uniform(-1.1, 1.1, 2)
        r = rng.uniform(0.008, 0.03) * px
        el = rng.uniform(1.0, 2.2) if rng.random() < 0.4 else 1.0  # fori allungati: frecce entrate di sbieco
        th = rng.uniform(0, math.pi)
        pts = []
        for k in range(9):
            a = k / 9 * 2 * math.pi
            rr = r * rng.uniform(0.55, 1.45)
            u, v = rr * math.cos(a) * el, rr * math.sin(a)
            pts.append((c + x * px + u * math.cos(th) - v * math.sin(th), c + y * px + u * math.sin(th) + v * math.cos(th)))
        cv2.fillPoly(img, [np.array(pts, np.int32)], jitter(rng, (20, 20, 22), 6))
        for _ in range(int(rng.integers(0, 3))):
            # lembi di carta strappata attorno al foro
            a = rng.uniform(0, 2 * math.pi)
            q = (c + x * px + r * 1.1 * math.cos(a), c + y * px + r * 1.1 * math.sin(a))
            tri = np.array([q, (q[0] + r * rng.normal(0, 0.8), q[1] + r * rng.normal(0, 0.8)), (q[0] + r * rng.normal(0, 0.8), q[1] + r * rng.normal(0, 0.8))], np.int32)
            cv2.fillConvexPoly(img, tri, (235, 235, 230))
    # centro distrutto (tanti tiri nell'oro)
    if rng.random() < 0.35:
        for _ in range(int(rng.integers(3, 12))):
            x, y = rng.normal(0, 0.08, 2)
            r = rng.uniform(0.02, 0.07) * px
            pts = [(c + x * px + r * rng.uniform(0.5, 1.5) * math.cos(k / 9 * 6.283), c + y * px + r * rng.uniform(0.5, 1.5) * math.sin(k / 9 * 6.283)) for k in range(9)]
            cv2.fillPoly(img, [np.array(pts, np.int32)], jitter(rng, (60, 60, 60) if rng.random() < 0.6 else (230, 230, 230), 20))
    return img, S


# ---------------------------------------------------------------- camera

def look_at(C, T, roll):
    f = T - C
    f = f / np.linalg.norm(f)
    up = np.array([0.0, 1.0, 0.0])
    r = np.cross(f, up)
    r = r / np.linalg.norm(r)
    u = np.cross(r, f)
    cr, sr = math.cos(roll), math.sin(roll)
    r2 = cr * r + sr * u
    u2 = -sr * r + cr * u
    return r2, u2, f


class Cam:
    def __init__(self, C, T, roll, fov_v, W, H):
        self.C = C
        self.roll = roll
        self.r, self.u, self.f = look_at(C, T, roll)
        self.focal = (H / 2) / math.tan(fov_v / 2)
        self.W, self.H = W, H

    def cam(self, P):
        d = P - self.C
        return np.array([d @ self.r, d @ self.u, d @ self.f])

    def proj(self, P):
        x, y, z = self.cam(P)
        return np.array([self.W / 2 + self.focal * x / z, self.H / 2 - self.focal * y / z]), z


# ---------------------------------------------------------------- frecce

def arrow_geometry(rng, tip, d, R):
    """Parti di una freccia in metri: asta (cilindro), alette, cocca. d: direzione dalla punta verso la cocca."""
    L = rng.uniform(0.55, 0.75)
    rad = rng.uniform(0.0025, 0.005)
    kind = rng.choice(["legno", "legno", "carbonio", "alluminio"])
    if kind == "legno":
        col = jitter(rng, (200, 160, 110), 18)
    elif kind == "carbonio":
        col = jitter(rng, (40, 40, 44), 8)
    else:
        col = jitter(rng, (170, 172, 178), 12)
    vcol = VANE_COLORS[rng.integers(0, len(VANE_COLORS))]
    cock = VANE_COLORS[rng.integers(0, len(VANE_COLORS))] if rng.random() < 0.4 else vcol
    vl = rng.uniform(0.06, 0.12)
    vh = rng.uniform(0.012, 0.028)
    phi0 = rng.uniform(0, 2 * math.pi)
    bands = []
    if rng.random() < 0.6:
        bc = jitter(rng, (30, 30, 30), 10) if rng.random() < 0.6 else VANE_COLORS[rng.integers(0, len(VANE_COLORS))]
        start = L - 0.03 - vl - rng.uniform(0.01, 0.04)
        for k in range(int(rng.integers(1, 4))):
            bands.append((start - k * 0.012, start - k * 0.012 - rng.uniform(0.003, 0.008), bc))
    return dict(L=L, rad=rad, col=col, vcol=vcol, cock=cock, vl=vl, vh=vh, phi0=phi0, bands=bands, tip=tip, d=d,
                nock=jitter(rng, (230, 60, 40), 60))


def perp_basis(d):
    a = np.array([1.0, 0, 0]) if abs(d[0]) < 0.9 else np.array([0, 1.0, 0])
    e1 = np.cross(d, a)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    return e1, e2


def draw_arrow_segment(layer, cam, A, t0, t1, near):
    """Disegna il tratto [t0, t1] (metri dalla punta) dell'asta e delle alette che ci cadono, su layer RGBA."""
    tip, d = A["tip"], A["d"]
    e1, e2 = perp_basis(d)
    polys = []  # (depth, poly, color)

    def P(t):
        return tip + d * t

    # asta: piccoli pezzi, larghezza dalla prospettiva, sfumatura cilindrica
    n = max(2, int((t1 - t0) / 0.01))
    for k in range(n):
        a, b = t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n
        pa, za = cam.proj(P(a))
        pb, zb = cam.proj(P(b))
        if za < near or zb < near:
            continue
        axis = pb - pa
        ln = np.linalg.norm(axis)
        if ln < 1e-6:
            continue
        nrm = np.array([-axis[1], axis[0]]) / ln
        wa = cam.focal * A["rad"] / za
        wb = cam.focal * A["rad"] / zb
        col = A["col"]
        for (bs, be, bc) in A["bands"]:
            if be <= (a + b) / 2 <= bs:
                col = bc
        if b > A["L"] - 0.015:
            col = A["nock"]
        # tre strisce: bordo scuro, corpo, riflesso
        for frac, shade in ((1.0, 0.6), (0.75, 0.95), (0.25, 1.25)):
            c = tuple(int(np.clip(v * shade, 0, 255)) for v in col)
            off = -0.25 if frac == 0.25 else 0.0
            q = np.array([pa + nrm * wa * (frac + off), pb + nrm * wb * (frac + off), pb - nrm * wb * (frac - off), pa - nrm * wa * (frac - off)])
            polys.append(((za + zb) / 2 - 1e-4 * frac, q, c))
    # alette
    vs = A["L"] - 0.03 - A["vl"]
    for k in range(3):
        phi = A["phi0"] + k * 2 * math.pi / 3
        out = math.cos(phi) * e1 + math.sin(phi) * e2
        c = A["cock"] if k == 0 else A["vcol"]
        m = 6
        for j in range(m):
            a = vs + A["vl"] * j / m
            b = vs + A["vl"] * (j + 1) / m
            if b < t0 or a > t1:
                continue
            ha = A["vh"] * (0.35 + 0.65 * j / m)
            hb = A["vh"] * (0.35 + 0.65 * (j + 1) / m)
            pts3 = [P(a) + out * A["rad"], P(b) + out * A["rad"], P(b) + out * (A["rad"] + hb), P(a) + out * (A["rad"] + ha)]
            proj = [cam.proj(q) for q in pts3]
            if min(z for _, z in proj) < near:
                continue
            shade = 0.7 + 0.45 * (0.5 + 0.5 * math.cos(phi * 1.3))
            cc = tuple(int(np.clip(v * shade, 0, 255)) for v in c)
            polys.append((float(np.mean([z for _, z in proj])), np.array([p for p, _ in proj]), cc))
    polys.sort(key=lambda x: -x[0])
    for _, q, c in polys:
        cv2.fillConvexPoly(layer, np.round(q * 4).astype(np.int32), (*c, 255), lineType=cv2.LINE_AA, shift=2)


# ---------------------------------------------------------------- scena

def score_at(r):
    if r > 1:
        return 0
    return int(min(10, 10 - math.floor(r / 0.1)))


def render(rng, max_side=560):
    portrait = rng.random() < 0.85
    aspect = rng.uniform(0.46, 0.8)
    H = max_side if portrait else int(max_side * aspect)
    W = int(max_side * aspect) if portrait else max_side
    R = float(rng.choice([0.2, 0.2, 0.2, 0.3, 0.3, 0.4, 0.61]))  # raggio faccia in metri (40, 60, 80, 122 cm)
    fov = math.radians(rng.uniform(60, 75)) if portrait else math.radians(rng.uniform(42, 55))
    # camera dietro le frecce, vicina (le cocche arrivano a pochi centimetri), un po' di lato
    for _ in range(50):
        dist = rng.uniform(0.7, 1.25) if rng.random() < 0.8 else rng.uniform(1.25, 2.0)
        C = np.array([rng.normal(0, 0.2), rng.normal(0.05, 0.2), dist])
        T = np.array([rng.normal(0, 0.15 * R), rng.normal(0, 0.15 * R), 0.0])
        cam = Cam(C, T, math.radians(rng.normal(0, 6)), fov, W, H)
        o, _ = cam.proj(np.zeros(3))
        e, _ = cam.proj(np.array([R, 0, 0]))
        have = np.linalg.norm(e - o)
        if 0.18 * W < have < 0.6 * W:
            break
    else:
        return None
    want = have
    # piano del bersaglio: omografia texture -> immagine
    n = 1400
    tex, S = face_texture(rng, n, R)
    corners_tex = np.array([[0, 0], [n - 1, 0], [n - 1, n - 1], [0, n - 1]], np.float32)
    world = [np.array([(x / (n - 1) * 2 - 1) * S * R, -(y / (n - 1) * 2 - 1) * S * R, 0.0]) for x, y in corners_tex]
    proj = [cam.proj(p) for p in world]
    if min(z for _, z in proj) < 0.05:
        return None
    Hm = cv2.getPerspectiveTransform(corners_tex, np.array([p for p, _ in proj], np.float32))
    img = cv2.warpPerspective(tex, Hm, (W, H), flags=cv2.INTER_AREA if have / want > 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    # luce: gradiente e vignettatura
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    g = 1 + rng.uniform(-0.25, 0.25) * (xx / W - 0.5) + rng.uniform(-0.25, 0.25) * (yy / H - 0.5)
    vig = 1 - rng.uniform(0, 0.35) * (((xx - W / 2) / W) ** 2 + ((yy - H / 2) / H) ** 2) * 2
    img = img * (g * vig)[..., None] * rng.uniform(0.75, 1.15)
    wb = np.array([rng.uniform(0.9, 1.08), 1.0, rng.uniform(0.88, 1.1)], np.float32)
    img = np.clip(img * wb, 0, 255)
    focus_sigma_target = rng.uniform(0, 0.9)
    if focus_sigma_target > 0.3:
        img = cv2.GaussianBlur(img, (0, 0), focus_sigma_target)

    # frecce
    na = int(rng.choice([0, 1, 2, 3, 3, 4, 5, 5, 6, 6, 6, 7, 8]))
    center = rng.normal(0, 0.25, 2)
    spread = rng.uniform(0.08, 0.45)
    base = np.array([rng.normal(0, 0.12), rng.normal(-0.03, 0.12), 1.0])
    base /= np.linalg.norm(base)
    arrows = []
    for _ in range(na):
        if rng.random() < 0.85:
            x, y = center + rng.normal(0, spread, 2)
        else:
            x, y = rng.uniform(-1.25, 1.25, 2)
        tip = np.array([x * R, y * R, 0.0])
        d = base + rng.normal(0, 0.05, 3)
        d[2] = abs(d[2])
        d /= np.linalg.norm(d)
        arrows.append(arrow_geometry(rng, tip, d, R))
    # ombre delle aste sul bersaglio (luce da davanti, un po' di lato)
    if rng.random() < 0.7 and arrows:
        Ld = np.array([rng.normal(0, 0.5), rng.normal(0.4, 0.4), 1.0])
        Ld /= np.linalg.norm(Ld)
        sh = np.zeros((H, W), np.float32)
        for A in arrows:
            pts = []
            for t in np.linspace(0, A["L"], 24):
                P3 = A["tip"] + A["d"] * t
                Q = P3 - Ld * (P3[2] / Ld[2])
                p, z = cam.proj(Q)
                pts.append(p)
            w = max(1, int(round(cam.focal * A["rad"] * 2 / np.linalg.norm(C))))
            cv2.polylines(sh, [np.round(np.array(pts) * 4).astype(np.int32)], False, 1.0, w * 4, lineType=cv2.LINE_AA, shift=2)
        sh = cv2.GaussianBlur(sh, (0, 0), rng.uniform(1.5, 5))
        img = img * (1 - rng.uniform(0.25, 0.55) * np.clip(sh, 0, 1))[..., None]
    # ordine: dalla più lontana alla più vicina (profondità del punto medio)
    arrows.sort(key=lambda A: -cam.cam(A["tip"] + A["d"] * A["L"] / 2)[2])
    zf = np.linalg.norm(C - T)
    aperture = rng.uniform(0.0, 0.006)
    near = 0.04
    occl = np.zeros((H, W), np.int16) - 1
    for idx, A in enumerate(arrows):
        cuts = [0.0, 0.15, 0.3, 0.45, A["L"]]
        for a, b in zip(cuts[:-1], cuts[1:]):
            layer = np.zeros((H, W, 4), np.uint8)
            draw_arrow_segment(layer, cam, A, a, b, near)
            if not layer[..., 3].any():
                continue
            _, z = cam.proj(A["tip"] + A["d"] * (a + b) / 2)
            if z <= near:
                continue
            sig = min(12.0, cam.focal * aperture * abs(1 / z - 1 / zf))
            lf = layer.astype(np.float32)
            if sig > 0.4:
                lf = cv2.GaussianBlur(lf, (0, 0), sig)
            al = lf[..., 3:4] / 255
            img = img * (1 - al) + lf[..., :3] * al
            occl[lf[..., 3] > 128] = idx
        # foro d'ingresso
        p, z = cam.proj(A["tip"])
        if 0 <= p[0] < W and 0 <= p[1] < H:
            r = max(1.0, cam.focal * A["rad"] * 1.3 / z)
            cv2.circle(img, (int(round(p[0] * 4)), int(round(p[1] * 4))), int(r * 4), (20, 20, 20), -1, lineType=cv2.LINE_AA, shift=2)

    # rumore, compressione
    img = img + rng.normal(0, rng.uniform(1, 5), img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)
    q = int(rng.uniform(55, 92))
    ok, enc = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, q])
    img = cv2.cvtColor(cv2.imdecode(enc, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)

    labels = []
    for idx, A in enumerate(arrows):
        p, z = cam.proj(A["tip"])
        if not (0 <= p[0] < W and 0 <= p[1] < H):
            continue
        xi, yi = int(p[0]), int(p[1])
        hidden = bool(occl[yi, xi] > idx) if 0 <= yi < H and 0 <= xi < W else False
        tail, _ = cam.proj(A["tip"] + A["d"] * 0.2)
        rface = float(np.hypot(A["tip"][0], A["tip"][1]) / R)
        labels.append(dict(x=float(p[0]), y=float(p[1]), tx=float(tail[0]), ty=float(tail[1]), face=[float(A["tip"][0] / R), float(-A["tip"][1] / R)],
                           r=rface, score=score_at(rface), hidden=hidden))
    # omografia faccia (unità raggio, y in giù come nell'app) -> immagine
    fc = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]], np.float32)
    fimg = np.array([cam.proj(np.array([x * R, -y * R, 0.0]))[0] for x, y in fc], np.float32)
    Hf = cv2.getPerspectiveTransform(fc, fimg)
    return img, dict(w=W, h=H, arrows=labels, face_h=Hf.tolist())


def crop(img, lab, rng, size=320, jit=True):
    """Ritaglio quadrato attorno alla faccia (lato 2,6 raggi), come farà l'app dopo aver trovato la faccia."""
    Hf = np.array(lab["face_h"], np.float64)

    def f2i(x, y):
        v = Hf @ np.array([x, y, 1.0])
        return v[:2] / v[2]

    o = f2i(0, 0)
    rad = np.mean([np.linalg.norm(f2i(math.cos(a), math.sin(a)) - o) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)])
    if jit:
        o = o + rng.normal(0, 0.06 * rad, 2)
        rad = rad * math.exp(rng.normal(0, 0.08))
    half = 1.3 * rad
    k = size / (2 * half)
    M = np.array([[k, 0, size / 2 - k * o[0]], [0, k, size / 2 - k * o[1]]], np.float32)
    out = cv2.warpAffine(img, M, (size, size), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    pts = []
    for a in lab["arrows"]:
        x, y = M @ np.array([a["x"], a["y"], 1.0])
        if 0 <= x < size and 0 <= y < size:
            pts.append([float(x), float(y), 1.0 if a["hidden"] else 0.0])
    return out, pts


def main():
    out = sys.argv[1]
    count = int(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(seed)
    done = 0
    with open(os.path.join(out, "labels.jsonl"), "a") as fh:
        while done < count:
            res = render(rng)
            if res is None:
                continue
            img, lab = res
            name = f"s{seed:03d}_{done:05d}.jpg"
            cv2.imwrite(os.path.join(out, name), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
            lab["file"] = name
            fh.write(json.dumps(lab) + "\n")
            done += 1


if __name__ == "__main__":
    main()
