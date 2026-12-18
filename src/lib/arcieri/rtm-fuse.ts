/**
 * Lettura doppia del corpo: MediaPipe (profondità e punti in metri) + RTMW (OpenMMLab, 133 punti COCO-WholeBody,
 * più affidabile sul piano dell'immagine: braccio della corda al viso, arciere di schiena, mani).
 * RTMW sposta i punti dove MediaPipe sbaglia e dà sempre le 21 + 21 dita; MediaPipe tiene la profondità.
 * Provato sui video veri (scripts/rtm/fuse.py fa lo stesso): con MediaPipe da solo la sagoma spariva proprio in
 * ancoraggio in 2 video su 6, con la lettura doppia l'arciere c'è in tutti i fotogrammi.
 */
import type { Landmark } from "./pose-analysis";

/** 133 punti COCO-WholeBody in frazioni del fotogramma, con il punteggio del modello (0–1 circa) */
export type RtmRead = {
  x: Float32Array;
  y: Float32Array;
  s: Float32Array;
  /** profondità del modello 3D (RTMW3D): metri rispetto al centro del bacino, positiva verso la camera */
  z?: Float32Array;
};

/** punto MediaPipe ← punto COCO-WholeBody (corpo, piedi) */
const MP2C: [number, number][] = [
  [0, 0], [2, 1], [5, 2], [7, 3], [8, 4], [11, 5], [12, 6], [13, 7], [14, 8], [15, 9], [16, 10],
  [23, 11], [24, 12], [25, 13], [26, 14], [27, 15], [28, 16], [29, 19], [30, 22], [31, 17], [32, 20],
];
/** occhi e bocca di MediaPipe dai 68 punti del viso (23 + indice iBUG) */
const MPFACE: [number, number][] = [[1, 42], [3, 45], [4, 39], [6, 36], [9, 48], [10, 54]];
/** nocche di MediaPipe (mignolo, indice, pollice) dai 21 punti della mano */
const MPHAND: [number, number, number][] = [[17, 91, 17], [19, 91, 5], [21, 91, 2], [18, 112, 17], [20, 112, 5], [22, 112, 2]];
/** dove MediaPipe aveva sbagliato il punto, la profondità si prende dal punto padre */
const PARENT: Record<number, number> = { 13: 11, 14: 12, 15: 13, 16: 14, 25: 23, 26: 24, 27: 25, 28: 26 };
const MIN_SCORE = 0.3;
const HAND_SCORE = 0.35;

const visOf = (s: number) => Math.max(0, Math.min(1, s / 0.8));
const mean = (a: Float32Array, from: number, to: number) => {
  let t = 0;
  for (let i = from; i < to; i++) t += a[i];
  return t / Math.max(1, to - from);
};

