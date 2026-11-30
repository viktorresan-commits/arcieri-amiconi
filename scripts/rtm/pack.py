"""Impacchetta un modello ONNX per il browser: i pesi float32 grandi diventano int8 a blocchi (scala per blocco),
il resto del file resta byte per byte. Nel browser si ricostruisce il file originale (stessa lunghezza) e si apre
con onnxruntime-web.

File di uscita (<nome>.rtm):
  intestazione  b"RTMQ" u32 versione=1 u32 dimensione_originale u32 blocco u32 n_tensori u32 lunghezza_scheletro
  scheletro     il file ONNX senza i dati dei tensori impacchettati (zlib)
  tabella       per tensore: u32 posizione nel file originale, u32 numero di valori
  dati          per tensore: scale float16 (una per blocco) poi i valori int8
uso: python3 -I pack.py <modello.onnx> <uscita> [--check]
"""
import struct
import sys
import zlib

import numpy as np


def varint(b, i):
    r = 0
    s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        s += 7
        if c < 0x80:
            return r, i


def fields(b, start, end):
    i = start
    while i < end:
        key, i = varint(b, i)
        f, w = key >> 3, key & 7
        if w == 0:
            v, i = varint(b, i)
            yield f, w, v, None
        elif w == 1:
            yield f, w, None, (i, i + 8)
            i += 8
        elif w == 5:
            yield f, w, None, (i, i + 4)
            i += 4
        elif w == 2:
            ln, i = varint(b, i)
            yield f, w, None, (i, i + ln)
            i += ln
        else:
            raise ValueError(f"tipo di campo {w} non gestito")


def tensors(b):
    """dati float32 grezzi degli initializer: (posizione, byte, forma, nome)"""
    out = []
    for f, w, v, span in fields(b, 0, len(b)):
        if f == 7 and w == 2:  # ModelProto.graph
            for gf, gw, gv, gspan in fields(b, *span):
                if gf == 5 and gw == 2:  # GraphProto.initializer
                    dims, dtype, raw, name = [], None, None, ""
                    for tf, tw, tv, tspan in fields(b, *gspan):
                        if tf == 1:
                            if tw == 0:
                                dims.append(tv)
                            else:
                                j = tspan[0]
                                while j < tspan[1]:
                                    d, j = varint(b, j)
                                    dims.append(d)
                        elif tf == 2:
                            dtype = tv
                        elif tf == 8:
                            name = bytes(b[tspan[0]:tspan[1]]).decode()
                        elif tf == 9:
                            raw = tspan
                    if dtype == 1 and raw is not None:
                        out.append((raw[0], raw[1] - raw[0], dims, name))
    return out


def quant(x, blk):
    n = x.size
    pad = (-n) % blk
    xp = np.concatenate([x, np.zeros(pad, np.float32)]).reshape(-1, blk)
    s = np.abs(xp).max(1) / 127.0
    s16 = s.astype(np.float16)
    s = s16.astype(np.float32)
    q = np.where(s[:, None] > 0, np.round(xp / np.where(s[:, None] > 0, s[:, None], 1)), 0).clip(-127, 127).astype(np.int8)
    return s16, q.reshape(-1)[:n]


def dequant(s16, q, blk):
    n = q.size
    pad = (-n) % blk
    qp = np.concatenate([q, np.zeros(pad, np.int8)]).reshape(-1, blk).astype(np.float32)
    return (qp * s16.astype(np.float32)[:, None]).reshape(-1)[:n]


def main():
    src, dst = sys.argv[1], sys.argv[2]
    blk = 64
    b = bytearray(open(src, "rb").read())
    T = [t for t in tensors(b) if t[1] >= 4096]
    T.sort()
    print("tensori", len(T), "byte impacchettati", sum(t[1] for t in T), "su", len(b))
    skel = bytearray()
    last = 0
    table = []
    data = bytearray()
    recon = bytearray(b)
    for off, ln, dims, name in T:
        skel += b[last:off]
        last = off + ln
        x = np.frombuffer(bytes(b[off:off + ln]), np.float32)
        s16, q = quant(x, blk)
        table.append(struct.pack("<II", off, x.size))
        data += s16.tobytes() + q.tobytes()
        recon[off:off + ln] = dequant(s16, q, blk).astype(np.float32).tobytes()
    skel += b[last:]
    z = zlib.compress(bytes(skel), 9)
    head = b"RTMQ" + struct.pack("<IIIII", 1, len(b), blk, len(T), len(z))
    blob = head + z + b"".join(table) + data
    open(dst, "wb").write(blob)
    print("uscita", len(blob), "byte; scheletro", len(skel), "->", len(z))
    if "--check" in sys.argv:
        open(dst + ".check.onnx", "wb").write(recon)
        print("ricostruito per la prova:", dst + ".check.onnx")


main()
