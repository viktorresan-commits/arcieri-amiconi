"""Crea i dati di addestramento: ritagli 320x320 attorno alla faccia con i punti d'ingresso delle frecce.

Uso: python3 make_dataset.py OUT_DIR N_PER_WORKER WORKERS [SEED0]
Scrive OUT_DIR/shard_<seed>.npz con images (N,320,320,3 uint8) e points (lista x, y, nascosta).
"""
import json
import os
import sys
from multiprocessing import Process

import numpy as np

import gen


def work(out, n, seed):
    rng = np.random.default_rng(seed)
    imgs = []
    pts = []
    while len(imgs) < n:
        res = gen.render(rng)
        if res is None:
            continue
        img, lab = res
        c, p = gen.crop(img, lab, rng)
        imgs.append(c)
        pts.append(p)
    np.savez_compressed(os.path.join(out, f"shard_{seed:04d}.npz"), images=np.stack(imgs), points=np.array(json.dumps(pts)))


def main():
    out = sys.argv[1]
    n = int(sys.argv[2])
    workers = int(sys.argv[3])
    seed0 = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
    os.makedirs(out, exist_ok=True)
    procs = [Process(target=work, args=(out, n, seed0 + k)) for k in range(workers)]
    for p in procs:
        p.start()
    for p in procs:
        p.join()
        if p.exitcode:
            raise SystemExit(f"worker fallito: {p.exitcode}")


if __name__ == "__main__":
    main()