/** i 133 punti dell'app (33 corpo + 21 + 21 mani + 58 viso) con la lettura RTMW sopra quella di MediaPipe */
export function fuseRtm(mp: Landmark[] | null, r: RtmRead | null, aspect: number): Landmark[] | null {
  if (!r) return mp;
  const S = r.s;
  // niente persona nella lettura RTMW (corpo coperto, fotogramma mosso): resta MediaPipe
  if (mean(S, 5, 13) < MIN_SCORE) return mp;
  const P = (c: number) => ({ x: r.x[c], y: r.y[c] });
  let out: Landmark[];
  if (mp) out = mp.map((p) => ({ ...p }));
  else {
    // MediaPipe non ha trovato nessuno: la posa è tutta di RTMW, senza profondità
    out = Array.from({ length: 133 }, () => ({ x: r.x[0], y: r.y[0], z: 0, visibility: 0 }));
    for (let k = 0; k < 21; k++) {
      out[33 + k] = { x: r.x[9], y: r.y[9], z: 0, visibility: 0 };
      out[54 + k] = { x: r.x[10], y: r.y[10], z: 0, visibility: 0 };
    }
  }
  while (out.length < 133) out.push({ x: out[0]?.x ?? r.x[0], y: out[0]?.y ?? r.y[0], z: 0, visibility: 0 });
  const shx = (r.x[5] + r.x[6]) / 2;
  const shy = (r.y[5] + r.y[6]) / 2;
  const hpx = (r.x[11] + r.x[12]) / 2;
  const hpy = (r.y[11] + r.y[12]) / 2;
  const torso = Math.max(0.02, Math.hypot((shx - hpx) * aspect, shy - hpy));
  const moved: number[] = [];
  // Punti sul bordo del fotogramma: il modello li mette lì quando la parte è fuori inquadratura (gambe tagliate),
  // con un punteggio alto. Non sono visti: restano quelli di MediaPipe, segnati come non visibili, e con loro i
  // punti più in basso della stessa gamba. Prese per buone, ginocchia e caviglie sul bordo davano gambe corte e
  // lo scheletro accucciato
  const off = edgePoints(r);
  for (const i of off) out[i] = { ...out[i], visibility: Math.min(out[i].visibility ?? 0, 0.1) };
  for (const [i, c] of MP2C) {
    if (S[c] < MIN_SCORE || off.has(i)) continue;
    const q = out[i];
    if (mp && Math.hypot((q.x - r.x[c]) * aspect, q.y - r.y[c]) > 0.2 * torso) moved.push(i);
    out[i] = { ...q, ...P(c), visibility: visOf(S[c]) };
  }
  // profondità del modello 3D sui punti del corpo (spalle, braccia, bacino, gambe, naso e orecchie)
  for (const [i, c] of MP2C) {
    delete out[i].zd;
    if (r.z && S[c] >= MIN_SCORE && !off.has(i) && Number.isFinite(r.z[c])) out[i].zd = r.z[c];
  }
  for (const [i, f] of MPFACE) {
    const c = 23 + f;
    if (S[c] >= MIN_SCORE) out[i] = { ...out[i], ...P(c), visibility: visOf(S[c]) };
  }
  for (const [i, base, k] of MPHAND) {
    if (mean(S, base, base + 21) >= HAND_SCORE) out[i] = { ...out[i], ...P(base + k), visibility: visOf(S[base + k]) };
  }
  for (const i of moved.sort((a, b) => a - b)) {
    const p = PARENT[i];
    const q = { ...out[i] };
    delete q.xw;
    delete q.yw;
    delete q.zw;
    if (p != null) q.z = out[p].z ?? 0;
    out[i] = q;
  }
  if (!mp) for (let i = 0; i < 33; i++) out[i] = { ...out[i], z: 0 };
  // mani: 21 + 21 punti RTMW; la profondità delle dita da MediaPipe se la sua mano era nello stesso posto
  for (const [slot, base] of [[33, 91], [54, 112]] as const) {
    if (mean(S, base, base + 21) < HAND_SCORE) continue;
    const m0 = mp?.[slot];
    const had = Boolean(m0 && (m0.visibility ?? 0) > 0 && Math.hypot((m0.x - r.x[base]) * aspect, m0.y - r.y[base]) < 0.15 * torso);
    for (let k = 0; k < 21; k++) {
      out[slot + k] = { x: r.x[base + k], y: r.y[base + k], z: had ? (mp?.[slot + k]?.z ?? 0) : 0, visibility: Math.max(0.55, visOf(S[base + k])) };
    }
  }
  return out;
}

/** margine dal bordo del fotogramma (frazione) entro cui un punto letto vale come «fuori inquadratura» */
const EDGE = 0.012;
const LEG_BELOW: [number, number[]][] = [[25, [27, 29, 31]], [26, [28, 30, 32]], [27, [29, 31]], [28, [30, 32]]];
/** punti del corpo (indici MediaPipe) che la lettura mette sul bordo del fotogramma, più quelli sotto di loro nella gamba */
export function edgePoints(r: RtmRead): Set<number> {
  const off = new Set<number>();
  for (const [i, c] of MP2C) {
    // solo le gambe (ginocchia, caviglie, piedi): un gomito sul bordo è quasi sempre un gomito vero che lo sfiora
    if (i < 25 || r.s[c] < MIN_SCORE) continue;
    if (r.x[c] < EDGE || r.x[c] > 1 - EDGE || r.y[c] < EDGE || r.y[c] > 1 - EDGE) off.add(i);
  }
  for (const [a, kids] of LEG_BELOW) if (off.has(a)) for (const k of kids) off.add(k);
  return off;
}

