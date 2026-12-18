/**
 * RTMW3D-l (OpenMMLab, Apache-2.0: 133 punti di corpo, piedi, viso e mani, ciascuno con la sua profondità) e
 * RTMDet-nano (la persona) nel browser con
 * onnxruntime-web (WebGPU se c'è, altrimenti WebAssembly). I modelli stanno in /modelli in un formato compatto
 * (pesi int8 a blocchi, vedi scripts/rtm/pack.py): qui si ricostruisce il file ONNX originale e si apre.
 * Pre e post-elaborazione come rtmlib (Tau-J/rtmlib), provate contro la versione Python sugli stessi fotogrammi.
 */
import type { RtmRead } from "./rtm-fuse";

const ORT_DIST = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/";
const POSE_PARTS = ["/modelli/rtmw3d-l-v1.rtm.1", "/modelli/rtmw3d-l-v1.rtm.2"];
/**
 * Il modello di prima (RTMW-l, 256×192, senza profondità): resta di riserva se il telefono non riesce ad aprire
 * quello nuovo; quando il nuovo funziona le sue parti si tolgono dalla memoria del telefono
 */
const OLD_PARTS = ["/modelli/rtmw-l-v1.rtm.1", "/modelli/rtmw-l-v1.rtm.2"];
const DET_PARTS = ["/modelli/rtmdet-nano-v1.rtm"];
const CACHE = "aa-modelli-v1";
const POSE_W = 288;
const POSE_H = 384;
const OLD_W = 192;
const OLD_H = 256;
/** metri di profondità coperti da metà dell'uscita del modello (z_range di RTMW3D) */
const Z_RANGE = 2.1744869;
const DET_S = 320;

export type Box = { x: number; y: number; w: number; h: number };
export type Tensor = { data: Float32Array; dims: readonly number[] };
export type Session = { inputNames: string[]; outputNames: string[]; run(feeds: Record<string, unknown>): Promise<Record<string, Tensor>> };
export type Ort = {
  env: { wasm: { wasmPaths?: string; numThreads?: number }; logLevel?: string };
  InferenceSession: { create(model: Uint8Array, options?: Record<string, unknown>): Promise<Session> };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
};

export type RtmEngine = {
  /** "webgpu" o "wasm" */
  ep: string;
  /** il modello dà anche la profondità dei punti (RTMW3D); false: è partito quello di riserva */
  depth: boolean;
  /** la persona (riquadro) e i suoi 133 punti; hint: riquadro di MediaPipe, quello di prima, il riquadro scelto a mano */
  read(source: CanvasImageSource, W: number, H: number, hint: { mp: Box | null; prev: Box | null; crop: Box | null }): Promise<{ read: RtmRead; box: Box } | null>;
};

/** una promessa che non arriva entro ms diventa un errore (import dalla rete o scheda grafica bloccati) */
function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((ok, ko) => {
    const id = setTimeout(() => ko(new Error(`${what}: tempo scaduto`)), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        ok(v);
      },
      (e) => {
        clearTimeout(id);
        ko(e);
      },
    );
  });
}

let ortJob: Promise<Ort> | null = null;
export function loadOrt(): Promise<Ort> {
  if (!ortJob) {
    ortJob = (async () => {
      const imp = new Function("url", "return import(url)") as (u: string) => Promise<Record<string, unknown>>;
      let last: unknown = null;
      for (const f of ["ort.webgpu.min.mjs", "ort.all.min.mjs", "ort.min.mjs"]) {
        try {
          const m = await within(imp(ORT_DIST + f), 45_000, "onnxruntime-web");
          const ort = ((m as { InferenceSession?: unknown }).InferenceSession ? m : (m.default as Record<string, unknown>)) as unknown as Ort;
          if (!ort?.InferenceSession) continue;
          ort.env.wasm.wasmPaths = ORT_DIST;
          // più thread solo con la pagina isolata (SharedArrayBuffer), altrimenti uno
          ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
          ort.env.logLevel = "error";
          return ort;
        } catch (e) {
          last = e;
        }
      }
      throw last ?? new Error("onnxruntime-web non disponibile");
    })();
    ortJob.catch(() => {
      ortJob = null;
    });
  }
  return ortJob;
}

