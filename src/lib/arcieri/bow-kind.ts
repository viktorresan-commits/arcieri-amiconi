/**
 * Che arco è, visto nel video. Gli archi «a bastone» (longbow, storico, flatbow) sono un legno solo: appena
 * sopra e sotto la mano sono spessi 2-3,5 cm. Un ricurvo o un olimpico lì hanno il riser, profondo 5-8 cm.
 * Si misura lo spessore dell'arco a 10-16 cm dall'impugnatura, di traverso (lungo il braccio dell'arco), nei
 * fotogrammi della mira. Su 13 video di archi a bastone: mediana da 1,5 a 3,5 cm. Nessun video di ricurvo per
 * provare l'altra soglia: per questo sotto 3,8 cm si dice «bastone», sopra 4,8 «ricurvo» e in mezzo non si decide.
 */
import type { Landmark } from "./pose-analysis.ts";

/** pixel per metro del ritaglio su cui si misura (4 px per centimetro, se il video li ha) */
export const KIND_PPM = 400;
/** lato del ritaglio attorno alla mano dell'arco (m) */
export const KIND_SIDE = 0.46;

export type GripView = {
  /** centro del ritaglio nel fotogramma (frazioni) e suo lato in pixel del fotogramma */
  cx: number;
  cy: number;
  side: number;
  /** verso del braccio dell'arco nel fotogramma (dal gomito al polso), in pixel: l'arco gli sta di traverso */
  ax: number;
  ay: number;
};

/** dove guardare: attorno alle nocche della mano dell'arco, col braccio teso verso il bersaglio. null se non si può */
export function gripView(lm: Landmark[] | null, W: number, H: number): GripView | null {
  if (!lm || !lm[0] || !lm[11] || !lm[12] || !lm[23] || !lm[24] || !lm[13] || !lm[14] || !lm[15] || !lm[16]) return null;
  const P = (k: number) => ({ x: lm[k].x * W, y: lm[k].y * H });
  const far = Math.abs(lm[15].x - lm[0].x) >= Math.abs(lm[16].x - lm[0].x);
  const wr = P(far ? 15 : 16);
  const el = P(far ? 13 : 14);
  const torso = Math.hypot((P(11).x + P(12).x) / 2 - (P(23).x + P(24).x) / 2, (P(11).y + P(12).y) / 2 - (P(23).y + P(24).y) / 2);
  const arm = Math.hypot(wr.x - el.x, wr.y - el.y);
  if (!(torso > 20) || !(arm > 8)) return null;
  const ppm = torso / 0.5;
  const ax = (wr.x - el.x) / arm;
  const ay = (wr.y - el.y) / arm;
  return { cx: (wr.x + ax * 0.075 * ppm) / W, cy: (wr.y + ay * 0.075 * ppm) / H, side: KIND_SIDE * ppm, ax, ay };
}

/**
 * Spessori dell'arco (cm) letti nel ritaglio quadrato `luma` (lato n pixel = KIND_SIDE metri, centrato sulle
 * nocche): sei tagli di traverso a 10, 13 e 16 cm sopra e sotto la mano. Vuoto se l'arco non si stacca dal fondo.
 */
export function gripThickness(luma: Uint8Array, n: number, ax: number, ay: number): number[] {
  const ppm = n / KIND_SIDE;
  const c = (n - 1) / 2;
  const L = Math.round(0.1 * ppm);
  const out: number[] = [];
  const at = (x: number, y: number) => {
    const xi = Math.max(0, Math.min(n - 2, Math.floor(x)));
    const yi = Math.max(0, Math.min(n - 2, Math.floor(y)));
    const fx = Math.max(0, Math.min(1, x - xi));
    const fy = Math.max(0, Math.min(1, y - yi));
    const i = yi * n + xi;
    return (luma[i] * (1 - fx) + luma[i + 1] * fx) * (1 - fy) + (luma[i + n] * (1 - fx) + luma[i + n + 1] * fx) * fy;
  };
  const pr = new Float32Array(2 * L + 1);
  const sm = new Float32Array(2 * L + 1);
  for (const off of [-0.16, -0.13, -0.1, 0.1, 0.13, 0.16]) {
    // lungo l'arco (di traverso al braccio) di `off`, poi il taglio lungo il braccio
    const px = c - ay * off * ppm;
    const py = c + ax * off * ppm;
    let inside = true;
    for (let t = -L; t <= L; t++) {
      const x = px + ax * t;
      const y = py + ay * t;
      if (x < 1 || y < 1 || x > n - 2 || y > n - 2) {
        inside = false;
        break;
      }
      pr[t + L] = at(x, y);
    }
    if (!inside) continue;
    for (let i = 0; i < pr.length; i++) {
      const a = pr[Math.max(0, i - 1)];
      const b = pr[Math.min(pr.length - 1, i + 1)];
      sm[i] = (a + 2 * pr[i] + b) / 4;
    }
    // fondo: la mediana delle due estremità del taglio
    const ends: number[] = [];
    const e = Math.max(2, Math.floor(L / 3));
    for (let i = 0; i < e; i++) ends.push(sm[i], sm[sm.length - 1 - i]);
    ends.sort((p, q) => p - q);
    const bg = ends[ends.length >> 1];
    let k = 0;
    let m = 0;
    for (let i = 0; i < sm.length; i++) {
      const d = Math.abs(sm[i] - bg);
      if (d > m) {
        m = d;
        k = i;
      }
    }
    // l'arco deve staccarsi dal fondo e stare sulla linea attesa
    if (m < 18 || Math.abs(k - L) > 0.06 * ppm) continue;
    const thr = 0.4 * m;
    let lo = k;
    while (lo > 0 && Math.abs(sm[lo - 1] - bg) > thr) lo--;
    let hi = k;
    while (hi < sm.length - 1 && Math.abs(sm[hi + 1] - bg) > thr) hi++;
    out.push(((hi - lo + 1) / ppm) * 100);
  }
  return out;
}

/** «bastone» (longbow, storico, flatbow), «ricurvo» (con riser) o null se le misure sono poche o in mezzo */
export function bowKindFrom(thick: number[]): "bastone" | "ricurvo" | null {
  if (thick.length < 20) return null;
  const s = thick.slice().sort((p, q) => p - q);
  const med = s[s.length >> 1];
  if (med <= 3.8) return "bastone";
  if (med >= 4.8) return "ricurvo";
  return null;
}