/** dove si trova nei punti di MediaPipe il punto COCO-WholeBody c (per le correzioni tra un fotogramma e l'altro) */
function mpEquivalent(mp: Landmark[], c: number): { x: number; y: number } | null {
  for (const [i, cc] of MP2C) if (cc === c) return mp[i] ?? null;
  if (c >= 91 && c < 133) {
    const slot = c < 112 ? 33 + (c - 91) : 54 + (c - 112);
    const base = c < 112 ? 33 : 54;
    return mp.length > slot && (mp[base]?.visibility ?? 0) > 0 ? mp[slot] : null;
  }
  return null;
}

/**
 * Letture RTMW per tutti i fotogrammi quando il telefono ne fa una ogni tanto: nei fotogrammi in mezzo si tiene
 * MediaPipe con la correzione (RTMW − MediaPipe) dei fotogrammi letti vicini, così i movimenti veloci (rilascio)
 * restano quelli di MediaPipe e gli errori lunghi (arciere di schiena) restano corretti.
 */
export function fillRtm(mp: (Landmark[] | null)[], reads: (RtmRead | null)[], maxGap = 6): (RtmRead | null)[] {
  const n = reads.length;
  const out = reads.slice();
  for (let i = 0; i < n; i++) {
    if (reads[i]) continue;
    let j = i - 1;
    while (j >= 0 && !reads[j] && i - j <= maxGap) j--;
    let k = i + 1;
    while (k < n && !reads[k] && k - i <= maxGap) k++;
    const a = j >= 0 && i - j <= maxGap ? reads[j] : null;
    const b = k < n && k - i <= maxGap ? reads[k] : null;
    if (!a && !b) continue;
    const t = a && b ? (i - j) / (k - j) : a ? 0 : 1;
    const x = new Float32Array(133);
    const y = new Float32Array(133);
    const s = new Float32Array(133);
    const cur = mp[i];
    for (let c = 0; c < 133; c++) {
      const sa = a ? a.s[c] : b!.s[c];
      const sb = b ? b.s[c] : a!.s[c];
      s[c] = sa + (sb - sa) * t;
      const here = cur ? mpEquivalent(cur, c) : null;
      const offA = a && mp[j] ? mpEquivalent(mp[j]!, c) : null;
      const offB = b && mp[k] ? mpEquivalent(mp[k]!, c) : null;
      if (here && (a ? offA : true) && (b ? offB : true)) {
        // correzione dei vicini applicata a MediaPipe di questo fotogramma
        const dxa = a && offA ? a.x[c] - offA.x : null;
        const dya = a && offA ? a.y[c] - offA.y : null;
        const dxb = b && offB ? b.x[c] - offB.x : null;
        const dyb = b && offB ? b.y[c] - offB.y : null;
        const dx = dxa != null && dxb != null ? dxa + (dxb - dxa) * t : (dxa ?? dxb ?? 0);
        const dy = dya != null && dyb != null ? dya + (dyb - dya) * t : (dya ?? dyb ?? 0);
        x[c] = here.x + dx;
        y[c] = here.y + dy;
      } else {
        const xa = a ? a.x[c] : b!.x[c];
        const xb = b ? b.x[c] : a!.x[c];
        const ya = a ? a.y[c] : b!.y[c];
        const yb = b ? b.y[c] : a!.y[c];
        x[c] = xa + (xb - xa) * t;
        y[c] = ya + (yb - ya) * t;
      }
    }
    out[i] = { x, y, s };
    // la profondità del modello 3D tra una lettura e l'altra: in linea retta (cambia piano, e chi la usa la filtra)
    const za = a?.z;
    const zb = b?.z;
    if (za || zb) {
      const z = new Float32Array(133);
      for (let c = 0; c < 133; c++) z[c] = za && zb ? za[c] + (zb[c] - za[c]) * t : (za ?? zb)![c];
      out[i]!.z = z;
    }
  }
  return out;
}