/** scarica (o prende dalla cache del telefono) le parti di un modello, con l'avanzamento in byte */
export async function fetchParts(parts: string[], onBytes: (n: number) => void): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try {
    cache = typeof caches !== "undefined" ? await caches.open(CACHE) : null;
  } catch {
    cache = null;
  }
  const bufs: Uint8Array[] = [];
  for (const url of parts) {
    let res = cache ? await cache.match(url).catch(() => undefined) : undefined;
    if (!res) {
      const net = await fetch(url);
      if (!net.ok || !net.body) throw new Error(`modello non trovato: ${url}`);
      const reader = net.body.getReader();
      const chunks: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        onBytes(value.length);
      }
      const all = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) {
        all.set(c, o);
        o += c.length;
      }
      if (cache) await cache.put(url, new Response(all, { headers: { "content-type": "application/octet-stream" } })).catch(() => null);
      bufs.push(all);
      continue;
    }
    const b = new Uint8Array(await res.arrayBuffer());
    onBytes(b.length);
    bufs.push(b);
  }
  const total = bufs.reduce((t, b) => t + b.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const b of bufs) {
    out.set(b, o);
    o += b.length;
  }
  return out;
}

async function inflate(z: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate");
  const stream = new Blob([z.slice()]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const halfTable = (() => {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 0x1f;
    const m = h & 0x3ff;
    t[h] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return t;
})();

/** dal formato compatto (RTMQ) al file ONNX originale, byte per byte salvo l'arrotondamento dei pesi */
export async function unpackRtm(blob: Uint8Array): Promise<Uint8Array> {
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  if (String.fromCharCode(blob[0], blob[1], blob[2], blob[3]) !== "RTMQ") throw new Error("formato del modello sconosciuto");
  const size = dv.getUint32(8, true);
  const blk = dv.getUint32(12, true);
  const nT = dv.getUint32(16, true);
  const zlen = dv.getUint32(20, true);
  let p = 24;
  const skel = await inflate(blob.subarray(p, p + zlen));
  p += zlen;
  const table: [number, number][] = [];
  for (let i = 0; i < nT; i++) {
    table.push([dv.getUint32(p, true), dv.getUint32(p + 4, true)]);
    p += 8;
  }
  const out = new Uint8Array(size);
  let sp = 0;
  let op = 0;
  for (const [off, count] of table) {
    const len = off - op;
    out.set(skel.subarray(sp, sp + len), op);
    sp += len;
    op = off;
    const nb = Math.ceil(count / blk);
    const scales = new Float32Array(nb);
    for (let b = 0; b < nb; b++) scales[b] = halfTable[dv.getUint16(p + b * 2, true)];
    p += nb * 2;
    const q = new Int8Array(blob.buffer, blob.byteOffset + p, count);
    p += count;
    const f = new Float32Array(count);
    for (let i = 0; i < count; i++) f[i] = q[i] * scales[(i / blk) | 0];
    out.set(new Uint8Array(f.buffer), op);
    op += count * 4;
  }
  out.set(skel.subarray(sp), op);
  return out;
}

async function session(ort: Ort, model: Uint8Array, check: (s: Session) => Promise<void>): Promise<{ s: Session; ep: string }> {
  const eps = typeof navigator !== "undefined" && "gpu" in navigator ? ["webgpu", "wasm"] : ["wasm"];
  let last: unknown = null;
  for (const ep of eps) {
    try {
      const s = await within(ort.InferenceSession.create(model, { executionProviders: [ep], graphOptimizationLevel: "all" }), 120_000, ep);
      // una prova vera: con WebGPU qualche telefono apre il modello e poi sbaglia al primo calcolo
      await within(check(s), 60_000, ep);
      return { s, ep };
    } catch (e) {
      last = e;
    }
  }
  throw last ?? new Error("modello non avviabile");
}

let engineJob: Promise<RtmEngine> | null = null;
/** il modello RTMW è già nella memoria del telefono (niente da scaricare) */
export async function rtmCached(): Promise<boolean> {
  if (engineJob) return true;
  try {
    if (typeof caches === "undefined") return false;
    const cache = await caches.open(CACHE);
    for (const url of [...POSE_PARTS, ...DET_PARTS]) if (!(await cache.match(url))) return false;
    return true;
  } catch {
    return false;
  }
}

let prefetchJob: Promise<void> | null = null;
/**
 * Mette le parti del modello nella memoria del telefono senza aprirlo (niente 60 MB in memoria viva): quando poi
 * serve, l'analisi parte senza scaricare. Una volta sola; se il motore è già partito non fa niente.
 */
export function rtmPrefetch(): Promise<void> {
  if (engineJob) return Promise.resolve();
  prefetchJob ??= (async () => {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(CACHE);
    for (const url of [...DET_PARTS, ...POSE_PARTS]) {
      if (await cache.match(url)) continue;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`modello non trovato: ${url}`);
      await cache.put(url, res);
    }
  })().catch(() => {
    prefetchJob = null;
  });
  return prefetchJob;
}

/** via dalla memoria del telefono le parti del modello di prima (60 MB che non servono più) */
async function dropOld() {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(CACHE);
    for (const url of OLD_PARTS) await cache.delete(url);
  } catch {
    /* va bene */
  }
}

