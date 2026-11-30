"""MediaPipe (come l'app) e RTMPose wholebody sugli stessi fotogrammi.

uso: python3 -I run.py <id video>   ->  out/<id>_mp.json, out/<id>_rtm.npz
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
from PIL import Image as PI

from rtm import Det, Pose

BASE = os.environ.get("RTM_DIR", "rtmeval")  # fotogrammi in BASE/frames/<id>/f0001.jpg, risultati in BASE/out

vid = sys.argv[1]
files = sorted(glob.glob(f"{BASE}/frames/{vid}/f*.jpg"))
os.makedirs(f"{BASE}/out", exist_ok=True)
fps = 30.0

pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
    base_options=mpt.BaseOptions(model_asset_path="modelli/pose_landmarker_heavy.task"),
    running_mode=vision.RunningMode.VIDEO, num_poses=1,
    min_pose_detection_confidence=0.5, min_pose_presence_confidence=0.5, min_tracking_confidence=0.5))
hands = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
    base_options=mpt.BaseOptions(model_asset_path="modelli/hand_landmarker.task"),
    running_mode=vision.RunningMode.IMAGE, num_hands=1,
    min_hand_detection_confidence=0.3, min_hand_presence_confidence=0.3))
det = Det()
rp = Pose()

frames = []
R = []
S = []
B = []
prev_box = None
for k, f in enumerate(files):
    bgr = cv2.imread(f)
    H, W = bgr.shape[:2]
    img = mp.Image.create_from_file(f)
    arr = img.numpy_view()
    # --- RTMPose: riquadro dal rilevatore, la persona più grande (o la più vicina a quella di prima)
    boxes = det(bgr)
    box = None
    if boxes:
        if prev_box is None:
            box = max(boxes, key=lambda q: (q[2] - q[0]) * (q[3] - q[1]))
        else:
            pc = np.array([(prev_box[0] + prev_box[2]) / 2, (prev_box[1] + prev_box[3]) / 2])
            box = min(boxes, key=lambda q: np.hypot((q[0] + q[2]) / 2 - pc[0], (q[1] + q[3]) / 2 - pc[1]) - 0.5 * np.sqrt((q[2] - q[0]) * (q[3] - q[1])))
    elif prev_box is not None:
        box = prev_box
    if box is not None:
        kp, sc = rp(bgr, box)
        R.append(kp)
        S.append(sc)
        B.append(box[:4])
        prev_box = box
    else:
        R.append(np.full((133, 2), np.nan))
        S.append(np.zeros(133))
        B.append([np.nan] * 4)
    # --- MediaPipe come in tools/extract_lm.py
    res = pose.detect_for_video(img, int(k * 1000 / fps))
    if not res.pose_landmarks:
        frames.append(None)
        continue
    lm = res.pose_landmarks[0]
    wl = res.pose_world_landmarks[0] if res.pose_world_landmarks else None
    body = []
    for i, p in enumerate(lm):
        q = {"x": p.x, "y": p.y, "z": p.z, "visibility": p.visibility}
        if wl:
            q.update({"xw": wl[i].x, "yw": wl[i].y, "zw": wl[i].z})
        body.append(q)
    px = lambda i: (body[i]["x"] * W, body[i]["y"] * H)
    sh = max(H * 0.1, np.hypot(px(11)[0] - px(12)[0], px(11)[1] - px(12)[1]))
    extra = []
    for wrist, elbow in ((15, 13), (16, 14)):
        got = None
        if body[wrist]["visibility"] >= 0.25:
            wx, wy = px(wrist)
            ex, ey = px(elbow)
            cx, cy = wx + (wx - ex) * 0.35, wy + (wy - ey) * 0.35
            side = int(max(48, min(max(W, H), max(sh * 1.1, np.hypot(wx - ex, wy - ey) * 1.6))))
            x0 = int(max(0, min(W - side, cx - side / 2)))
            y0 = int(max(0, min(H - side, cy - side / 2)))
            crop = np.ascontiguousarray(arr[y0:y0 + side, x0:x0 + side])
            k2 = min(2.5, 320 / side)
            ci = PI.fromarray(crop).resize((max(1, int(crop.shape[1] * k2)), max(1, int(crop.shape[0] * k2))))
            mi = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.array(ci)))
            hr = hands.detect(mi)
            if hr.hand_landmarks:
                sw, shh = crop.shape[1], crop.shape[0]
                cand = [{"x": (x0 + p.x * sw) / W, "y": (y0 + p.y * shh) / H, "z": p.z * sw / W, "visibility": 0.9} for p in hr.hand_landmarks[0]]
                if np.hypot(cand[0]["x"] * W - wx, cand[0]["y"] * H - wy) <= max(sh * 0.5, 40):
                    got = cand
        extra.extend(got if got else [{"x": body[wrist]["x"], "y": body[wrist]["y"], "z": 0, "visibility": 0} for _ in range(21)])
    extra.extend([{"x": body[0]["x"], "y": body[0]["y"], "z": 0, "visibility": 0} for _ in range(58)])
    frames.append(body + extra)
    if k % 50 == 0:
        print(vid, k, len(files), flush=True)

json.dump(frames, open(f"{BASE}/out/{vid}_mp.json", "w"))
np.savez(f"{BASE}/out/{vid}_rtm.npz", kp=np.array(R), sc=np.array(S), box=np.array(B, dtype=float), W=W, H=H)
print("ok", vid, len(frames), sum(1 for f in frames if f))
