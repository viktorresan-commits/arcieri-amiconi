"""Aggiunge al paglione (target.glb) la zampa anteriore che manca: copia speculare (piano z = 0) del cavalletto
«Poteau.000» (legno e ferri), con le facce girate perché restino visibili da fuori."""
import json, struct, sys
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read()
L = struct.unpack('<I', b[12:16])[0]
J = json.loads(b[20:20 + L])
bl = struct.unpack('<I', b[20 + L:24 + L])[0]
B = bytearray(b[28 + L:28 + L + bl])
assert len(J['buffers']) == 1
if any(m.get('name') == 'Poteau.000.specchio' for m in J['meshes']):
    sys.exit('già fatto')

def read(i):
    a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    assert bv.get('byteStride') in (None, n * np.dtype(dt).itemsize)
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    arr = np.frombuffer(bytes(B), dtype=dt, count=a['count'] * n, offset=off).copy()
    return (arr.reshape(-1, n) if n > 1 else arr), a

def add(arr, like, target):
    global B
    while len(B) % 4: B.append(0)
    raw = arr.astype(arr.dtype).tobytes()
    J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': len(raw), **({'target': target} if target else {})})
    B += raw
    a = {'bufferView': len(J['bufferViews']) - 1, 'componentType': like['componentType'], 'count': like['count'], 'type': like['type']}
    if like['type'] == 'VEC3' and 'min' in like:
        a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
    J['accessors'].append(a)
    return len(J['accessors']) - 1

src_mesh = next(m for m in J['meshes'] if m.get('name') == 'Poteau.000')
prims = []
for p in src_mesh['primitives']:
    P, aP = read(p['attributes']['POSITION']); N, aN = read(p['attributes']['NORMAL']); T, aT = read(p['attributes']['TEXCOORD_0']); I, aI = read(p['indices'])
    P = P.copy(); P[:, 2] *= -1
    N = N.copy(); N[:, 2] *= -1
    I = I.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
    prims.append({'attributes': {'POSITION': add(P.astype(np.float32), aP, 34962), 'NORMAL': add(N.astype(np.float32), aN, 34962), 'TEXCOORD_0': add(T.astype(np.float32), aT, 34962)}, 'indices': add(I.astype(I.dtype), aI, 34963), 'material': p['material']})
J['meshes'].append({'name': 'Poteau.000.specchio', 'primitives': prims})
J['nodes'].append({'name': 'Poteau.000.specchio', 'mesh': len(J['meshes']) - 1})
J['scenes'][J.get('scene', 0)]['nodes'].append(len(J['nodes']) - 1)
while len(B) % 4: B.append(0)
J['buffers'][0]['byteLength'] = len(B)
js = json.dumps(J, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(B)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(B), 0x004E4942) + bytes(B)
open(dst, 'wb').write(out)
print('ok', len(b), '->', len(out))