let progressFn: ((done: number, total: number) => void) | null = null;

/** il motore RTMW (una volta sola per pagina); onProgress segue il download la prima volta */
export function rtmEngine(onProgress?: (done: number, total: number) => void): Promise<RtmEngine> {
  progressFn = onProgress ?? progressFn;
  if (!engineJob) {
    engineJob = (async () => {
      // se lo scaricamento in sottofondo è a metà lo si lascia finire: ripartire da capo vorrebbe dire scaricare due volte
      if (prefetchJob) await prefetchJob;
      // 59 MB di RTMW3D + 1 MB del rilevatore
      const total = 59_362_970 + 1_112_561;
      let done = 0;
      const tick = (n: number) => {
        done += n;
        progressFn?.(Math.min(done, total), total);
      };
      const [ort, poseBlob, detBlob] = await Promise.all([loadOrt(), fetchParts(POSE_PARTS, tick), fetchParts(DET_PARTS, tick)]);
      const det = await session(ort, await unpackRtm(detBlob), async (s) => {
        await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", new Float32Array(3 * DET_S * DET_S), [1, 3, DET_S, DET_S]) });
      });
      try {
        const pose = await session(ort, await unpackRtm(poseBlob), async (s) => {
          await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", new Float32Array(3 * POSE_W * POSE_H), [1, 3, POSE_H, POSE_W]) });
        });
        void dropOld();
        return makeEngine(ort, det.s, pose.s, pose.ep, POSE_W, POSE_H);
      } catch {
        // il modello con la profondità non parte su questo telefono: quello di prima (punti senza profondità)
        const oldBlob = await fetchParts(OLD_PARTS, () => {});
        const pose = await session(ort, await unpackRtm(oldBlob), async (s) => {
          await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", new Float32Array(3 * OLD_W * OLD_H), [1, 3, OLD_H, OLD_W]) });
        });
        return makeEngine(ort, det.s, pose.s, pose.ep, OLD_W, OLD_H);
      }
    })();
    engineJob.catch(() => {
      engineJob = null;
    });
  }
  return engineJob;
}

function iou(a: Box, b: Box) {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w);
  const y1 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return i / Math.max(1e-9, a.w * a.h + b.w * b.h - i);
}

