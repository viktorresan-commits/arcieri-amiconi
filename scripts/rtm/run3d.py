"""RTMW3D sugli stessi riquadri del primo giro. uso: run3d.py <id> <modello.onnx> <etichetta> [passo]"""
import glob, sys
sys.path.insert(0, "/home/claude/rtmeval")
import cv2, numpy as np, onnxruntime as ort
from rtm import warp_matrix
vid, model, tag = sys.argv[1], sys.argv[2], sys.argv[3]
step = int(sys.argv[4]) if len(sys.argv) > 4 else 1
r = np.load(f"/home/claude/rtmeval/out/{vid}_rtm.npz")
so = ort.SessionOptions(); so.intra_op_num_threads = 1
s = ort.InferenceSession(model, so, providers=["CPUExecutionProvider"])
W, H = 288, 384
files = sorted(glob.glob(f"/home/claude/rtmeval/frames/{vid}/f*.jpg"))
K, S, Z = [], [], []
for k, f in enumerate(files):
    b = r["box"][k]
    if np.isnan(b[0]) or k % step:
        K.append(np.full((133, 2), np.nan)); S.append(np.zeros(133)); Z.append(np.full(133, np.nan)); continue
    x1, y1, x2, y2 = b[:4]
    c = np.array([(x1 + x2) / 2, (y1 + y2) / 2], np.float32)
    bw, bh = (x2 - x1) * 1.25, (y2 - y1) * 1.25
    if bw > bh * W / H: bh = bw * H / W
    else: bw = bh * W / H
    sc = np.array([bw, bh], np.float32)
    img = cv2.warpAffine(cv2.imread(f), warp_matrix(c, sc, W, H), (W, H), flags=cv2.INTER_LINEAR)[..., ::-1]
    x = (img.astype(np.float32) - np.array([123.675, 116.28, 103.53], np.float32)) / np.array([58.395, 57.12, 57.375], np.float32)
    sx, sy, sz = s.run(None, {"input": x.transpose(2, 0, 1)[None].copy()})
    sx, sy, sz = sx[0], sy[0], sz[0]
    K.append(np.stack([sx.argmax(1) / 2.0, sy.argmax(1) / 2.0], 1) / np.array([W, H]) * sc + c - sc / 2)
    S.append(np.minimum(sx.max(1), sy.max(1)))
    Z.append((sz.argmax(1) / 2.0 / (W / 2) - 1) * 2.1744869)
np.savez(f"/home/claude/r3d/{vid}_{tag}.npz", kp=np.array(K), sc=np.array(S), z=np.array(Z))
print("ok", vid, tag)
