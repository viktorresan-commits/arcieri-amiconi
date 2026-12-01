"""Addestra il riconoscitore dei punti d'ingresso delle frecce (mappa di calore a 1/4 di risoluzione).

Rete piccola addestrata da zero (nessun peso pre-addestrato di terzi), esportata in ONNX per
onnxruntime-web nel telefono.

Uso: python train.py DATA_DIR OUT_DIR [--hours 4.5] [--batch 16]
"""
import argparse
import glob
import json
import math
import os
import time

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

SIZE = 320
STRIDE = 4
OUT = SIZE // STRIDE
MEAN = 0.5
STD = 0.25


def cbr(i, o, s=1):
    return nn.Sequential(nn.Conv2d(i, o, 3, s, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.stem = cbr(3, 16, 2)  # 160
        self.s1 = nn.Sequential(cbr(16, 24, 2), cbr(24, 24))  # 80
        self.s2 = nn.Sequential(cbr(24, 48, 2), cbr(48, 48))  # 40
        self.s3 = nn.Sequential(cbr(48, 96, 2), cbr(96, 96), cbr(96, 96))  # 20
        self.s4 = nn.Sequential(cbr(96, 160, 2), cbr(160, 160), cbr(160, 160))  # 10
        self.d3 = cbr(160 + 96, 96)
        self.d2 = cbr(96 + 48, 64)
        self.d1 = cbr(64 + 24, 32)
        self.head = nn.Sequential(cbr(32, 32), nn.Conv2d(32, 3, 1))
        nn.init.constant_(self.head[-1].bias, 0.0)
        with torch.no_grad():
            self.head[-1].bias[0] = -4.0  # all'inizio quasi nessun punto

    def forward(self, x):
        x = self.stem(x)
        a = self.s1(x)
        b = self.s2(a)
        c = self.s3(b)
        d = self.s4(c)
        u = F.interpolate(d, scale_factor=2, mode="nearest")
        u = self.d3(torch.cat([u, c], 1))
        u = F.interpolate(u, scale_factor=2, mode="nearest")
        u = self.d2(torch.cat([u, b], 1))
        u = F.interpolate(u, scale_factor=2, mode="nearest")
        u = self.d1(torch.cat([u, a], 1))
        return self.head(u)


class Export(nn.Module):
    """Per l'app: entra l'immagine 0-255 (1,3,320,320), esce calore (0-1) e scarto sub-pixel."""

    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, x):
        y = self.net((x / 255.0 - MEAN) / STD)
        return torch.cat([torch.sigmoid(y[:, :1]), y[:, 1:]], 1)


# ---------------------------------------------------------------- dati

def load(data):
    imgs, pts = [], []
    for f in sorted(glob.glob(os.path.join(data, "*.npz"))):
        z = np.load(f)
        imgs.append(z["images"])
        pts.extend(json.loads(str(z["points"])))
    return np.concatenate(imgs), pts


def augment(img, p, rng):
    p = [list(q) for q in p]
    if rng.random() < 0.5:
        img = img[:, ::-1]
        p = [[SIZE - 1 - x, y, h] for x, y, h in p]
    k = int(rng.integers(0, 4))
    for _ in range(k):  # rotazione di 90° in senso orario
        img = np.rot90(img, -1)
        p = [[SIZE - 1 - y, x, h] for x, y, h in p]
    img = np.ascontiguousarray(img).astype(np.float32)
    # colore, contrasto, luce
    img = img * rng.uniform(0.7, 1.3) + rng.uniform(-25, 25)
    img = img * rng.uniform(0.85, 1.15, 3)
    g = img.mean(2, keepdims=True)
    img = g + (img - g) * rng.uniform(0.6, 1.4)
    if rng.random() < 0.3:
        img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.5, 1.5))
    img = img + rng.normal(0, rng.uniform(0, 6), img.shape)
    return np.clip(img, 0, 255), p


def targets(p):
    heat = np.zeros((OUT, OUT), np.float32)
    mask = np.ones((OUT, OUT), np.float32)
    off = np.zeros((2, OUT, OUT), np.float32)
    offm = np.zeros((OUT, OUT), np.float32)
    yy, xx = np.mgrid[0:OUT, 0:OUT]
    for x, y, hidden in p:
        cx, cy = x / STRIDE, y / STRIDE
        ix, iy = int(cx), int(cy)
        if not (0 <= ix < OUT and 0 <= iy < OUT):
            continue
        d2 = (xx - cx) ** 2 + (yy - cy) ** 2
        if hidden:
            mask[d2 < 6] = 0  # punta coperta: non si impara né sì né no
            continue
        heat = np.maximum(heat, np.exp(-d2 / (2 * 1.2 ** 2)))
        heat[iy, ix] = 1.0
        off[0, iy, ix] = cx - ix
        off[1, iy, ix] = cy - iy
        offm[iy, ix] = 1
    return heat, mask, off, offm


def batch(imgs, pts, idx, rng, aug=True):
    X, Hh, M, O, OM = [], [], [], [], []
    for i in idx:
        img, p = (augment(imgs[i], pts[i], rng) if aug else (imgs[i].astype(np.float32), pts[i]))
        h, m, o, om = targets(p)
        X.append(((img / 255.0 - MEAN) / STD).transpose(2, 0, 1))
        Hh.append(h)
        M.append(m)
        O.append(o)
        OM.append(om)
    t = lambda a: torch.from_numpy(np.stack(a).astype(np.float32))
    return t(X), t(Hh), t(M), t(O), t(OM)


