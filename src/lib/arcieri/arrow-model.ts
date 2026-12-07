/**
 * Riconoscitore dei punti d'ingresso delle frecce (rete piccola addestrata da noi su foto sintetiche, vedi
 * tools/frecce): un ritaglio 320x320 attorno alla faccia, come in addestramento, e una mappa di calore a
 * 1/4 con lo scarto sub-pixel. Gira nel telefono con onnxruntime-web; se non si scarica, la lettura classica
 * resta com'è.
 */
import { fetchParts, loadOrt, type Session } from "./rtm-pose";
import { toFace, toImage, type Calib } from "./target-vision";
import type { Peak } from "./arrow-combine";

const PARTS = ["/modelli/frecce-v1.onnx"];
const SIZE = 320;
const OUT = SIZE / 4;

let job: Promise<{ s: Session; ort: Awaited<ReturnType<typeof loadOrt>> }> | null = null;
function session() {
  if (!job) {
    job = (async () => {
      const [ort, bytes] = await Promise.all([loadOrt(), fetchParts(PARTS, () => {})]);
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      return { s, ort };
    })();
    job.catch(() => {
      job = null;
    });
  }
  return job;
}

export type ArrowHeat = {
  /** calore massimo vicino a un punto della faccia (0-1) */
  at(nx: number, ny: number): number;
  /** massimi locali sopra la soglia, in coordinate faccia */
  peaks(thr: number): Peak[];
};

/**
 * source: la foto; pixW/pixH: la misura dei pixel su cui è stata fatta la calibrazione (Pix di readPhoto).
 */
export async function arrowHeat(source: CanvasImageSource, srcW: number, srcH: number, calib: Calib, pixW: number, pixH: number): Promise<ArrowHeat | null> {
  const { s, ort } = await session();
  const o = toImage(calib, 0, 0);
  let rad = 0;
  for (let k = 0; k < 16; k += 1) {
    const p = toImage(calib, Math.cos((k / 16) * Math.PI * 2), Math.sin((k / 16) * Math.PI * 2));
    rad += Math.hypot(p.x - o.x, p.y - o.y) / 16;
  }
  const sx = srcW / pixW;
  const sy = srcH / pixH;
  const cx = o.x * sx;
  const cy = o.y * sy;
  const half = 1.3 * rad * sx;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // la parte del ritaglio fuori dalla foto resta nera, come in addestramento
  const x0 = Math.max(0, cx - half);
  const y0 = Math.max(0, cy - half);
  const x1 = Math.min(srcW, cx + half);
  const y1 = Math.min(srcH, cy + half);
  if (x1 <= x0 || y1 <= y0) return null;
  const k = SIZE / (2 * half);
  ctx.drawImage(source, x0, y0, x1 - x0, y1 - y0, (x0 - (cx - half)) * k, (y0 - (cy - half)) * k, (x1 - x0) * k, (y1 - y0) * k);
  const rgba = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const input = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    input[i] = rgba[i * 4];
    input[SIZE * SIZE + i] = rgba[i * 4 + 1];
    input[2 * SIZE * SIZE + i] = rgba[i * 4 + 2];
  }
  const res = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
  const out = res[s.outputNames[0]].data;
  const heat = out.subarray(0, OUT * OUT);
  const offX = out.subarray(OUT * OUT, 2 * OUT * OUT);
  const offY = out.subarray(2 * OUT * OUT, 3 * OUT * OUT);
  // ritaglio (pixel) -> foto -> pixel della calibrazione -> faccia, e viceversa
  const toFacePt = (px: number, py: number) => toFace(calib, (cx - half + px / k) / sx, (cy - half + py / k) / sy);
  const toCell = (nx: number, ny: number) => {
    const p = toImage(calib, nx, ny);
    return { x: ((p.x * sx - (cx - half)) * k) / 4, y: ((p.y * sy - (cy - half)) * k) / 4 };
  };
  return {
    at(nx, ny) {
      const c = toCell(nx, ny);
      let best = 0;
      for (let y = Math.round(c.y) - 2; y <= Math.round(c.y) + 2; y += 1) {
        for (let x = Math.round(c.x) - 2; x <= Math.round(c.x) + 2; x += 1) {
          if (x < 0 || y < 0 || x >= OUT || y >= OUT) continue;
          best = Math.max(best, heat[y * OUT + x]);
        }
      }
      return best;
    },
    peaks(thr) {
      const list: Peak[] = [];
      for (let y = 0; y < OUT; y += 1) {
        for (let x = 0; x < OUT; x += 1) {
          const v = heat[y * OUT + x];
          if (v < thr) continue;
          let top = true;
          for (let dy = -1; dy <= 1 && top; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
              const xx = x + dx;
              const yy = y + dy;
              if ((dx || dy) && xx >= 0 && yy >= 0 && xx < OUT && yy < OUT && heat[yy * OUT + xx] > v) {
                top = false;
                break;
              }
            }
          }
          if (!top) continue;
          const f = toFacePt((x + offX[y * OUT + x]) * 4, (y + offY[y * OUT + x]) * 4);
          list.push({ nx: f.x, ny: f.y, conf: v });
        }
      }
      return list.sort((a, b) => b.conf - a.conf);
    },
  };
}