/** la persona giusta tra quelle trovate: quella di MediaPipe, poi quella seguita, poi la più grande */
export function pickBox(found: (Box & { s: number })[], hint: { mp: Box | null; prev: Box | null; crop: Box | null }): Box | null {
  let c = found;
  if (hint.crop) {
    const r = hint.crop;
    c = c.filter((b) => {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
    });
    if (!c.length) return r;
  }
  if (!c.length) return hint.prev;
  if (hint.mp) {
    const best = [...c].sort((a, b) => iou(b, hint.mp!) - iou(a, hint.mp!))[0];
    if (iou(best, hint.mp) > 0.25) return best;
  }
  if (hint.prev) {
    const p = hint.prev;
    const near = (b: Box) => Math.hypot(b.x + b.w / 2 - (p.x + p.w / 2), b.y + b.h / 2 - (p.y + p.h / 2)) / Math.max(0.05, Math.max(p.w, p.h));
    const best = [...c].sort((a, b) => near(a) - near(b))[0];
    if (near(best) < 0.6) return best;
    return p;
  }
  return [...c].sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

function makeEngine(ort: Ort, det: Session, pose: Session, ep: string, PW: number, PH: number): RtmEngine {
  const dc = document.createElement("canvas");
  dc.width = DET_S;
  dc.height = DET_S;
  const dctx = dc.getContext("2d", { willReadFrequently: true })!;
  const pc = document.createElement("canvas");
  pc.width = PW;
  pc.height = PH;
  const pctx = pc.getContext("2d", { willReadFrequently: true })!;
  const detIn = new Float32Array(3 * DET_S * DET_S);
  const poseIn = new Float32Array(3 * PW * PH);

  async function detect(source: CanvasImageSource, W: number, H: number) {
    const r = detInput(dctx, source, W, H, detIn);
    const res = await det.run({ [det.inputNames[0]]: new ort.Tensor("float32", detIn, [1, 3, DET_S, DET_S]) });
    const d = res[det.outputNames[0]];
    return detBoxes(d.data, d.dims[1] ?? 0, r, W, H);
  }

  async function keypoints(source: CanvasImageSource, W: number, H: number, b: Box): Promise<RtmRead> {
    const f = poseInput(pctx, source, W, H, b, poseIn, PW, PH);
    const res = await pose.run({ [pose.inputNames[0]]: new ort.Tensor("float32", poseIn, [1, 3, PH, PW]) });
    const sx = res[pose.outputNames[0]];
    const sy = res[pose.outputNames[1]];
    const sz = pose.outputNames[2] ? res[pose.outputNames[2]] : null;
    return decodeSimcc(sx.data, sy.data, sx.dims[2] ?? PW * 2, sy.dims[2] ?? PH * 2, f, sz?.data, sz?.dims[2], PW, PH);
  }

  // tempo di una lettura dei punti (media mobile): decide se il dispositivo regge la seconda, sulle mani
  let poseMs = 0;
  return {
    ep,
    depth: PW === POSE_W,
    async read(source, W, H, hint) {
      const found = await detect(source, W, H);
      const box = pickBox(found, hint);
      if (!box || box.w < 0.02 || box.h < 0.02) return null;
      const t0 = performance.now();
      const read = await keypoints(source, W, H, box);
      const ms = performance.now() - t0;
      poseMs = poseMs ? poseMs * 0.7 + ms * 0.3 : ms;
      // Dita: seconda lettura sul solo busto con le braccia, dove le mani sono grandi il doppio. Solo dove una
      // lettura è svelta (scheda grafica): sui telefoni lenti raddoppierebbe l'attesa
      if (poseMs <= FINE_MS) {
        const ub = upperBox(read, box);
        if (ub) mergeHands(read, await keypoints(source, W, H, ub));
      }
      return { read, box };
    },
  };
}

/** sopra questo tempo per lettura (ms) niente seconda lettura sulle mani */
export const FINE_MS = 220;
const HAND_L = 91;
const HAND_R = 112;

/**
 * Riquadro di testa, busto alto, braccia e mani (punti 0-10 e le due mani), per rileggerli più grandi.
 * null se i punti non si vedono o se il riquadro non stringe abbastanza (meno di un quarto in meno di quello
 * della persona: non ci sarebbe guadagno).
 */
export function upperBox(r: RtmRead, person: Box): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let seen = 0;
  for (let k = 0; k < 133; k++) {
    if (k > 10 && k < HAND_L) continue;
    if (r.s[k] < 0.3) continue;
    seen++;
    x0 = Math.min(x0, r.x[k]);
    x1 = Math.max(x1, r.x[k]);
    y0 = Math.min(y0, r.y[k]);
    y1 = Math.max(y1, r.y[k]);
  }
  if (seen < 20) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  if (!(w > 0.01 && h > 0.01)) return null;
  // le mani abbassate lungo i fianchi allungano il riquadro quasi quanto la persona: niente guadagno
  if (h > person.h * 0.75) return null;
  return { x: x0, y: y0, w, h };
}

/** le mani della seconda lettura (più grandi nel ritaglio) al posto di quelle della prima, mano per mano, se viste */
export function mergeHands(into: RtmRead, fine: RtmRead): void {
  for (const base of [HAND_L, HAND_R]) {
    let s = 0;
    for (let k = 0; k < 21; k++) s += fine.s[base + k];
    if (s / 21 < 0.35) continue;
    for (let k = base; k < base + 21; k++) {
      into.x[k] = fine.x[k];
      into.y[k] = fine.y[k];
      into.s[k] = fine.s[k];
    }
  }
}

/** fotogramma ridotto a 320×320 con i bordi grigi (114), canali BGR normalizzati come mmdet; torna la scala */
export function detInput(ctx: CanvasRenderingContext2D, source: CanvasImageSource, W: number, H: number, out: Float32Array): number {
  const r = Math.min(DET_S / H, DET_S / W);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgb(114,114,114)";
  ctx.fillRect(0, 0, DET_S, DET_S);
  ctx.drawImage(source, 0, 0, W, H, 0, 0, Math.round(W * r), Math.round(H * r));
  const px = ctx.getImageData(0, 0, DET_S, DET_S).data;
  const n = DET_S * DET_S;
  for (let i = 0; i < n; i++) {
    out[i] = (px[i * 4 + 2] - 103.53) / 57.375;
    out[n + i] = (px[i * 4 + 1] - 116.28) / 57.12;
    out[2 * n + i] = (px[i * 4] - 123.675) / 58.395;
  }
  return r;
}