def loss_fn(y, heat, mask, off, offm):
    """Focal loss di CenterNet sul calore + L1 sullo scarto ai punti."""
    p = torch.sigmoid(y[:, 0]).clamp(1e-4, 1 - 1e-4)
    pos = (heat >= 1).float()
    neg = (1 - pos) * mask
    lp = -((1 - p) ** 2) * torch.log(p) * pos
    ln = -((1 - heat) ** 4) * (p ** 2) * torch.log(1 - p) * neg
    npos = pos.sum().clamp(min=1)
    lh = (lp.sum() + ln.sum()) / npos
    lo = (F.l1_loss(y[:, 1:], off, reduction="none").sum(1) * offm).sum() / offm.sum().clamp(min=1)
    return lh + lo, lh.item(), lo.item()


def decode(out, thr=0.3):
    """Picchi della mappa (massimi locali 3x3 sopra soglia) → punti nel ritaglio."""
    h = out[0]
    m = F.max_pool2d(h[None, None], 3, 1, 1)[0, 0]
    ys, xs = torch.nonzero((h == m) & (h > thr), as_tuple=True)
    res = []
    for y, x in zip(ys.tolist(), xs.tolist()):
        res.append(((x + out[1, y, x].item()) * STRIDE, (y + out[2, y, x].item()) * STRIDE, h[y, x].item()))
    return res


def evaluate(model, imgs, pts):
    model.eval()
    tp = fp = fn = 0
    err = []
    with torch.no_grad():
        for s in range(0, len(imgs), 32):
            X, *_ = batch(imgs, pts, range(s, min(len(imgs), s + 32)), None, aug=False)
            y = model(X)
            y = torch.cat([torch.sigmoid(y[:, :1]), y[:, 1:]], 1)
            for k in range(len(X)):
                found = decode(y[k])
                truth = [q for q in pts[s + k] if not q[2]]
                used = set()
                for x, yv, _ in truth:
                    best, bd = None, 1e9
                    for j, (a, b, _) in enumerate(found):
                        if j in used:
                            continue
                        d = math.hypot(a - x, b - yv)
                        if d < bd:
                            best, bd = j, d
                    if best is not None and bd < 8:
                        used.add(best)
                        tp += 1
                        err.append(bd)
                    else:
                        fn += 1
                fp += len(found) - len(used)
    model.train()
    return dict(tp=tp, fp=fp, fn=fn, err=float(np.mean(err)) if err else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data")
    ap.add_argument("out")
    ap.add_argument("--hours", type=float, default=4.5)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--lr", type=float, default=2e-3)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    torch.set_num_threads(os.cpu_count() or 4)
    imgs, pts = load(a.data)
    n = len(imgs)
    nval = min(300, n // 10)
    vi, vp = imgs[:nval], pts[:nval]
    ti, tpts = imgs[nval:], pts[nval:]
    print(f"immagini: {len(ti)} addestramento, {nval} prova", flush=True)
    model = Net()
    print("parametri", sum(p.numel() for p in model.parameters()), flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    rng = np.random.default_rng(0)
    t0 = time.time()
    budget = a.hours * 3600
    step = 0
    best = None
    log = []
    while time.time() - t0 < budget:
        order = rng.permutation(len(ti))
        for s in range(0, len(order) - a.batch + 1, a.batch):
            el = time.time() - t0
            if el > budget:
                break
            lr = a.lr * 0.5 * (1 + math.cos(math.pi * min(1.0, el / budget)))
            for g in opt.param_groups:
                g["lr"] = lr
            X, Hh, M, O, OM = batch(ti, tpts, order[s:s + a.batch], rng)
            y = model(X)
            loss, lh, lo = loss_fn(y, Hh, M, O, OM)
            opt.zero_grad()
            loss.backward()
            opt.step()
            step += 1
            if step % 50 == 0:
                print(f"passo {step} {el / 60:.0f} min lr {lr:.5f} calore {lh:.3f} scarto {lo:.3f}", flush=True)
            if step % 1000 == 0:
                ev = evaluate(model, vi, vp)
                ev.update(step=step, minutes=round(el / 60))
                log.append(ev)
                print("prova", ev, flush=True)
                score = ev["tp"] - ev["fp"]
                if best is None or score > best:
                    best = score
                    torch.save(model.state_dict(), os.path.join(a.out, "best.pt"))
    torch.save(model.state_dict(), os.path.join(a.out, "last.pt"))
    ev = evaluate(model, vi, vp)
    ev.update(step=step, minutes=round((time.time() - t0) / 60), final=True)
    log.append(ev)
    print("prova finale", ev, flush=True)
    with open(os.path.join(a.out, "log.json"), "w") as fh:
        json.dump(log, fh)
    for name in ("last", "best"):
        path = os.path.join(a.out, f"{name}.pt")
        if not os.path.exists(path):
            continue
        net = Net()
        net.load_state_dict(torch.load(path, map_location="cpu"))
        net.eval()
        torch.onnx.export(Export(net), torch.zeros(1, 3, SIZE, SIZE), os.path.join(a.out, f"frecce-{name}.onnx"),
                          input_names=["image"], output_names=["out"], opset_version=17, dynamo=False)
    print("fatto", flush=True)


if __name__ == "__main__":
    main()
