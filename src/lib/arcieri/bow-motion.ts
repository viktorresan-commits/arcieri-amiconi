/**
 * Il rilascio visto nei pixel. Quando la corda parte, freccia, corda e flettenti si muovono di colpo mentre
 * l'arciere è fermo in mira: nella zona tra la mano della corda e l'arco, da un fotogramma all'altro, cambia
 * all'improvviso una parte dei pixel. Il movimento della mano non basta: c'è chi dopo il rilascio la tiene al viso
 * (rilascio «morto») e allora il tiro veniva segnato quando abbassava l'arco, anche un secondo dopo.
 * Provato su 5 video: lo scatto cade entro un fotogramma dal rilascio vero (prima: da 2 a 30 fotogrammi dopo).
 */
import type { Landmark } from "./pose-analysis.ts";

/** larghezza del fotogramma ridotto su cui si misura (pixel) */
export const MOTION_W = 270;
/** differenza di luminosità (su 255) oltre la quale un pixel è «cambiato» */
const CHANGED = 14;

/** luminosità (0-255) dai pixel RGBA di un canvas */
export function lumaOf(rgba: Uint8ClampedArray | Uint8Array, out: Uint8Array): Uint8Array {
  for (let i = 0, k = 0; k < out.length; i += 4, k++) out[k] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

/**
 * Quota di pixel cambiati nella zona dell'arco (dalla mano della corda fino a poco oltre l'arco, per tutta la sua
 * altezza), tolta la quota cambiata nell'intero fotogramma (camera che trema, luce). null se la zona non c'è.
 */
export function bowMotion(prev: Uint8Array, cur: Uint8Array, w: number, h: number, lm: Landmark[] | null): number | null {
  if (!lm || prev.length !== w * h || cur.length !== w * h) return null;
  const a = lm[11];
  const b = lm[12];
  const nose = lm[0];
  if (!lm[15] || !lm[16] || !a || !b || !nose) return null;
  // la mano dell'arco è quella più lontana dal viso (vale anche prima di sapere se l'arciere è destro o mancino)
  const far = Math.abs(lm[15].x - nose.x) >= Math.abs(lm[16].x - nose.x);
  const bow = far ? lm[15] : lm[16];
  const drw = far ? lm[16] : lm[15];
  const asp = w / h;
  // larghezza delle spalle in unità di altezza del fotogramma
  const sw = Math.hypot((a.x - b.x) * asp, a.y - b.y);
  if (!(sw > 0.01)) return null;
  const sx = bow.x >= drw.x ? 1 : -1;
  const xe = bow.x + (sx * 0.6 * sw) / asp;
  const x0 = Math.max(0, Math.floor(Math.min(drw.x, xe) * w));
  const x1 = Math.min(w, Math.ceil(Math.max(drw.x, xe) * w));
  const y0 = Math.max(0, Math.floor((bow.y - 2.4 * sw) * h));
  const y1 = Math.min(h, Math.ceil((bow.y + 2.4 * sw) * h));
  if (x1 - x0 < 5 || y1 - y0 < 5) return null;
  let all = 0;
  let zone = 0;
  for (let y = 0; y < h; y++) {
    const inY = y >= y0 && y < y1;
    for (let x = 0, i = y * w; x < w; x++, i++) {
      if (Math.abs(cur[i] - prev[i]) <= CHANGED) continue;
      all++;
      if (inY && x >= x0 && x < x1) zone++;
    }
  }
  return Math.max(0, zone / ((x1 - x0) * (y1 - y0)) - all / (w * h));
}

/**
 * Gli scatti: fotogrammi in cui la zona dell'arco, ferma da mezzo secondo, cambia di colpo e resta mossa.
 * Tornano come i colpi sentiti nel suono (t in secondi, z = forza da 6 a 20): l'analisi dei tiri li usa allo
 * stesso modo dello schiocco della corda.
 */
export function motionSnaps(samples: { t: number; mv?: number | null }[]): { t: number; z: number }[] {
  const n = samples.length;
  const v = samples.map((s) => (s.mv != null && Number.isFinite(s.mv) ? s.mv : 0));
  const out: { t: number; z: number }[] = [];
  for (let k = 8; k < n - 2; k++) {
    if (samples[k].mv == null) continue;
    const before = v.slice(Math.max(0, k - 15), k - 1).sort((p, q) => p - q);
    const pre = before[before.length >> 1];
    const post = (v[k] + v[k + 1] + v[k + 2]) / 3;
    // il fotogramma stesso è già mosso (non quello prima), e resta mosso dopo
    if (pre >= 0.008 || post - pre <= 0.01 || v[k] - pre < 0.004 || v[k - 1] - pre >= 0.004 || v[k + 1] - pre <= 0.008) continue;
    // due fotogrammi di fila sopra soglia sono lo stesso scatto: vale il primo
    if (out.length && samples[k].t - out[out.length - 1].t < 0.12) continue;
    out.push({ t: samples[k].t, z: 6 + 14 * Math.min(1, Math.max(0, (post - pre - 0.01) / 0.02)) });
  }
  return out;
}
