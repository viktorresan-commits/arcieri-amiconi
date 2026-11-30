"""RTMDet-nano (persona) + RTMPose wholebody 133 punti (COCO-WholeBody) con onnxruntime, come rtmlib."""
import cv2
import numpy as np
import onnxruntime as ort

DET = "modelli/rtmdet_nano.onnx"
POSE = "modelli/rtmw-l.onnx"


class Det:
    def __init__(self, path=DET, size=320):
        self.s = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
        self.size = size

    def __call__(self, bgr, thr=0.3):
        h, w = bgr.shape[:2]
        r = min(self.size / h, self.size / w)
        pad = np.full((self.size, self.size, 3), 114, np.uint8)
        rs = cv2.resize(bgr, (int(w * r), int(h * r)), interpolation=cv2.INTER_LINEAR)
        pad[: rs.shape[0], : rs.shape[1]] = rs
        x = (pad.astype(np.float32) - np.array([103.53, 116.28, 123.675], np.float32)) / np.array([57.375, 57.12, 58.395], np.float32)
        dets, labels = self.s.run(None, {"input": x.transpose(2, 0, 1)[None]})
        out = []
        for d, l in zip(dets[0], labels[0]):
            if d[4] >= thr and int(l) == 0:
                out.append([d[0] / r, d[1] / r, d[2] / r, d[3] / r, float(d[4])])
        return out


def warp_matrix(center, scale, out_w, out_h):
    sw = scale[0]
    src_dir = np.array([0.0, sw * -0.5])
    dst_dir = np.array([0.0, out_w * -0.5])
    src = np.zeros((3, 2), np.float32)
    dst = np.zeros((3, 2), np.float32)
    src[0] = center
    src[1] = center + src_dir
    dst[0] = [out_w * 0.5, out_h * 0.5]
    dst[1] = dst[0] + dst_dir

    def third(a, b):
        d = a - b
        return b + np.array([-d[1], d[0]])

    src[2] = third(src[0], src[1])
    dst[2] = third(dst[0], dst[1])
    return cv2.getAffineTransform(src, dst)


class Pose:
    def __init__(self, path=POSE, rgb=True):
        self.s = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
        self.h, self.w = self.s.get_inputs()[0].shape[2:]
        self.rgb = rgb

    def __call__(self, bgr, box, pad=1.25):
        x1, y1, x2, y2 = box[:4]
        c = np.array([(x1 + x2) / 2, (y1 + y2) / 2], np.float32)
        bw, bh = (x2 - x1) * pad, (y2 - y1) * pad
        asp = self.w / self.h
        if bw > bh * asp:
            bh = bw / asp
        else:
            bw = bh * asp
        sc = np.array([bw, bh], np.float32)
        M = warp_matrix(c, sc, self.w, self.h)
        img = cv2.warpAffine(bgr, M, (self.w, self.h), flags=cv2.INTER_LINEAR)
        if self.rgb:
            img = img[..., ::-1]
        x = (img.astype(np.float32) - np.array([123.675, 116.28, 103.53], np.float32)) / np.array([58.395, 57.12, 57.375], np.float32)
        sx, sy = self.s.run(None, {"input": x.transpose(2, 0, 1)[None].copy()})
        sx, sy = sx[0], sy[0]
        ix = sx.argmax(1)
        iy = sy.argmax(1)
        vx = sx.max(1)
        vy = sy.max(1)
        score = np.minimum(vx, vy)
        loc = np.stack([ix / 2.0, iy / 2.0], 1)
        kp = loc / np.array([self.w, self.h]) * sc + c - sc / 2
        return kp, score