/** riquadri delle persone (in frazioni del fotogramma) dall'uscita del rilevatore [N, 5] */
export function detBoxes(d: Float32Array, m: number, r: number, W: number, H: number): (Box & { s: number })[] {
  const out: (Box & { s: number })[] = [];
  for (let i = 0; i < m; i++) {
    const s = d[i * 5 + 4];
    if (s < 0.3) continue;
    const x0 = d[i * 5] / r / W;
    const y0 = d[i * 5 + 1] / r / H;
    const x1 = d[i * 5 + 2] / r / W;
    const y1 = d[i * 5 + 3] / r / H;
    out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, s });
  }
  return out;
}

export type PoseFrame = { cx: number; cy: number; bw: number; bh: number; W: number; H: number };

/** riquadro allargato di 1,25 e portato alla forma del modello (come rtmlib), RGB normalizzato */
export function poseInput(ctx: CanvasRenderingContext2D, source: CanvasImageSource, W: number, H: number, b: Box, out: Float32Array, PW = POSE_W, PH = POSE_H): PoseFrame {
  const cx = (b.x + b.w / 2) * W;
  const cy = (b.y + b.h / 2) * H;
  let bw = b.w * W * 1.25;
  let bh = b.h * H * 1.25;
  const asp = PW / PH;
  if (bw > bh * asp) bh = bw / asp;
  else bw = bh * asp;
  const s = PW / bw;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, PW, PH);
  // stessa convenzione dei pixel di OpenCV (centro del pixel): mezzo pixel di differenza col canvas
  ctx.setTransform(s, 0, 0, s, -(cx - bw / 2) * s + 0.5 - 0.5 * s, -(cy - bh / 2) * s + 0.5 - 0.5 * s);
  ctx.drawImage(source, 0, 0, W, H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const px = ctx.getImageData(0, 0, PW, PH).data;
  const n = PW * PH;
  for (let i = 0; i < n; i++) {
    out[i] = (px[i * 4] - 123.675) / 58.395;
    out[n + i] = (px[i * 4 + 1] - 116.28) / 57.12;
    out[2 * n + i] = (px[i * 4 + 2] - 103.53) / 57.375;
  }
  return { cx, cy, bw, bh, W, H };
}

/**
 * SimCC: il massimo di ogni riga dà la coordinata (mezzo pixel del riquadro), il punteggio è il minore dei due.
 * Con la terza uscita (RTMW3D) anche la profondità: metri rispetto al centro del bacino, positiva verso la camera
 * (il modello la dà crescente allontanandosi).
 */
export function decodeSimcc(sx: Float32Array, sy: Float32Array, nx: number, ny: number, f: PoseFrame, sz?: Float32Array | null, nz?: number, PW = POSE_W, PH = POSE_H): RtmRead {
  const K = Math.round(sx.length / nx);
  const x = new Float32Array(K);
  const y = new Float32Array(K);
  const s = new Float32Array(K);
  const kx = nx / PW;
  const ky = ny / PH;
  for (let k = 0; k < K; k++) {
    let bx = 0;
    let vx = -Infinity;
    for (let i = 0; i < nx; i++) {
      const v = sx[k * nx + i];
      if (v > vx) {
        vx = v;
        bx = i;
      }
    }
    let by = 0;
    let vy = -Infinity;
    for (let i = 0; i < ny; i++) {
      const v = sy[k * ny + i];
      if (v > vy) {
        vy = v;
        by = i;
      }
    }
    const lx = bx / kx;
    const ly = by / ky;
    x[k] = ((lx / PW) * f.bw + f.cx - f.bw / 2) / f.W;
    y[k] = ((ly / PH) * f.bh + f.cy - f.bh / 2) / f.H;
    s[k] = Math.min(vx, vy);
  }
  if (sz && nz && sz.length >= K * nz) {
    const z = new Float32Array(K);
    for (let k = 0; k < K; k++) {
      let bz = 0;
      let vz = -Infinity;
      for (let i = 0; i < nz; i++) {
        const v = sz[k * nz + i];
        if (v > vz) {
          vz = v;
          bz = i;
        }
      }
      z[k] = -((bz / (nz / 2)) - 1) * Z_RANGE;
    }
    return { x, y, s, z };
  }
  return { x, y, s };
}
