// Ricostruzione del movimento sull'intero video, una volta sola quando il video è caricato.
//
// Fotogramma per fotogramma la posa letta dal video è rumorosa: un punto incerto salta, la profondità
// (la parte più difficile da stimare) va avanti e indietro, un osso sembra più corto e il braccio si
// schiaccia, i lati a volte si scambiano. Qui la sequenza intera viene trattata come un corpo che si
// muove davvero:
//  - lati scambiati dal rilevatore (braccio sinistro letto come destro) rimessi a posto per continuità;
//  - punti fuori posto scartati (filtro robusto) e ricuciti dai vicini, non riscritti di colpo;
//  - traiettorie lisce in avanti e indietro nel tempo (nessun ritardo), più lisce in profondità;
//  - omero e avambraccio con la loro lunghezza vera in ogni fotogramma (mai schiacciati), con il verso
//    (verso la camera o via) scelto sull'intera sequenza, senza salti;
//  - braccio dell'arco alzato disteso verso il bersaglio e mano della corda sulla linea della freccia (la profondità
//    che il video non mostra si decide con le regole del tiro; quello che il video mostra resta com'è);
//  - braccia e mani fuori da busto e testa;
//  - arco come corpo rigido: asse, direzione e lunghezza filtrati, freccia incoccata senza sfarfallio.
import { armBonesSeen } from "./arm-bones";
import { minReach, reachPushes, spreadPush } from "./elbow-reach";
import { elasticElbow, trackElbow } from "./elbow-track";
import { torsoLengthOf, torsoShift } from "./torso-rigid";
import { elbowStrain, torsoOf } from "./anatomy-body";
import { rigidShoulders, shoulderWidthOf } from "./shoulder-rigid";
import { shotGate } from "./shot-gate";
import { smoothDepth } from "./depth-smooth";
import { HOOK_REACH, MOUTH_BACK, boneLen, bodyPoints, buildModel, imageFrame, keepArmsOut, planarScale, torsoSpan, v3, type BoneCal, type BowPose, type PlanarFix, type PrePose, type V3 } from "./anatomy-model";
import type { Gear, Hand, Landmark } from "./pose-analysis";

/**
 * Il viso è coperto da un avambraccio: il centro della testa (tra le orecchie) cade lungo l'avambraccio visto
 * nel fotogramma, non oltre il polso. All'ancoraggio la mano tocca il viso ma non lo copre (il viso sta oltre il
 * polso): lì non vale.
 */
export function faceBehindArm(lm: Landmark[], aspect: number): boolean {
  const P = (i: number) => (lm[i] ? ([lm[i].x * aspect, lm[i].y] as [number, number]) : null);
  const a = P(7), b = P(8), s1 = P(11), s2 = P(12);
  if (!a || !b || !s1 || !s2) return false;
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sw = Math.hypot(s1[0] - s2[0], s1[1] - s2[1]);
  if (sw < 1e-4) return false;
  for (const [e, w] of [[13, 15], [14, 16]] as const) {
    const E = P(e), W = P(w);
    if (!E || !W) continue;
    const d = [W[0] - E[0], W[1] - E[1]];
    const L2 = d[0] * d[0] + d[1] * d[1];
    if (L2 < 1e-8) continue;
    const t = ((c[0] - E[0]) * d[0] + (c[1] - E[1]) * d[1]) / L2;
    if (t < 0.05 || t > 0.85) continue;
    const off = Math.hypot(c[0] - E[0] - d[0] * t, c[1] - E[1] - d[1] * t);
    if (off < 0.35 * sw) return true;
  }
  return false;
}

/** all'ancoraggio, quanto il gomito va sul prolungamento della freccia invece di restare dove lo legge il video */
const ANCHOR_ELBOW = (globalThis as { __anchEl?: number }).__anchEl ?? 1;

export type SolveFrame = { t: number; lm: Landmark[] | null; gear: Gear | null; /** dentro un tiro (dall'alzata al rilascio): la freccia è sulla corda */ armed?: boolean };


/** λ del filtro di Whittaker (differenze seconde) per una frequenza di taglio fc a fs fotogrammi al secondo */
const lamFor = (fc: number, fs: number) => {
  const s = Math.sin(Math.PI * Math.min(0.45, fc / fs));
  return 1 / (16 * s ** 4);
};

/** filtro di Whittaker pesato: liscio, a fase zero, e i pesi nulli si riempiono dai vicini */
function whittaker(y: Float64Array, w: Float64Array, lam: number): Float64Array {
  const n = y.length;
  if (n < 4) return y.slice();
  const a0 = new Float64Array(n);
  const a1 = new Float64Array(n);
  const a2 = new Float64Array(n);
  for (let i = 0; i < n; i++) a0[i] = Math.max(1e-6, w[i]);
  for (let k = 0; k + 2 < n; k++) {
    a0[k] += lam;
    a0[k + 1] += 4 * lam;
    a0[k + 2] += lam;
    a1[k] -= 2 * lam;
    a1[k + 1] -= 2 * lam;
    a2[k] += lam;
  }
  const d = new Float64Array(n);
  const l1 = new Float64Array(n);
  const l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let di = a0[i];
    if (i >= 1) di -= l1[i - 1] * l1[i - 1] * d[i - 1];
    if (i >= 2) di -= l2[i - 2] * l2[i - 2] * d[i - 2];
    d[i] = di;
    if (i + 1 < n) l1[i] = (a1[i] - (i >= 1 ? l2[i - 1] * l1[i - 1] * d[i - 1] : 0)) / di;
    if (i + 2 < n) l2[i] = a2[i] / di;
  }
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.max(1e-6, w[i]) * y[i];
    if (i >= 1) v -= l1[i - 1] * z[i - 1];
    if (i >= 2) v -= l2[i - 2] * z[i - 2];
    z[i] = v;
  }
  for (let i = 0; i < n; i++) z[i] /= d[i];
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let v = z[i];
    if (i + 1 < n) v -= l1[i] * x[i + 1];
    if (i + 2 < n) v -= l2[i] * x[i + 2];
    x[i] = v;
  }
  return x;
}

/** filtro robusto: due passate in cui i punti lontani dalla curva (salti del rilevatore) contano quasi nulla */
function robustSmooth(y: Float64Array, w0: Float64Array, lam: number, floor: number): Float64Array {
  let w = w0.slice();
  let x = whittaker(y, w, lam);
  for (let it = 0; it < 2; it++) {
    const res: number[] = [];
    for (let i = 0; i < y.length; i++) if (w0[i] > 0.05) res.push(Math.abs(y[i] - x[i]));
    if (res.length < 4) break;
    res.sort((a, b) => a - b);
    const sig = 1.4826 * res[Math.floor(res.length / 2)];
    const c = 4 * sig + floor;
    w = w0.map((wi, i) => {
      const u = (y[i] - x[i]) / c;
      return Math.abs(u) >= 1 ? wi * 0.01 : wi * (1 - u * u) ** 2;
    });
    x = whittaker(y, w, lam);
  }
  return x;
}

const visW = (lm: Landmark[] | null, i: number) => {
  const v = lm?.[i]?.visibility ?? 0;
  return Math.max(0.02, Math.min(1, (v - 0.2) / 0.6));
};

/**
 * Lati scambiati dal rilevatore (destra presa per sinistra). Per ogni gruppo di punti si sceglie, sull'intero
 * video, in quali fotogrammi rimetterli a posto: la scelta che rende il movimento più continuo, con un
 * piccolo costo per ogni scambio (di solito il rilevatore ha ragione) e, per le gambe, la regola che il
 * ginocchio e il piede stanno dal lato della loro anca. Prima si confrontava solo con il fotogramma
 * prima: un primo fotogramma sbagliato si portava dietro tutti gli altri (gambe incrociate per tutto il video).
 */
function fixSwaps(lms: (Landmark[] | null)[], aspect: number): (Landmark[] | null)[] {
  const out = lms.slice();
  const P = (lm: Landmark[], i: number) => (lm[i] ? [lm[i].x * aspect, lm[i].y] : null);
  const dist = (a: number[] | null, b: number[] | null) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0);
  const scale = (lm: Landmark[]) => Math.max(0.05, dist(P(lm, 11), P(lm, 12)));
  const swapPairs = (lm: Landmark[], pairs: [number, number][], hands: boolean) => {
    const o = lm.slice();
    for (const [a, b] of pairs) {
      o[a] = lm[b];
      o[b] = lm[a];
    }
    if (hands && lm.length >= 75) for (let k = 0; k < 21; k++) {
      o[33 + k] = lm[54 + k];
      o[54 + k] = lm[33 + k];
    }
    return o;
  };
  /** un gruppo: coppie da scambiare insieme, mani comprese o no, e (per le gambe) le anche di riferimento */
  const fix = (pairs: [number, number][], hands: boolean, side: boolean) => {
    const idx: number[] = [];
    out.forEach((lm, i) => {
      if (lm && lm.length >= 29) idx.push(i);
    });
    if (idx.length < 2) return;
    const lab = (lm: Landmark[], st: number) => (st ? swapPairs(lm, pairs, false) : lm);
    // costo di un fotogramma: scambiare costa poco; per le gambe, ginocchia e piedi dal lato sbagliato costano
    const unary = (lm: Landmark[], st: number) => {
      const s = scale(lm);
      let c = st ? 0.12 : 0;
      if (side && lm[23] && lm[24]) {
        const L = lab(lm, st);
        const hs = Math.sign((L[23].x - L[24].x) * aspect) || 1;
        for (const [a, b] of pairs) {
          if (!L[a] || !L[b]) continue;
          const d = ((L[a].x - L[b].x) * aspect * hs) / s;
          // incrociati (oltre un quinto di spalla): improbabile in piedi
          if (d < -0.2) c += Math.min(2, (-d - 0.2) * 3);
        }
      }
      return c;
    };
    const trans = (a: Landmark[], sa: number, b: Landmark[], sb: number) => {
      const A = lab(a, sa);
      const B = lab(b, sb);
      let d = 0;
      for (const [x, y] of pairs) d += dist(P(A, x), P(B, x)) + dist(P(A, y), P(B, y));
      return d / scale(b);
    };
    const m = idx.length;
    const cost: [number, number][] = [];
    const from: [number, number][] = [];
    const first = out[idx[0]]!;
    cost.push([unary(first, 0), unary(first, 1)]);
    from.push([0, 0]);
    for (let k = 1; k < m; k++) {
      const a = out[idx[k - 1]]!;
      const b = out[idx[k]]!;
      const row: [number, number] = [0, 0];
      const arg: [number, number] = [0, 0];
      for (const sb of [0, 1]) {
        const c0 = cost[k - 1][0] + trans(a, 0, b, sb);
        const c1 = cost[k - 1][1] + trans(a, 1, b, sb);
        row[sb] = Math.min(c0, c1) + unary(b, sb);
        arg[sb] = c0 <= c1 ? 0 : 1;
      }
      cost.push(row);
      from.push(arg);
    }
    let st = cost[m - 1][0] <= cost[m - 1][1] ? 0 : 1;
    for (let k = m - 1; k >= 0; k--) {
      if (st) out[idx[k]] = swapPairs(out[idx[k]]!, pairs, hands);
      st = from[k][st];
    }
  };
  fix([[13, 14], [15, 16], [17, 18], [19, 20], [21, 22]], true, false);
  fix([[25, 26]], false, true);
  fix([[27, 28], [29, 30], [31, 32]], false, true);
  return out;
}

/** riempie i buchi (peso 0) con il valore più vicino, così il filtro parte da qualcosa di sensato */
function fillGaps(y: Float64Array, w: Float64Array) {
  let last = -1;
  for (let i = 0; i < y.length; i++) {
    if (w[i] <= 0) continue;
    if (last < 0) for (let k = 0; k < i; k++) y[k] = y[i];
    else for (let k = last + 1; k < i; k++) y[k] = y[last] + ((y[i] - y[last]) * (k - last)) / (i - last);
    last = i;
  }
  if (last >= 0) for (let k = last + 1; k < y.length; k++) y[k] = y[last];
}

/**
 * Scala (unità d'immagine per metro) e pavimento sull'intero video. In un fotogramma in cui caviglie o anche
 * non si vedono bene la scala si ricava da un'altra misura e il pavimento si indovina: la sagoma
 * cambiava grandezza e saltava su e giù (fino a «volare»). L'arciere sta fermo davanti alla camera:
 * scala e pavimento cambiano piano, e contano soprattutto i fotogrammi con il corpo intero.
 */
function sequenceScale(info: (ReturnType<typeof planarScale> | null)[], fs: number): (PlanarFix | null)[] {
  const n = info.length;
  const s = new Float64Array(n);
  const f = new Float64Array(n);
  const ws = new Float64Array(n);
  const wf = new Float64Array(n);
  let seen = 0;
  for (let i = 0; i < n; i++) {
    const p = info[i];
    if (!p || !(p.s > 0) || !Number.isFinite(p.floorY)) continue;
    s[i] = p.s;
    f[i] = p.floorY;
    ws[i] = p.full ? 1 : 0.2;
    wf[i] = p.anklesOk ? 1 : 0.03;
    seen++;
  }
  if (seen < 3) return info.map((p) => (p ? { s: p.s, floorY: p.floorY } : null));
  fillGaps(s, ws);
  fillGaps(f, wf);
  const S = robustSmooth(s, ws, lamFor(0.5, fs), 0.004);
  const F = robustSmooth(f, wf, lamFor(0.5, fs), 0.004);
  return info.map((p, i) => (p ? { s: S[i] > 0.05 ? S[i] : p.s, floorY: Number.isFinite(F[i]) ? F[i] : p.floorY } : null));
}

/**
 * Gambe e busto di chi tira: i piedi restano dove sono, le gambe quasi dritte sotto il bacino e il busto
 * al massimo un po' inclinato. Le gambe vengono spesso male dal video (pantaloni scuri, ombre, punti
 * scambiati tra destra e sinistra): dove non sono credibili si prende la posizione dei fotogrammi buoni.
 */
function standUpright(J: Record<number, V3>[], lms: (Landmark[] | null)[], fs: number): number[] {
  const n = J.length;
  const shifts = new Array<number>(n).fill(0);
  const hipM = (Jf: Record<number, V3>) => (Jf[23] && Jf[24] ? v3.lerp(Jf[23], Jf[24], 0.5) : null);
  const lenOf = (Jf: Record<number, V3>, a: number, b: number) => (Jf[a] && Jf[b] ? v3.len(v3.sub(Jf[a], Jf[b])) : 0);
  const med = (v: number[]) => {
    const a = v.filter((x) => x > 0.05).sort((x, y) => x - y);
    return a.length ? a[Math.floor(a.length / 2)] : 0;
  };
  const thigh = med(J.flatMap((Jf) => [lenOf(Jf, 23, 25), lenOf(Jf, 24, 26)]));
  const shin = med(J.flatMap((Jf) => [lenOf(Jf, 25, 27), lenOf(Jf, 26, 28)]));
  const angleAt = (a: V3, b: V3, c: V3) => {
    const u = v3.norm(v3.sub(a, b));
    const w = v3.norm(v3.sub(c, b));
    return (Math.acos(Math.max(-1, Math.min(1, v3.dot(u, w)))) * 180) / Math.PI;
  };
  const good = J.map((Jf, i) => {
    const lm = lms[i];
    if (!lm || !hipM(Jf)) return 0;
    let g = 1;
    for (const k of [25, 26, 27, 28]) g = Math.min(g, visW(lm, k));
    for (const [h, k, a] of [[23, 25, 27], [24, 26, 28]] as const) {
      if (!Jf[k] || !Jf[a]) return 0;
      // in piedi: caviglia sotto il ginocchio, ginocchio sotto l'anca
      if (!(Jf[a][1] < Jf[k][1] - 0.12 && Jf[k][1] < Jf[h][1] - 0.12)) return 0.002;
      if (angleAt(Jf[h], Jf[k], Jf[a]) < 145) g *= 0.05;
      if (thigh && Math.abs(lenOf(Jf, h, k) / thigh - 1) > 0.3) g *= 0.05;
      if (shin && Math.abs(lenOf(Jf, k, a) / shin - 1) > 0.3) g *= 0.05;
    }
    return Math.max(0.002, g);
  });
  // le gambe rispetto al bacino: cambiano piano (si sposta un piede ogni tanto, non a ogni fotogramma)
  const w = Float64Array.from(good);
  const lam = lamFor(0.35, fs);
  for (const id of [25, 26, 27, 28, 29, 30, 31, 32]) {
    const cx = new Float64Array(n);
    const cy = new Float64Array(n);
    const cz = new Float64Array(n);
    const wi = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const h = hipM(J[i]);
      const p = J[i][id];
      if (!h || !p) continue;
      cx[i] = p[0] - h[0];
      cy[i] = p[1] - h[1];
      cz[i] = p[2] - h[2];
      wi[i] = w[i];
    }
    if (!wi.some((x) => x > 0)) continue;
    fillGaps(cx, wi);
    fillGaps(cy, wi);
    fillGaps(cz, wi);
    const sx = robustSmooth(cx, wi, lam, 0.01);
    const sy = robustSmooth(cy, wi, lam, 0.01);
    const sz = robustSmooth(cz, wi, lam, 0.01);
    for (let i = 0; i < n; i++) {
      const h = hipM(J[i]);
      if (!h || !J[i][id]) continue;
      J[i][id] = [h[0] + sx[i], h[1] + sy[i], h[2] + sz[i]];
    }
  }
  // busto: al massimo 15° dalla verticale; se è di più si porta il bacino (con le gambe) sotto le spalle
  const MAX = Math.tan((15 * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const Jf = J[i];
    const h = hipM(Jf);
    if (!h || !Jf[11] || !Jf[12]) continue;
    const sh = v3.lerp(Jf[11], Jf[12], 0.5);
    const up = sh[1] - h[1];
    const dx = sh[0] - h[0];
    const dz = sh[2] - h[2];
    const side = Math.hypot(dx, dz);
    const lim = Math.max(0.05, up) * MAX;
    if (side <= lim || side < 1e-6) continue;
    const k = 1 - lim / side;
    const d: V3 = [dx * k, 0, dz * k];
    for (const id of [23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) if (Jf[id]) Jf[id] = v3.add(Jf[id], d);
  }
  // piedi a terra: la caviglia più bassa all'altezza della caviglia (6,4 cm, come nel piede dell'anatomia), mai
  // sotto il pavimento né in aria
  for (let i = 0; i < n; i++) {
    const Jf = J[i];
    if (!Jf[27] || !Jf[28]) continue;
    const low = Math.min(Jf[27][1], Jf[28][1]);
    const dy = 0.064 - low;
    if (Math.abs(dy) < 0.01) continue;
    for (const k of Object.keys(Jf)) {
      const p = Jf[Number(k)];
      Jf[Number(k)] = [p[0], p[1] + dy, p[2]];
    }
    shifts[i] = dy;
  }
  return shifts;
}

/** omero e avambraccio del corpo anatomico (BodyParts3D) rispetto al busto (spalle-anche) */
/** peso del verso letto dal modello 3D nella scelta della profondità di gomito e polso (quello di MediaPipe vale 1) */
export const DEPTH3_W = 3;
const MESH_UA = 0.535;
const MESH_FA = 0.469;

/** gruppi di punti con il loro filtro: [indici, rispetto a quale punto, taglio x/y Hz, taglio profondità Hz] */
type Group = { ids: number[]; rel?: number; fxy: number; fz: number; floor: number };

export function solveMotion(frames: SolveFrame[], aspect: number, hand: Hand, cal: BoneCal | null, dbg?: (stage: string, J: Record<number, V3>[]) => void): (PrePose | null)[] {
  const n = frames.length;
  if (n < 4) return frames.map(() => null);
  const dur = frames[n - 1].t - frames[0].t;
  const fs = dur > 0 ? (n - 1) / dur : 30;
  const lms = fixSwaps(
    frames.map((f) => f.lm),
    aspect,
  );
  // scala e pavimento uguali per tutto il video (filtrati): la sagoma non cambia grandezza né salta
  const fixes = sequenceScale(lms.map((lm) => (lm ? planarScale(lm, aspect) : null)), fs);
  const raw = lms.map((lm, i) => (lm ? bodyPoints(lm, aspect, cal, null, undefined, fixes[i]) : null));
  const valid = raw.map(Boolean);
  // fotogrammi senza arciere: si ricuciono solo i buchi brevi (fino a 0,4 s), altrimenti restano vuoti
  const keep = valid.slice();
  {
    let i = 0;
    while (i < n) {
      if (valid[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && !valid[j]) j++;
      const inside = i > 0 && j < n;
      if (inside && frames[j].t - frames[i - 1].t <= 0.45) for (let k = i; k < j; k++) keep[k] = true;
      i = j;
    }
  }
  if (!keep.some(Boolean)) return frames.map(() => null);

  const groups: Group[] = [
    { ids: [11, 12, 23, 24], fxy: 3, fz: 0.8, floor: 0.01 },
    { ids: [13, 14, 15, 16], fxy: 5, fz: 1.5, floor: 0.012 },
    { ids: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], fxy: 3, fz: 0.8, floor: 0.01 },
    { ids: [25, 26, 27, 28, 29, 30, 31, 32], fxy: 3, fz: 0.8, floor: 0.012 },
    { ids: [17, 19, 21], rel: 15, fxy: 4, fz: 1.5, floor: 0.008 },
    { ids: [18, 20, 22], rel: 16, fxy: 4, fz: 1.5, floor: 0.008 },
    { ids: Array.from({ length: 21 }, (_, k) => 33 + k), rel: 15, fxy: 5, fz: 2, floor: 0.006 },
    { ids: Array.from({ length: 21 }, (_, k) => 54 + k), rel: 16, fxy: 5, fz: 2, floor: 0.006 },
  ];
  const maxId = raw.reduce((m, J) => (J ? Math.max(m, ...Object.keys(J).map(Number)) : m), 0);
  if (maxId > 75) groups.push({ ids: Array.from({ length: maxId - 74 }, (_, k) => 75 + k), rel: 0, fxy: 3, fz: 0.8, floor: 0.006 });

  const J: Record<number, V3>[] = frames.map(() => ({}));
  const present: Record<number, boolean[]> = {};
  // prima i punti assoluti, poi quelli relativi (mani e viso) attaccati ai loro punti già filtrati
  const ordered = [...groups.filter((g) => g.rel == null), ...groups.filter((g) => g.rel != null)];
  for (const g of ordered) {
    for (const id of g.ids) {
      const xs = new Float64Array(n);
      const ys = new Float64Array(n);
      const zs = new Float64Array(n);
      const w = new Float64Array(n);
      let seen = 0;
      for (let i = 0; i < n; i++) {
        const p = raw[i]?.[id];
        const r = g.rel != null ? raw[i]?.[g.rel] : ([0, 0, 0] as V3);
        if (!p || !r) continue;
        xs[i] = p[0] - r[0];
        ys[i] = p[1] - r[1];
        zs[i] = p[2] - r[2];
        // mani e viso: visibilità del loro primo punto; i punti del corpo la loro
        const vi = id >= 33 && id < 54 ? visW(lms[i], 33) : id >= 54 && id < 75 ? visW(lms[i], 54) : id >= 75 ? visW(lms[i], 75) : visW(lms[i], id);
        w[i] = vi;
        seen++;
      }
      if (seen < 3) continue;
      // i buchi si riempiono dal valore più vicino prima del filtro (il filtro li lega poi ai vicini)
      let last = -1;
      for (let i = 0; i < n; i++) {
        if (w[i] > 0) {
          if (last < 0) for (let k = 0; k < i; k++) [xs[k], ys[k], zs[k]] = [xs[i], ys[i], zs[i]];
          else for (let k = last + 1; k < i; k++) {
            const t = (k - last) / (i - last);
            xs[k] = xs[last] + (xs[i] - xs[last]) * t;
            ys[k] = ys[last] + (ys[i] - ys[last]) * t;
            zs[k] = zs[last] + (zs[i] - zs[last]) * t;
          }
          last = i;
        }
      }
      if (last >= 0) for (let k = last + 1; k < n; k++) [xs[k], ys[k], zs[k]] = [xs[last], ys[last], zs[last]];
      const lxy = lamFor(g.fxy, fs);
      const lz = lamFor(g.fz, fs);
      const sx = robustSmooth(xs, w, lxy, g.floor);
      const sy = robustSmooth(ys, w, lxy, g.floor);
      const sz = robustSmooth(zs, w, lz, g.floor * 3);
      // un punto esiste dove è stato visto, o a meno di mezzo secondo da dove è stato visto
      const pres = new Array<boolean>(n).fill(false);
      let lastSeen = -Infinity;
      for (let i = 0; i < n; i++) {
        if (w[i] > 0) lastSeen = frames[i].t;
        pres[i] = frames[i].t - lastSeen <= 0.5;
      }
      let nextSeen = Infinity;
      for (let i = n - 1; i >= 0; i--) {
        if (w[i] > 0) nextSeen = frames[i].t;
        pres[i] = pres[i] || nextSeen - frames[i].t <= 0.5;
      }
      present[id] = pres;
      for (let i = 0; i < n; i++) {
        if (!keep[i] || !pres[i]) continue;
        const r = g.rel != null ? J[i][g.rel] : ([0, 0, 0] as V3);
        if (!r) continue;
        J[i][id] = [sx[i] + r[0], sy[i] + r[1], sz[i] + r[2]];
      }
    }
  }
  // le mani a 21 punti: o tutte o niente in un fotogramma
  for (const base of [33, 54]) for (let i = 0; i < n; i++) {
    let ok = true;
    for (let k = 0; k < 21; k++) if (!J[i][base + k]) ok = false;
    if (!ok) for (let k = 0; k < 21; k++) delete J[i][base + k];
  }

  // gambe credibili, busto in piedi, piedi a terra
  const shiftOf = standUpright(J, lms, fs);
  // Piedi e bacino visti dall'alto. Dal video si vede la loro larghezza, non quanto un lato sta più avanti
  // dell'altro: le profondità del rilevatore giravano il bacino di 15-20° rispetto alle spalle e ai piedi (busto
  // attorcigliato, visto dall'alto). L'arciere tira con i piedi fermi: la linea delle caviglie è una sola per
  // tutto il video (la mediana), il bacino sta tra i piedi e le spalle. Cambia solo la profondità: la vista
  // dalla camera del video resta identica
  {
    const azOf = (a: V3, b: V3) => Math.atan2(-(a[2] - b[2]), a[0] - b[0]);
    const feet: number[] = [];
    for (const Jf of J) if (Jf[27] && Jf[28] && Math.abs(Jf[27][0] - Jf[28][0]) > 0.08) feet.push(azOf(Jf[27], Jf[28]));
    feet.sort((a, b) => a - b);
    const phiF = feet.length >= 5 ? feet[Math.floor(feet.length / 2)] : null;
    /** profondità della coppia (sinistro, destro) perché la linea abbia l'angolo az visto dall'alto; restituisce gli spostamenti */
    const setPair = (Jf: Record<number, V3>, l: number, r: number, az: number): [number, number] | null => {
      const L = Jf[l];
      const R = Jf[r];
      if (!L || !R || Math.abs(L[0] - R[0]) < 0.08 || Math.abs(az) > 1.2) return null;
      const mz = (L[2] + R[2]) / 2;
      const h = (-Math.tan(az) * (L[0] - R[0])) / 2;
      const dl = mz + h - L[2];
      const dr = mz - h - R[2];
      Jf[l] = [L[0], L[1], mz + h];
      Jf[r] = [R[0], R[1], mz - h];
      return [dl, dr];
    };
    if (phiF != null) {
      for (const Jf of J) {
        const fs_ = setPair(Jf, 27, 28, phiF);
        if (fs_) {
          for (const k of [29, 31]) if (Jf[k]) Jf[k] = [Jf[k][0], Jf[k][1], Jf[k][2] + fs_[0]];
          for (const k of [30, 32]) if (Jf[k]) Jf[k] = [Jf[k][0], Jf[k][1], Jf[k][2] + fs_[1]];
        }
        const shAz = Jf[11] && Jf[12] && Math.abs(Jf[11][0] - Jf[12][0]) > 0.08 ? azOf(Jf[11], Jf[12]) : phiF;
        const hipAz = Math.atan2(0.6 * Math.sin(phiF) + 0.4 * Math.sin(shAz), 0.6 * Math.cos(phiF) + 0.4 * Math.cos(shAz));
        const hs = setPair(Jf, 23, 24, hipAz);
        // ginocchia: a metà tra lo spostamento dell'anca e quello della caviglia
        const sL = (hs ? hs[0] : 0) / 2 + (fs_ ? fs_[0] : 0) / 2;
        const sR = (hs ? hs[1] : 0) / 2 + (fs_ ? fs_[1] : 0) / 2;
        if (Jf[25]) Jf[25] = [Jf[25][0], Jf[25][1], Jf[25][2] + sL];
        if (Jf[26]) Jf[26] = [Jf[26][0], Jf[26][1], Jf[26][2] + sR];
      }
    }
  }
  // Testa dritta sul collo: dal video (di fronte, con il viso girato al bersaglio) la testa risultava sempre un
  // poco avanti o di lato sulle spalle, e la sagoma la portava piegata. L'arciere tiene la testa dritta: si
  // raddrizza sempre sulla verticale del busto (ruota tutta insieme attorno alla base del collo, così viso e
  // bocca restano dove la corda li tocca). Prima restava la parte oltre 12°: nei video ripresi di lato la
  // profondità sbagliata la faceva sembrare piegata anche quando non lo era
  for (let i = 0; i < n; i++) {
    const Jf = J[i];
    if (!Jf[7] || !Jf[8] || !Jf[11] || !Jf[12] || !Jf[23] || !Jf[24]) continue;
    const sm = v3.lerp(Jf[11], Jf[12], 0.5);
    const up = v3.norm(v3.sub(sm, v3.lerp(Jf[23], Jf[24], 0.5)));
    const d = v3.sub(v3.lerp(Jf[7], Jf[8], 0.5), sm);
    const dl = v3.len(d);
    if (dl < 1e-4) continue;
    const th = Math.acos(Math.max(-1, Math.min(1, v3.dot(d, up) / dl)));
    const rot = th;
    if (rot < 1e-3) continue;
    const ax = v3.cross(d, up);
    if (v3.len(ax) < 1e-6) continue;
    const k = v3.norm(ax);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const turn = (p: V3): V3 => {
      const v = v3.sub(p, sm);
      const r = v3.add(v3.add(v3.mul(v, c), v3.mul(v3.cross(k, v), sn)), v3.mul(k, v3.dot(k, v) * (1 - c)));
      return v3.add(sm, r);
    };
    for (const key of Object.keys(Jf)) {
      const id = Number(key);
      if (id <= 10 || id >= 75) Jf[id] = turn(Jf[id]);
    }
  }
  // Busto sempre della stessa lunghezza (vedi torso-rigid): la parte alta del corpo, tutta insieme, torna al suo posto
  {
    const length = torsoLengthOf(J);
    if (length != null) {
      for (const Jf of J) {
        const s = torsoShift(Jf, length);
        if (!s) continue;
        for (const k of Object.keys(Jf)) {
          const id = Number(k);
          if (id >= 23 && id <= 32) continue;
          Jf[id] = v3.add(Jf[id], s);
        }
      }
    }
  }
  // Spalle sempre della stessa larghezza (vedi shoulder-rigid): quella dell'arciere, la mediana sul video
  {
    const width = shoulderWidthOf(J);
    if (width != null) {
      for (const Jf of J) {
        const r = rigidShoulders(Jf, width);
        if (!r) continue;
        Jf[11] = r[11];
        Jf[12] = r[12];
      }
    }
  }
  dbg?.("smooth", J);
  // ---- braccia con la lunghezza vera: profondità di gomito e polso con il verso scelto sull'intera sequenza ----
  // Omero e avambraccio con le proporzioni del corpo anatomico disegnato, scalate sul busto dell'arciere:
  // con lunghezze diverse da quelle del modello le braccia venivano stirate (e i muscoli assottigliati)
  const torsoL = (() => {
    const v: number[] = [];
    for (const Jf of J) {
      if (!Jf[11] || !Jf[12] || !Jf[23] || !Jf[24]) continue;
      v.push(v3.len(v3.sub(v3.lerp(Jf[11], Jf[12], 0.5), v3.lerp(Jf[23], Jf[24], 0.5))));
    }
    v.sort((x, y) => x - y);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  })();
  // … ma lunghe quanto si vedono nel video (vedi armBonesSeen): la proporzione fissa del busto dava ossa fino al
  // 18% più lunghe del vero, e allora il gomito doveva stare 20 cm davanti o dietro anche col braccio nel piano
  const seenBones = armBonesSeen(J, { ua: torsoL > 0.25 ? torsoL * MESH_UA : boneLen(cal, "omeroS"), fa: torsoL > 0.25 ? torsoL * MESH_FA : boneLen(cal, "avambraccioS") });
  const UA = seenBones.ua;
  const FA = seenBones.fa;
  const arms = [
    { sh: 11, el: 13, wr: 15, ua: UA, fa: FA, hand: [17, 19, 21], hb: 33 },
    { sh: 12, el: 14, wr: 16, ua: UA, fa: FA, hand: [18, 20, 22], hb: 54 },
  ];
  const moveHand = (Jf: Record<number, V3>, a: (typeof arms)[number], dz: number) => {
    for (const f of a.hand) if (Jf[f]) Jf[f] = [Jf[f][0], Jf[f][1], Jf[f][2] + dz];
    for (let k = 0; k < 21; k++) if (Jf[a.hb + k]) Jf[a.hb + k] = [Jf[a.hb + k][0], Jf[a.hb + k][1], Jf[a.hb + k][2] + dz];
  };
  /** profondità del figlio con l'osso lungo L: le due soluzioni (verso la camera e via) */
  const roots = (p: V3, c: V3, L: number): [number, number] => {
    const dxy = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const h = Math.sqrt(Math.max(0, L * L - dxy * dxy));
    return [p[2] + h, p[2] - h];
  };
  /** quanti fotogrammi (a 30 al secondo) tra due istanti: il salto consentito cresce con il tempo */
  const gapF = (i0: number, i1: number) => Math.max(1, (frames[i1].t - frames[i0].t) * 30);
  /** i punti del gruppo del gomito (gomito e omero) o del polso (avambraccio, polso e mano), con lo spessore, per profondità date */
  const probesOf = (Jf: Record<number, V3>, a: (typeof arms)[number], id: number, elZ?: number, wrZ?: number): [V3, number][] => {
    if (!Jf[a.sh] || !Jf[a.el] || !Jf[a.wr]) return [];
    const el: V3 = [Jf[a.el][0], Jf[a.el][1], elZ ?? Jf[a.el][2]];
    if (id === a.el) return [[el, 0.05], [v3.lerp(Jf[a.sh], el, 0.6), 0.055], [v3.lerp(Jf[a.sh], el, 0.8), 0.055]];
    const dz = wrZ == null ? 0 : wrZ - Jf[a.wr][2];
    const wr: V3 = [Jf[a.wr][0], Jf[a.wr][1], Jf[a.wr][2] + dz];
    const pr: [V3, number][] = [[wr, 0.04], ...[0.25, 0.5, 0.75].map((f): [V3, number] => [v3.lerp(el, wr, f), 0.045])];
    for (const [q, r] of [[Jf[a.hb + 9], 0.03], [Jf[a.hb + 12], 0.012], [Jf[a.hand[1]], 0.025]] as const) if (q) pr.push([[q[0], q[1], q[2] + dz], r]);
    return pr;
  };
  /** quanto il gruppo sta dalla parte sbagliata o dentro il busto, con il lato deciso (0 = a posto) */
  const violation = (Jf: Record<number, V3>, a: (typeof arms)[number], id: number, elZ: number, wrZ: number | undefined, sd: number | undefined) => {
    const span = torsoSpan(Jf, cal);
    if (!span) return 0;
    let v = 0;
    for (const [q, r] of probesOf(Jf, a, id, elZ, wrZ)) {
      const sp = span(q, r);
      if (!sp || !Number.isFinite(sp[0])) continue;
      const side = sd ?? (q[2] >= (sp[0] + sp[1]) / 2 ? 1 : -1);
      v = Math.max(v, side > 0 ? Math.max(0, sp[1] - q[2]) : Math.max(0, q[2] - sp[0]));
    }
    return v;
  };
  // le ossa filtrate (il bersaglio), prima di toccarle: conta il loro verso (quanto va verso la camera
  // rispetto alla lunghezza vista), non la profondità assoluta, che dal video esce sempre troppo piatta
  // profondità assolute filtrate (servono dove la mano tocca il viso o il collo: lì conta dove sta, non il verso)
  const absZ: Record<number, (number | null)[]> = {};
  for (const a of arms) for (const id of [a.el, a.wr]) absZ[id] = J.map((Jf) => Jf[id]?.[2] ?? null);
  /** la mano tocca viso o collo (all'ancoraggio): 0..1, come nella posa del singolo fotogramma */
  const contact = arms.map((a) =>
    J.map((Jf) => {
      if (!Jf[9] || !Jf[10] || !Jf[11] || !Jf[12] || !Jf[a.wr]) return 0;
      const mouth = v3.lerp(Jf[9], Jf[10], 0.5);
      const neck = v3.lerp(Jf[11], Jf[12], 0.5);
      const pts = [Jf[a.wr], Jf[a.hb + 9], Jf[a.hb + 5], Jf[a.hb + 12], Jf[a.hand[1]]].filter(Boolean) as V3[];
      let d = 9;
      for (const p of pts) {
        d = Math.min(d, Math.hypot(p[0] - mouth[0], p[1] - mouth[1]));
        // sul segmento bocca-collo
        const ax = neck[0] - mouth[0];
        const ay = neck[1] - mouth[1];
        const t = Math.max(0, Math.min(1, ((p[0] - mouth[0]) * ax + (p[1] - mouth[1]) * ay) / (ax * ax + ay * ay || 1)));
        d = Math.min(d, Math.hypot(p[0] - mouth[0] - ax * t, p[1] - mouth[1] - ay * t) + 0.02);
      }
      return Math.max(0, Math.min(1, (0.15 - d) / 0.06));
    }),
  );
  // Braccio dell'arco: quanto è alzato e disteso nel video (0..1) e il davanti del petto, fotogramma per
  // fotogramma. Servono alle regole del braccio dell'arco qui sotto: la profondità di gomito e polso non si
  // vede (camera di fronte o di spalle all'arciere), e senza regole il gomito finiva al contrario
  const bowArm = arms[hand === "destro" ? 0 : 1];
  const drawArm = arms[hand === "destro" ? 1 : 0];
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const raisedW = J.map((Jf) => {
    const sh = Jf[bowArm.sh];
    const wr = Jf[bowArm.wr];
    if (!sh || !wr) return 0;
    // alzato: polso fino a 6 cm sopra o sotto la spalla del tutto, a 28 cm per niente
    const level = clamp01(1 - Math.max(0, Math.abs(wr[1] - sh[1]) - 0.06) / 0.22);
    const ext = clamp01((Math.hypot(wr[0] - sh[0], wr[1] - sh[1]) / (UA + FA) - 0.5) / 0.2);
    return level * ext;
  });
  /** il davanti del petto (orizzontale): la parte verso cui si piega un gomito, mai il contrario */
  const chestFwd = J.map((Jf): V3 | null => {
    if (!Jf[11] || !Jf[12]) return null;
    const up: V3 = Jf[23] && Jf[24] ? v3.norm(v3.sub(v3.lerp(Jf[11], Jf[12], 0.5), v3.lerp(Jf[23], Jf[24], 0.5))) : [0, 1, 0];
    const f = v3.cross(v3.sub(Jf[11], Jf[12]), up);
    const h: V3 = [f[0], 0, f[2]];
    return v3.len(h) > 1e-4 ? v3.norm(h) : null;
  });
  const rawBone: Record<number, (V3 | null)[]> = {};
  for (const a of arms) {
    rawBone[a.el] = J.map((Jf) => (Jf[a.sh] && Jf[a.el] ? v3.sub(Jf[a.el], Jf[a.sh]) : null));
    rawBone[a.wr] = J.map((Jf) => (Jf[a.el] && Jf[a.wr] ? v3.sub(Jf[a.wr], Jf[a.el]) : null));
  }
  // Verso delle ossa letto dal modello 3D (RTMW3D, punto.zd): la sua profondità è schiacciata e trema da un
  // fotogramma all'altro (20-30 cm), ma dice bene se un punto sta davanti o dietro a un altro. Si filtra su
  // tutta la sequenza (mediana di sette fotogrammi, poi il filtro robusto) e qui sotto conta solo il verso:
  // la lunghezza dell'osso resta quella misurata
  const depth3: Record<number, Float64Array | null> = {};
  for (const id of [11, 12, 13, 14, 15, 16]) {
    const y = new Float64Array(n);
    const w = new Float64Array(n);
    let seen = 0;
    for (let i = 0; i < n; i++) {
      const v = lms[i]?.[id]?.zd;
      if (v == null || !Number.isFinite(v)) continue;
      y[i] = v;
      w[i] = 1;
      seen++;
    }
    if (seen < Math.max(4, n * 0.3)) {
      depth3[id] = null;
      continue;
    }
    const R = Math.max(1, Math.round(fs * 0.1));
    const m = new Float64Array(n);
    const wm = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const v: number[] = [];
      for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) if (w[k] > 0) v.push(y[k]);
      if (!v.length) continue;
      v.sort((p, q) => p - q);
      m[i] = v[v.length >> 1];
      wm[i] = 1;
    }
    fillGaps(m, wm);
    depth3[id] = robustSmooth(m, wm.map((x) => (x > 0 ? 1 : 0.2)), lamFor(1.2, fs), 0.03);
  }
  /** profondità dell'osso (dal padre al figlio) lungo L con il verso del modello 3D; null se il modello non c'è */
  const bone3 = (parent: number, child: number, i: number, dxy: number, L: number): number | null => {
    const zp = depth3[parent];
    const zc = depth3[child];
    if (!zp || !zc) return null;
    const d = zc[i] - zp[i];
    return (L * d) / Math.max(1e-4, Math.hypot(dxy, d));
  };
  /** profondità dell'osso lungo L che ha il verso di quello filtrato */
  const boneDz = (v: V3 | null, L: number) => {
    if (!v) return null;
    const l = v3.len(v);
    return l > 1e-4 ? (v[2] * L) / l : 0;
  };
  /**
   * Gomito e polso insieme (quattro stati: ciascuno verso la camera o via), sull'intera sequenza: vicini
   * alla profondità filtrata, fuori dal busto dalla parte decisa, e senza salti (una mano non si sposta in
   * profondità di decine di centimetri in un trentesimo di secondo: si cambia verso dove le due
   * soluzioni coincidono, con l'osso nel piano dell'immagine)
   */
  const solveArm = (a: (typeof arms)[number], sides_: Record<number, number>[]) => {
    type St = { e: number; w: number } | null;
    const states: St[][] = J.map((Jf) => {
      if (!Jf[a.sh] || !Jf[a.el] || !Jf[a.wr]) return [];
      const ec = roots(Jf[a.sh], Jf[a.el], a.ua);
      const out: St[] = [];
      for (const ez of ec) {
        const wc = roots([Jf[a.el][0], Jf[a.el][1], ez], Jf[a.wr], a.fa);
        for (const wz of wc) out.push({ e: ez, w: wz });
      }
      return out;
    });
    const dataCost = (i: number, st: { e: number; w: number }) => {
      const Jf = J[i];
      const de = boneDz(rawBone[a.el][i], a.ua);
      const dw = boneDz(rawBone[a.wr][i], a.fa);
      let c = (de == null ? 0 : (st.e - Jf[a.sh][2] - de) ** 2) + (dw == null ? 0 : (st.w - st.e - dw) ** 2);
      // il verso letto dal modello 3D conta più di quello di MediaPipe (che di fronte e di spalle lo sbaglia spesso)
      const e3 = bone3(a.sh, a.el, i, Math.hypot(Jf[a.el][0] - Jf[a.sh][0], Jf[a.el][1] - Jf[a.sh][1]), a.ua);
      const w3 = bone3(a.el, a.wr, i, Math.hypot(Jf[a.wr][0] - Jf[a.el][0], Jf[a.wr][1] - Jf[a.el][1]), a.fa);
      if (e3 != null) c += DEPTH3_W * (st.e - Jf[a.sh][2] - e3) ** 2;
      if (w3 != null) c += DEPTH3_W * (st.w - st.e - w3) ** 2;
      // mano al viso: deve restare lì
      const ct = contact[arms.indexOf(a)][i];
      const zw = absZ[a.wr][i];
      if (ct > 0 && zw != null) c += 40 * ct * (st.w - zw) ** 2;
      // a parità di video, il gomito meno piegato: un braccio che nel video è dritto non si piega in profondità
      const u: V3 = [Jf[a.el][0] - Jf[a.sh][0], Jf[a.el][1] - Jf[a.sh][1], st.e - Jf[a.sh][2]];
      const f: V3 = [Jf[a.wr][0] - Jf[a.el][0], Jf[a.wr][1] - Jf[a.el][1], st.w - st.e];
      const lu = v3.len(u);
      const lf = v3.len(f);
      if (lu > 1e-4 && lf > 1e-4) {
        const cos3 = v3.dot(u, f) / (lu * lf);
        const u2 = Math.hypot(u[0], u[1]);
        const f2 = Math.hypot(f[0], f[1]);
        const cos2 = u2 > 1e-4 && f2 > 1e-4 ? (u[0] * f[0] + u[1] * f[1]) / (u2 * f2) : cos3;
        // più piegato in 3D che nel video: costa (un braccio dritto nel video resta dritto).
        // u e f vanno lungo il braccio: dritto = coseno 1
        // Con il braccio dell'arco giù (dopo il tiro, l'arco tenuto davanti) il gomito piegato in profondità è
        // la posa normale: lì la regola pesa poco, altrimenti il braccio finiva dritto in avanti o dietro di 45°
        const straightW = a === bowArm ? 0.15 + 0.85 * raisedW[i] : 1;
        c += straightW * (cos2 > 0.9 ? 0.3 : 0.03) * Math.max(0, cos2 - cos3) ** 2;
        // braccio dell'arco: il gomito si piega solo verso il davanti del petto (il bicipite), mai al contrario
        // (fulcro rovesciato, con la mano dietro la linea del braccio). Vale anche con il braccio giù, dopo il
        // tiro: lì il video non dice se mano e arco stanno davanti o dietro, e la scelta sbagliata metteva il
        // braccio 40 cm dietro la schiena con l'arco che nel video sta davanti alla gamba
        const cf = chestFwd[i];
        if (a === bowArm && cf) {
          const un = v3.mul(u, 1 / lu);
          const fn = v3.mul(f, 1 / lf);
          const bend = v3.sub(fn, v3.mul(un, v3.dot(fn, un)));
          const rev = Math.max(0, -v3.dot(bend, cf));
          c += 3 * Math.max(raisedW[i], 0.6) * rev * rev;
          // braccio giù: la mano che tiene l'arco sta di fianco o davanti, non molto dietro la schiena
          const back = -((st.w - Jf[a.sh][2]) * cf[2] + (Jf[a.wr][0] - Jf[a.sh][0]) * cf[0]);
          c += 4 * (1 - raisedW[i]) * Math.max(0, back - 0.08) ** 2;
        }
      }
      // mani insieme (incocco, preparazione: la mano della corda sulla cocca, vicino all'arco): se nel video i
      // polsi sono vicini lo sono anche in profondità. Senza questa regola la mano della corda poteva finire
      // 45 cm più avanti della mano dell'arco (le due soluzioni in profondità del polso sono simmetriche):
      // mano lontana dalla corda, freccia orizzontale invece che verso il pavimento e arco dritto invece che inclinato
      if (raisedW[i] < 0.5) {
        // l'altra mano come sta ora (al secondo giro anche quella della corda è già risolta)
        const bw = Jf[(a === drawArm ? bowArm : drawArm).wr];
        if (bw) {
          const d2 = Math.hypot(Jf[a.wr][0] - bw[0], Jf[a.wr][1] - bw[1]);
          // fino a 42 cm tra i polsi: con le dita sulla cocca e l'arco basso i polsi distano 25-30 cm nel video
          // (dita e presa sono più vicine dei polsi), e a 28 cm la regola valeva già meno della metà: la mano
          // dell'arco restava 23 cm più indietro e la cocca non era più tra le dita
          const tw = clamp01((0.42 - d2) / 0.12) * (1 - 2 * raisedW[i]);
          if (tw > 0) c += 80 * tw * Math.max(0, Math.abs(st.w - bw[2]) - 0.05) ** 2;
        }
      }
      // braccio della corda giù (dopo il tiro, a riposo): la mano pende di fianco, non 30-40 cm davanti al petto.
      // Il video non dice se gomito e mano vanno avanti o indietro; tutti e due avanti era la scelta di comodo
      // (braccio dritto) e dalla camera alta sembrava un'ala
      if (a === drawArm && ct <= 0) {
        const low = clamp01((Jf[a.sh][1] - Jf[a.wr][1] - 0.25) / 0.15);
        if (low > 0) {
          c += 20 * low * Math.max(0, Math.abs(st.w - Jf[a.sh][2]) - 0.15) ** 2;
          // e il gomito si piega in avanti (bicipite), mai al contrario: braccio un po' indietro e avambraccio
          // in avanti, non braccio avanti con la mano che torna indietro
          const cf = chestFwd[i];
          if (cf && lu > 1e-4 && lf > 1e-4) {
            const un = v3.mul(u, 1 / lu);
            const fn = v3.mul(f, 1 / lf);
            const bend = v3.sub(fn, v3.mul(un, v3.dot(fn, un)));
            const rev = Math.max(0, -v3.dot(bend, cf));
            c += 3 * low * rev * rev;
          }
        }
      }
      const ve = violation(J[i], a, a.el, st.e, undefined, sides_[i][a.el]);
      const vw = violation(J[i], a, a.wr, st.e, st.w, sides_[i][a.wr]);
      c += 400 * (ve * ve + vw * vw);
      return c;
    };
    const jump = (i0: number, i1: number, p: { e: number; w: number }, q: { e: number; w: number }) => {
      const g = 0.06 * gapF(i0, i1);
      let c = 0;
      // il salto costa, ma non tanto da tenere per secondi la soluzione che il video smentisce
      for (const dz of [Math.abs(p.e - q.e), Math.abs(p.w - q.w)]) c += 5 * dz * dz + 20 * Math.max(0, dz - g) ** 2;
      return c;
    };
    const cost: number[][] = [];
    const from: number[][] = [];
    let prevI = -1;
    for (let i = 0; i < n; i++) {
      const S = states[i];
      if (!S.length) {
        cost.push([]);
        from.push([]);
        continue;
      }
      const ci: number[] = [];
      const fi: number[] = [];
      for (let k = 0; k < S.length; k++) {
        const d = dataCost(i, S[k]!);
        if (prevI < 0) {
          ci.push(d);
          fi.push(-1);
          continue;
        }
        let best = Infinity;
        let bq = 0;
        const P = states[prevI];
        for (let q = 0; q < P.length; q++) {
          const v = cost[prevI][q] + jump(prevI, i, P[q]!, S[k]!);
          if (v < best) {
            best = v;
            bq = q;
          }
        }
        ci.push(best + d);
        fi.push(bq);
      }
      cost.push(ci);
      from.push(fi);
      prevI = i;
    }
    const pick = new Array<number>(n).fill(-1);
    let i = n - 1;
    while (i >= 0 && !states[i].length) i--;
    if (i < 0) return pick;
    let k = cost[i].indexOf(Math.min(...cost[i]));
    while (i >= 0) {
      if (states[i].length) {
        pick[i] = k;
        k = from[i][k];
        if (k < 0) break;
        let j = i - 1;
        while (j >= 0 && !states[j].length) j--;
        i = j;
      } else i--;
    }
    // profondità scelte; dove il verso cambia con un salto (il video dice l'altra soluzione) il passaggio
    // si distribuisce su qualche fotogramma invece di avvenire in uno solo
    const zE = new Array<number | null>(n).fill(null);
    const zW = new Array<number | null>(n).fill(null);
    for (let f = 0; f < n; f++) {
      const st = pick[f] >= 0 ? states[f][pick[f]] : null;
      if (st) {
        zE[f] = st.e;
        zW[f] = st.w;
      }
    }
    const Wd = Math.max(2, Math.round(fs * 0.18));
    for (let f = 1; f < n; f++) {
      const k0 = pick[f - 1];
      const k1 = pick[f];
      if (k0 < 0 || k1 < 0 || k0 === k1) continue;
      const a0 = states[f - 1][k0]!;
      const b0 = states[f][k1]!;
      if (Math.abs(a0.e - b0.e) < 0.08 && Math.abs(a0.w - b0.w) < 0.08) continue;
      for (let g = Math.max(0, f - Wd); g < Math.min(n, f + Wd); g++) {
        const S = states[g];
        if (!S.length || !S[k0] || !S[k1]) continue;
        const t = (g - (f - Wd) + 0.5) / (2 * Wd);
        const sm = t * t * (3 - 2 * t);
        zE[g] = S[k0]!.e + (S[k1]!.e - S[k0]!.e) * sm;
        zW[g] = S[k0]!.w + (S[k1]!.w - S[k0]!.w) * sm;
      }
    }
    for (let f = 0; f < n; f++) {
      if (zE[f] == null || zW[f] == null) continue;
      const Jf = J[f];
      Jf[a.el] = [Jf[a.el][0], Jf[a.el][1], zE[f]!];
      const dz = zW[f]! - Jf[a.wr][2];
      Jf[a.wr] = [Jf[a.wr][0], Jf[a.wr][1], zW[f]!];
      moveHand(Jf, a, dz);
    }
    return pick;
  };
  // Davanti o dietro al busto: finché un punto del braccio sta, nel video, sopra la sagoma del busto non
  // può passare dall'altra parte (dovrebbe attraversare il corpo). Per ogni tratto così si sceglie un
  // lato solo: quello da cui il gruppo è arrivato (o da cui se ne va, o dove è stato di più). Due giri:
  // il primo sceglie il verso delle ossa, il secondo lo rifà rispettando i lati decisi
  let sides: Record<number, number>[] = frames.map(() => ({}));
  for (let iter = 0; iter < 2; iter++) {
    // prima il braccio dell'arco: quello della corda guarda dove sta la mano dell'arco (mani insieme)
    for (const a of [bowArm, drawArm]) solveArm(a, sides);
    if (iter === 1) break;
    sides = frames.map(() => ({}));
    for (const a of arms) {
      for (const id of [a.el, a.wr]) {
        /** quanto il gruppo sta davanti (+) o dietro (-) al centro del busto, se lo copre nel video */
        const rel: (number | null)[] = J.map((Jf) => {
          const span = torsoSpan(Jf, cal);
          if (!span) return null;
          let acc = 0;
          let hit = false;
          for (const [q, r] of probesOf(Jf, a, id)) {
            const sp = span(q, r);
            if (!sp || !Number.isFinite(sp[0])) continue;
            hit = true;
            acc += q[2] - (sp[0] + sp[1]) / 2;
          }
          return hit ? acc : null;
        });
        const sideOf = (i: number) => {
          const span = torsoSpan(J[i], cal);
          let acc = 0;
          for (const [q, r] of probesOf(J[i], a, id)) {
            const sp = span?.(q, r);
            acc += q[2] - (sp && Number.isFinite(sp[0]) ? (sp[0] + sp[1]) / 2 : (J[i][11][2] + J[i][12][2]) / 2);
          }
          return acc >= 0 ? 1 : -1;
        };
        let i = 0;
        let lastSide = 0;
        let lastEnd = -99;
        while (i < n) {
          if (rel[i] == null) {
            i++;
            continue;
          }
          let j = i;
          while (j < n && rel[j] != null) j++;
          let sd = 0;
          if (i - lastEnd <= 4 && lastSide) sd = lastSide;
          else if (i > 0 && J[i - 1][id] && J[i - 1][11]) sd = sideOf(i - 1);
          else if (j < n && J[j][id] && J[j][11]) sd = sideOf(j);
          else {
            let sc = 0;
            for (let k = i; k < j; k++) sc += rel[k]!;
            sd = sc >= 0 ? 1 : -1;
          }
          for (let k = i; k < j; k++) sides[k][id] = sd;
          lastSide = sd;
          lastEnd = j;
          i = j;
        }
      }
      // gomito e polso dalla stessa parte del busto dove lo coprono tutti e due: l'avambraccio non lo attraversa
      for (let k = 0; k < n; k++) {
        const se = sides[k][a.el];
        if (se != null && sides[k][a.wr] != null && sides[k][a.wr] !== se) sides[k][a.wr] = se;
      }
    }
  }
  // Braccio dell'arco verso il bersaglio. Dal video si vede dove stanno spalla, gomito e polso sullo schermo,
  // non quanto vanno verso la camera: se nel video il braccio alzato è disteso, lo è anche in 3D (il polso alla
  // distanza del braccio disteso dalla spalla, dalla parte del bersaglio, il gomito sulla linea e appena piegato
  // verso il davanti). Se nel video è piegato resta com'è (è l'errore vero dell'arciere, che la valutazione vede)
  {
    const a = bowArm;
    // verso il bersaglio sull'intera sequenza (non cambia durante un tiro): linea delle spalle a braccio
    // alzato e linea dei piedi, dalla parte della corda a quella dell'arco
    const ankB = hand === "destro" ? 27 : 28;
    const ankD = hand === "destro" ? 28 : 27;
    let tx = 0;
    let tz = 0;
    for (let i = 0; i < n; i++) {
      const Jf = J[i];
      if (raisedW[i] > 0.5 && Jf[a.sh] && Jf[drawArm.sh]) {
        const d = v3.sub(Jf[a.sh], Jf[drawArm.sh]);
        const l = Math.hypot(d[0], d[2]);
        if (l > 1e-4) {
          tx += d[0] / l;
          tz += d[2] / l;
        }
      }
      if (Jf[ankB] && Jf[ankD]) {
        const d = v3.sub(Jf[ankB], Jf[ankD]);
        const l = Math.hypot(d[0], d[2]);
        if (l > 0.08) {
          tx += (0.5 * d[0]) / l;
          tz += (0.5 * d[2]) / l;
        }
      }
    }
    const tl = Math.hypot(tx, tz);
    // verso la camera o via: solo se il bersaglio non sta quasi nel piano dell'immagine
    const sgnZ = tl > 1e-6 && Math.abs(tz / tl) > 0.12 ? Math.sign(tz) : 0;
    const L = Math.sqrt(a.ua * a.ua + a.fa * a.fa + 2 * a.ua * a.fa * Math.cos((8 * Math.PI) / 180));
    for (let i = 0; i < n; i++) {
      const Jf = J[i];
      const sh = Jf[a.sh];
      const el = Jf[a.el];
      const wr = Jf[a.wr];
      const cf = chestFwd[i];
      if (!sh || !el || !wr || !cf || raisedW[i] <= 0) continue;
      // disteso nel video: angolo del gomito sullo schermo
      const u2: [number, number] = [el[0] - sh[0], el[1] - sh[1]];
      const f2: [number, number] = [wr[0] - el[0], wr[1] - el[1]];
      const l2u = Math.hypot(u2[0], u2[1]);
      const l2f = Math.hypot(f2[0], f2[1]);
      if (l2u < 1e-4 || l2f < 1e-4) continue;
      const ang2 = 180 - (Math.acos(Math.max(-1, Math.min(1, (u2[0] * f2[0] + u2[1] * f2[1]) / (l2u * l2f)))) * 180) / Math.PI;
      // (il punto del gomito del rilevatore sta spesso sul bordo della manica: un braccio disteso esce piegato di
      // 20-40° sullo schermo; sotto i 125° la piega è vera)
      const w = raisedW[i] * clamp01((ang2 - 125) / 15);
      if (w <= 0) continue;
      const d2 = Math.hypot(wr[0] - sh[0], wr[1] - sh[1]);
      const dz = d2 < L ? Math.sqrt(L * L - d2 * d2) : 0;
      const sg = sgnZ || (wr[2] - sh[2] >= 0 ? 1 : -1);
      let zW = sh[2] + sg * dz;
      // La «T» dell'arciere vista dall'alto: la mano dell'arco sta sulla linea di tiro, che passa dal punto
      // d'ancoraggio (la bocca) verso il bersaglio. Quanto il braccio va verso la camera, ricavato solo da
      // quanto sembra corto sullo schermo, sbaglia facilmente di 20°: un braccio più corto del 9% (manica,
      // punto della spalla nella giacca) diventava un braccio girato di 24°, fuori dalla linea delle spalle.
      // Dalla linea di tiro si scosta al più di 8 cm (le varianti vere dell'arciere)
      const tAx = tl > 1e-6 ? tx / tl : 0;
      if (Jf[9] && Jf[10] && Math.abs(tAx) > 0.35) {
        const A = v3.lerp(Jf[9], Jf[10], 0.5);
        const zLine = A[2] + (wr[0] - A[0]) * (tz / tx);
        zW = zLine + Math.max(-0.08, Math.min(0.08, zW - zLine));
      }
      const wrN: V3 = [wr[0], wr[1], zW];
      const D = v3.len(v3.sub(wrN, sh));
      if (D < 1e-4) continue;
      const un = v3.mul(v3.sub(wrN, sh), 1 / D);
      let elN: V3;
      if (D < L * 0.97) {
        // braccio più corto di quello del corpo (il punto del video della spalla o del polso è un poco dentro):
        // resta disteso come nel video, il gomito sulla linea spalla-mano; la lunghezza la sistema il corpo
        const l2 = Math.hypot(el[0] - sh[0], el[1] - sh[1]);
        const t = d2 > 1e-4 ? Math.max(0.25, Math.min(0.75, l2 / d2)) : 0.5;
        elN = [el[0], el[1], sh[2] + (wrN[2] - sh[2]) * t];
      } else {
        const x = Math.min(a.ua, (D * D + a.ua * a.ua - a.fa * a.fa) / (2 * D));
        const rad = Math.sqrt(Math.max(0, a.ua * a.ua - x * x));
        // il gomito sporge dietro e un poco in basso: così l'avambraccio si piega verso il davanti
        const upH: V3 = [0, 1, 0];
        const back = v3.add(v3.mul(cf, -1), v3.mul(upH, -0.4));
        const pb = v3.sub(back, v3.mul(un, v3.dot(back, un)));
        const p = v3.len(pb) > 1e-4 ? v3.norm(pb) : ([0, 0, 0] as V3);
        elN = v3.add(v3.add(sh, v3.mul(un, x)), v3.mul(p, rad));
      }
      Jf[a.el] = v3.add(el, v3.mul(v3.sub(elN, el), w));
      const dzw = (wrN[2] - wr[2]) * w;
      Jf[a.wr] = [wr[0], wr[1], wr[2] + dzw];
      moveHand(Jf, a, dzw);
    }
  }
  dbg?.("bowArm", J);
  // Ancoraggio dell'arciere, sull'intero video: alla bocca (indice all'angolo della bocca) o sotto la bocca
  // (indice sotto il mento). Lo dice dove sta la punta dell'indice quando la mano tocca il viso
  const drawAi = hand === "destro" ? 1 : 0;
  const lowAnchor = (() => {
    const v: number[] = [];
    for (let i = 0; i < n; i++) {
      const Jf = J[i];
      const tip = Jf[drawArm.hb + 8] ?? Jf[drawArm.hand[1]];
      if (contact[drawAi][i] < 0.5 || !tip || !Jf[9] || !Jf[10]) continue;
      v.push(tip[1] - (Jf[9][1] + Jf[10][1]) / 2);
    }
    if (v.length < 3) return false;
    v.sort((x, y) => x - y);
    return v[Math.floor(v.length / 2)] < -0.03;
  })();
  /** dove arriva la corda all'ancoraggio: sotto la bocca (sulle labbra) o sotto il mento */
  const anchorOf = (Jf: Record<number, V3>): V3 => v3.add(v3.lerp(Jf[9], Jf[10], 0.5), [0, lowAnchor ? -0.05 : -0.018, 0]);
  // Mano della corda in trazione: le dita tengono la corda, quindi stanno nel piano verticale della freccia, dalla
  // mano dell'arco al punto d'ancoraggio: la corda viene indietro dritta verso la bocca (o il mento), mai verso
  // l'esterno. Dal video si vede dove sta la mano sullo schermo, non quanto va verso la camera: il rilevatore la
  // portava anche 40 cm davanti al viso (freccia di traverso, arco fuori asse). Si sposta in profondità tutta la
  // mano perché le dita (la cocca) stiano nel piano; il gomito resta sul cerchio delle due lunghezze, il più
  // vicino al punto del video
  /**
   * Profondità del gomito della corda. Sullo schermo il gomito resta dove lo mostra il video (la vista di fronte
   * deve essere fedele: cercarlo sul cerchio delle due lunghezze lo spostava di 10-15 cm rispetto al video); si
   * cerca solo quanto sta davanti o dietro, con braccio e avambraccio il più possibile della loro lunghezza.
   * Le due soluzioni a specchio (davanti / dietro) costavano quasi uguale e il gomito saltava dall'una all'altra:
   * decide soprattutto la profondità della spalla (la «T»: gomito, spalle e freccia in linea), poi il piano della
   * freccia e la vicinanza al gomito del fotogramma prima.
   */
  const drawElbow = (sh: V3, W: V3, el: V3, A: V3, B: V3, prevEl: V3 | null): V3 | null => {
    const a = drawArm;
    const d = v3.sub(B, A);
    const dl = Math.hypot(d[0], d[2]);
    if (dl < 1e-4) return null;
    const nH: V3 = [-d[2] / dl, 0, d[0] / dl];
    const cost = (z: number) => {
      const q: V3 = [el[0], el[1], z];
      const eu = v3.len(v3.sub(q, sh)) - a.ua;
      const ef = v3.len(v3.sub(q, W)) - a.fa;
      const pl = nH[0] * (q[0] - A[0]) + nH[2] * (q[2] - A[2]);
      // il gomito sta all'altezza (in profondità) della spalla, come nella «T» dell'arciere: dal video le due
      // lunghezze spesso non tornano (il gomito sul bordo della manica) e cercandole il gomito finiva 20-25 cm
      // davanti al petto, visto dall'alto storto. Il piano della freccia decide solo fra davanti e dietro
      // Il gomito sul prolungamento della freccia (visto dall'alto, la «T»: gomito, freccia e mano dell'arco in
      // linea): ora che la mano dell'arco sta sulla linea di tiro il piano della freccia è affidabile e decide
      let c = eu * eu + ef * ef + 0.7 * (z - sh[2]) ** 2 + 2.5 * pl * pl;
      if (prevEl) c += 0.5 * (z - prevEl[2]) ** 2;
      return c;
    };
    let bz = el[2];
    let bc = Infinity;
    for (let k = -45; k <= 45; k++) {
      const z = sh[2] + k * 0.01;
      const c = cost(z);
      if (c < bc) {
        bc = c;
        bz = z;
      }
    }
    // al millimetro attorno al migliore (niente scalini di un centimetro tra un fotogramma e l'altro)
    const z0 = bz;
    for (let k = -10; k <= 10; k++) {
      const z = z0 + k * 0.001;
      const c = cost(z);
      if (c < bc) {
        bc = c;
        bz = z;
      }
    }
    return [el[0], el[1], bz];
  };
  {
    const a = drawArm;
    const drawElSet: boolean[] = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      const Jf = J[i];
      const sh = Jf[a.sh];
      const el = Jf[a.el];
      const wr = Jf[a.wr];
      const B = Jf[bowArm.wr];
      if (!sh || !el || !wr || !B || !Jf[9] || !Jf[10] || raisedW[i] <= 0) continue;
      const A = anchorOf(Jf);
      // le dita sulla corda: tra le seconde falangi di indice e medio (la cocca), se la mano si vede
      const Fp: V3 = Jf[a.hb + 6] && Jf[a.hb + 10] ? v3.lerp(Jf[a.hb + 6], Jf[a.hb + 10], 0.5) : (Jf[a.hand[1]] ?? wr);
      const ab: [number, number] = [B[0] - A[0], B[1] - A[1]];
      const l2 = ab[0] * ab[0] + ab[1] * ab[1];
      if (l2 < 0.04) continue;
      const t = ((Fp[0] - A[0]) * ab[0] + (Fp[1] - A[1]) * ab[1]) / l2;
      // fuori dal tratto tra il viso e la mano dell'arco (o lontana dalla linea) la mano non è sulla corda
      const along = clamp01((t + 0.35) / 0.15) * clamp01((0.85 - t) / 0.15);
      const off = Math.abs((Fp[0] - A[0]) * ab[1] - (Fp[1] - A[1]) * ab[0]) / Math.sqrt(l2);
      const near = clamp01((0.2 - off) / 0.08);
      // dove la mano tocca il viso decide il contatto (qui sotto): il piano della freccia vale solo per la mano
      // staccata dal viso (con la mano al viso spingeva il polso 10 cm dietro la faccia, visto dall'alto storto)
      const wd = raisedW[i] * along * near * (1 - contact[drawAi][i]);
      if (wd <= 0) continue;
      // piano verticale della freccia per A e B: la profondità che porta le dita nel piano
      const d = v3.sub(B, A);
      const nH = v3.norm([-d[2], 0, d[0]]);
      if (Math.abs(nH[2]) < 0.25) continue;
      const dz = -(nH[0] * (Fp[0] - A[0]) + nH[2] * (Fp[2] - A[2])) / nH[2];
      const dzw = dz * wd;
      if (Math.abs(dzw) < 1e-4) continue;
      const W: V3 = [wr[0], wr[1], wr[2] + dzw];
      Jf[a.wr] = W;
      moveHand(Jf, a, dzw);
      // gomito sul cerchio delle due lunghezze attorno alla linea spalla-polso (vedi drawElbow)
      const best = drawElbow(sh, W, el, A, B, i > 0 && drawElSet[i - 1] ? J[i - 1][a.el] : null);
      if (!best) continue;
      Jf[a.el] = v3.add(el, v3.mul(v3.sub(best, el), wd));
      drawElSet[i] = true;
    }
  }
  dbg?.("drawArm", J);
  // L'ancoraggio c'è solo dentro un tiro (dall'alzata al rilascio, più tre decimi di secondo in cui si spegne).
  // «La mano tocca il viso» si capisce dalla posizione, e scattava anche quando la mano della corda, scendendo
  // dopo il tiro, passava davanti al collo: per qualche fotogramma il gomito veniva messo come all'ancoraggio
  // e poi lasciato, con un salto di 17-20 cm. Senza tiri riconosciuti vale la posizione, come prima
  const inShot = shotGate(frames);
  const anchorCt = (ai: number, i: number) => contact[ai][i] * (inShot ? inShot[i] : 1);
  // All'ancoraggio la mano tocca il viso (o il collo): la profondità della mano è quella del contatto e il
  // gomito si mette dietro, con l'avambraccio intero (l'omero si adatta di quel poco che serve)
  for (const [ai, a] of arms.entries()) {
    for (let i = 0; i < n; i++) {
      // la mano della corda che tocca il viso sta alla profondità del viso (della bocca): quella del rilevatore
      // a volte la portava davanti al viso, il piano della freccia dietro la faccia
      const ct = anchorCt(ai, i);
      const Jf = J[i];
      const face = a === drawArm && Jf[9] && Jf[10] ? (Jf[9][2] + Jf[10][2]) / 2 + 0.01 : null;
      const zw = face ?? absZ[a.wr][i];
      if (ct <= 0 || zw == null || !Jf[a.el] || !Jf[a.wr]) continue;
      const wz = Jf[a.wr][2] + (zw - Jf[a.wr][2]) * ct;
      const dzw = wz - Jf[a.wr][2];
      Jf[a.wr] = [Jf[a.wr][0], Jf[a.wr][1], wz];
      moveHand(Jf, a, dzw);
      // il gomito della corda: in linea con la freccia e senza salti (drawElbow); quello dell'arco come prima
      const Bw = Jf[bowArm.wr];
      const elD = a === drawArm && Jf[a.sh] && Bw && Jf[9] && Jf[10] ? drawElbow(Jf[a.sh], Jf[a.wr], Jf[a.el], anchorOf(Jf), Bw, i > 0 ? J[i - 1][a.el] ?? null : null) : null;
      if (elD) {
        Jf[a.el] = v3.add(Jf[a.el], v3.mul(v3.sub(elD, Jf[a.el]), ct));
        continue;
      }
      const r = roots(Jf[a.wr], Jf[a.el], a.fa);
      const ez = Math.abs(r[0] - Jf[a.el][2]) < Math.abs(r[1] - Jf[a.el][2]) ? r[0] : r[1];
      Jf[a.el] = [Jf[a.el][0], Jf[a.el][1], Jf[a.el][2] + (ez - Jf[a.el][2]) * ct];
    }
  }
  // Ancoraggio alla bocca con la pinza mediterranea (indice sopra la cocca, medio e anulare sotto): la punta
  // dell'indice tocca l'angolo della bocca dal lato della corda, la corda sta appena fuori dal viso. Se nel
  // video la mano è vicina alla bocca (entro 9 cm) la si porta lì; se è lontana resta dov'è (è un errore
  // vero dell'arciere, che la valutazione deve vedere)
  {
    const ai = hand === "destro" ? 1 : 0;
    const a = arms[ai];
    const cornerId = hand === "destro" ? 10 : 9;
    const otherId = hand === "destro" ? 9 : 10;
    const anchElSet: boolean[] = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      const ct = anchorCt(ai, i);
      const Jf = J[i];
      const tip = Jf[a.hb + 8] ?? Jf[a.hand[1]];
      const mc = Jf[cornerId];
      const mo = Jf[otherId];
      if (ct <= 0 || !tip || !mc || !mo || !Jf[a.wr] || !Jf[a.el]) continue;
      // di lato verso la corda: perpendicolare alla linea di tiro (dalla mano della corda a quella dell'arco)
      const bw = arms[1 - ai];
      const aim = Jf[bw.wr] ? v3.sub(Jf[bw.wr], Jf[a.wr]) : v3.sub(mc, mo);
      const aimH = v3.norm([aim[0], 0, aim[2]]);
      let latN = v3.norm(v3.cross(aimH, [0, 1, 0]));
      if (hand !== "destro") latN = v3.mul(latN, -1);
      // l'angolo della bocca: dal centro della bocca 2,5 cm verso la corda, la punta dell'indice appena fuori.
      // Ancoraggio sotto la bocca: l'indice passa sotto il mento, poco di lato
      const mouthC = v3.lerp(mc, mo, 0.5);
      const target0 = lowAnchor ? v3.add(v3.add(mouthC, v3.mul(latN, 0.014)), [0, -0.048, 0]) : v3.add(mouthC, v3.mul(latN, 0.031));
      // Con il viso di profilo rispetto alla camera l'angolo nascosto della bocca non si vede e i due angoli
      // letti finiscono sul davanti delle labbra: l'angolo vero sta un paio di centimetri più indietro (verso
      // l'orecchio). Senza questo le dita e la corda finivano davanti al naso invece che all'angolo della bocca
      const target = v3.sub(target0, v3.mul(aimH, MOUTH_BACK * Math.abs(aimH[0])));
      const dist = v3.len(v3.sub(target, tip));
      const near = Math.max(0, Math.min(1, (0.09 - dist) / 0.04));
      const w = ct * near;
      if (w <= 0) continue;
      // Quello che tocca il viso è il punto dove le dita agganciano la corda. La mano in presa è disegnata con
      // le sue misure vere dal polso verso la cocca (HOOK_REACH), mentre nel video, vista di scorcio, è più
      // corta: portando al viso la punta dell'indice letta, le dita disegnate e la corda finivano 3-4 cm davanti
      // al naso. Si porta al viso il punto d'aggancio
      const reach = HOOK_REACH * (a.fa / 0.255);
      // in avanti lungo la linea di tiro (in piano); in altezza e di lato vale la punta dell'indice letta
      const along = v3.dot(v3.sub(tip, Jf[a.wr]), aimH);
      // in altezza vale la seconda articolazione dell'indice, che si vede: la punta è nascosta dietro la corda e
      // il modello la mette 1,5-2 cm più in basso (dito steso), e la mano saliva di 3 cm per portarla alla bocca
      const pip = Jf[a.hb + 6];
      const hook0 = v3.add(tip, v3.mul(aimH, reach - along));
      const hook: V3 = pip ? [hook0[0], pip[1] - 0.006, hook0[2]] : hook0;
      let d = v3.sub(target, hook);
      const dl = v3.len(d);
      // un ritocco, non uno spostamento: al più 1,5 cm (prima 9: la mano finiva lontana da dove la mostra il video)
      if (dl > 0.015) d = v3.mul(d, 0.015 / dl);
      const mv = v3.mul(d, w);
      Jf[a.wr] = v3.add(Jf[a.wr], mv);
      for (const f of a.hand) if (Jf[f]) Jf[f] = v3.add(Jf[f], mv);
      for (let k = 0; k < 21; k++) if (Jf[a.hb + k]) Jf[a.hb + k] = v3.add(Jf[a.hb + k], mv);
      // il gomito tiene braccio e avambraccio interi, in linea con la freccia e senza saltare (vedi drawElbow);
      // prima si cercava solo la profondità con l'avambraccio: quando l'avambraccio sullo schermo era già lungo
      // quanto quello vero non c'era soluzione e il gomito saltava avanti e indietro di 5 cm a ogni fotogramma
      const sh = Jf[a.sh];
      const Bw = Jf[bw.wr];
      const el2 = sh && Bw ? drawElbow(sh, Jf[a.wr], Jf[a.el], target, Bw, i > 0 && anchElSet[i - 1] ? J[i - 1][a.el] : null) : null;
      if (el2) {
        Jf[a.el] = v3.add(Jf[a.el], v3.mul(v3.sub(el2, Jf[a.el]), Math.min(1, w * 1.5) * ANCHOR_ELBOW));
        anchElSet[i] = true;
      } else {
        const r = roots(Jf[a.wr], Jf[a.el], a.fa);
        const ez = Math.abs(r[0] - Jf[a.el][2]) < Math.abs(r[1] - Jf[a.el][2]) ? r[0] : r[1];
        Jf[a.el] = [Jf[a.el][0], Jf[a.el][1], ez];
      }
    }
  }
  dbg?.("viterbi", J);
  // fuori da busto e testa; poi la profondità si liscia di nuovo (niente scatti) e si ricontrolla
  {
    // fuori da busto e testa. La spinta non arriva di colpo: comincia qualche fotogramma prima e finisce
    // qualche fotogramma dopo (sempre almeno quanto serve), così un braccio che passa davanti al busto
    // scivola fuori invece di scattare
    const before = J.map((Jf) => arms.map((a) => [Jf[a.el]?.[2] ?? 0, Jf[a.wr]?.[2] ?? 0]));
    for (let i = 0; i < n; i++) if (Object.keys(J[i]).length) keepArmsOut(J[i], cal, sides[i]);
    const R = Math.max(2, Math.round(fs * 0.2));
    for (const [ai, a] of arms.entries()) {
      for (const [slot, id] of [[0, a.el], [1, a.wr]] as const) {
        const d = J.map((Jf, i) => (Jf[id] ? Jf[id][2] - before[i][ai][slot] : 0));
        const pos = d.map((_, i) => {
          let m = 0;
          for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) m = Math.max(m, d[k]);
          return m;
        });
        const neg = d.map((_, i) => {
          let m = 0;
          for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) m = Math.min(m, d[k]);
          return m;
        });
        // media triangolare larga quanto la dilatazione: mai meno della spinta necessaria
        const tri = (v: number[], i: number) => {
          let acc = 0;
          let wsum = 0;
          for (let k = -R; k <= R; k++) {
            const j = i + k;
            if (j < 0 || j >= n) continue;
            const w = R + 1 - Math.abs(k);
            acc += v[j] * w;
            wsum += w;
          }
          return wsum ? acc / wsum : 0;
        };
        for (let i = 0; i < n; i++) {
          const Jf = J[i];
          if (!Jf[id]) continue;
          const D = tri(pos, i) + tri(neg, i);
          const z = before[i][ai][slot] + D;
          const dz = z - Jf[id][2];
          Jf[id] = [Jf[id][0], Jf[id][1], z];
          if (id === a.wr) moveHand(Jf, a, dz);
        }
      }
    }
    dbg?.("collide", J);
  }
  // Gomiti lisci in profondità: la profondità del gomito si sceglie fotogramma per fotogramma e tremava di qualche
  // centimetro anche con la mano ferma all'ancoraggio. Si liscia nel tempo (circa un decimo di secondo) solo la
  // profondità: sullo schermo il gomito resta quello del video. Un salto vero c'è solo al rilascio e lì non si
  // mescola; altrove no (il gomito che scendeva veloce dopo il tiro diventava uno scalino, vedi smoothDepth)
  {
    const sg = Math.max(1, fs * 0.08);
    const releases = inShot ? frames.flatMap((f, i) => (f.armed && !frames[i + 1]?.armed ? [i] : [])) : null;
    for (const a of arms) {
      const Z = smoothDepth(J.map((Jf) => (Jf[a.el] ? Jf[a.el][2] : null)), sg, releases);
      for (let i = 0; i < n; i++) {
        const Jf = J[i];
        const z = Z[i];
        if (z == null || !Jf[a.el]) continue;
        Jf[a.el] = [Jf[a.el][0], Jf[a.el][1], z];
      }
    }
  }
  // Il gomito non si chiude oltre il suo limite (vedi elbow-reach): il polso, con la mano, si allontana dalla
  // spalla in profondità di quel che serve. Il polso è quello che usa il disegno: la base della mano da 21 punti
  {
    const dMin = minReach(UA, FA, 30);
    const R = Math.max(2, Math.round(fs * 0.13));
    for (const a of arms) {
      const wristOf = (Jf: Record<number, V3>) => (Jf[a.hb] && Jf[a.hb + 5] && Jf[a.hb + 17] ? Jf[a.hb] : Jf[a.wr]);
      const front = (i: number) => {
        const Jf = J[i];
        if (!Jf[11] || !Jf[12] || !Jf[23] || !Jf[24]) return 1;
        const up = v3.sub(v3.lerp(Jf[11], Jf[12], 0.5), v3.lerp(Jf[23], Jf[24], 0.5));
        return v3.cross(v3.sub(Jf[11], Jf[12]), up)[2] < 0 ? -1 : 1;
      };
      // due passate: la seconda, senza rampa, solo dove la rampa della prima ha avvicinato un polso che stava dall'altra parte
      for (const spread of [true, false]) {
        const need = reachPushes(J.map((Jf) => { const W = wristOf(Jf); return Jf[a.sh] && W ? { S: Jf[a.sh], W } : null; }), dMin, front);
        const push = spread ? spreadPush(need, R) : need;
        for (let i = 0; i < n; i++) {
          const dz = push[i];
          const Jf = J[i];
          if (!dz || !Jf[a.wr]) continue;
          Jf[a.wr] = [Jf[a.wr][0], Jf[a.wr][1], Jf[a.wr][2] + dz];
          moveHand(Jf, a, dz);
        }
      }
    }
  }
  // Il gomito sul cerchio delle due ossa, scelto sull'intero video (vedi elbow-track): il disegno lo ritrova lì e
  // non salta più fra davanti e dietro. Solo a braccio piegato: quasi teso (dal 90% in su) la piega la decide il
  // disegno da quello che si vede (vedi nearStraightRadius)
  for (const a of arms) {
    const E = trackElbow(J.map((Jf) => {
      const W = Jf[a.hb] && Jf[a.hb + 5] && Jf[a.hb + 17] ? Jf[a.hb] : Jf[a.wr];
      if (!Jf[a.sh] || !Jf[a.el] || !W) return null;
      return v3.len(v3.sub(W, Jf[a.sh])) < 0.9 * (UA + FA) ? { S: Jf[a.sh], E: Jf[a.el], W } : null;
    }), UA, FA, (i, e) => {
      // gli stessi limiti del corpo che usa il disegno (gomito non dentro il busto né oltre il petto, avambraccio
      // non attraverso la testa), con lo stesso peso: così il disegno non ha motivo di scegliere un altro posto
      const Jf = J[i];
      if (!Jf[11] || !Jf[12] || !Jf[23] || !Jf[24]) return 0;
      const T = torsoOf(Jf);
      const W = Jf[a.hb] && Jf[a.hb + 5] && Jf[a.hb + 17] ? Jf[a.hb] : Jf[a.wr];
      return 0.02 * elbowStrain(Jf, T, Jf[a.sh], e, W, a.sh === 11 ? T.lrS : v3.mul(T.lrS, -1));
    });
    // Sfumato verso il 90%: proprio sotto la soglia il cerchio ha ancora 12 cm di raggio e il gomito del braccio
    // dell'arco, quasi teso, scattava di 12 cm in profondità per quattro fotogrammi all'arrivo in ancoraggio
    // (il braccio passava dall'89 al 90% dell'allungo). Sotto l'82% vale tutto il cerchio, al 90% niente
    for (let i = 0; i < n; i++) {
      if (!E[i]) continue;
      const Jf = J[i];
      const W = Jf[a.hb] && Jf[a.hb + 5] && Jf[a.hb + 17] ? Jf[a.hb] : Jf[a.wr];
      const w = clamp01((0.9 - v3.len(v3.sub(W, Jf[a.sh])) / (UA + FA)) / 0.08);
      // sul cerchio per profondità e lato, ma sullo schermo dove lo mostra il video (ossa appena elastiche)
      const ww = w * w * (3 - 2 * w);
      const onRing = v3.lerp(Jf[a.el], E[i]!, ww);
      Jf[a.el] = v3.lerp(onRing, elasticElbow(Jf[a.sh], W, Jf[a.el], onRing, UA, FA), ww);
    }
    // La profondità del gomito letta nel video si ribaltava di 24 cm da un fotogramma all'altro (7 m/s: un
    // gomito non ci arriva), e il braccio girava a caso. Qui la profondità non può cambiare più in fretta di
    // 1,2 m/s; due passate, avanti e indietro, per non restare indietro. Davanti alla camera non cambia nulla
    {
      const lim = 1.2 / fs;
      for (const dir of [1, -1]) {
        for (let k = 1; k < n; k++) {
          const i = dir > 0 ? k : n - 1 - k;
          const j = i - dir;
          const E1 = J[i][a.el];
          const E0 = J[j][a.el];
          if (!E1 || !E0) continue;
          const d = E1[2] - E0[2];
          if (Math.abs(d) > lim) E1[2] = E0[2] + Math.sign(d) * lim;
        }
      }
    }
  }
  dbg?.("final", J);
  // ---- verso del palmo: continuo (una mano non si ribalta in un trentesimo di secondo) e liscio ----
  const palms: { L?: V3; R?: V3 }[] = frames.map(() => ({}));
  for (const [side, wr, ix, pk, hb] of [["L", 15, 19, 17, 33], ["R", 16, 20, 18, 54]] as const) {
    const raw_: (V3 | null)[] = J.map((Jf) => {
      const h = Jf[hb] && Jf[hb + 5] && Jf[hb + 17];
      const W = h ? Jf[hb] : Jf[wr];
      const IX = h ? Jf[hb + 5] : Jf[ix];
      const PK = h ? Jf[hb + 17] : Jf[pk];
      if (!W || !IX || !PK) return null;
      const c = v3.cross(v3.sub(IX, W), v3.sub(PK, W));
      const l = v3.len(c);
      return l > 1e-7 ? v3.mul(c, 1 / l) : null;
    });
    // segno scelto sull'intera sequenza: tenere quello letto costa poco, ribaltarsi da un fotogramma
    // all'altro costa moltissimo
    const cost: [number, number][] = [];
    const from: [number, number][] = [];
    let prevI = -1;
    for (let i = 0; i < n; i++) {
      const v = raw_[i];
      if (!v) {
        cost.push([0, 0]);
        from.push([0, 1]);
        continue;
      }
      if (prevI < 0) {
        cost.push([0, 1]);
        from.push([0, 1]);
      } else {
        const pv = raw_[prevI]!;
        const nc: [number, number] = [0, 0];
        const nf: [number, number] = [0, 1];
        for (let s_ = 0; s_ < 2; s_++) {
          let best = Infinity;
          for (let q = 0; q < 2; q++) {
            const d = v3.dot(v, pv) * (s_ === q ? 1 : -1);
            const val = cost[prevI][q] + (d < 0 ? 30 : 0) + 3 * (1 - d);
            if (val < best) {
              best = val;
              nf[s_] = q;
            }
          }
          nc[s_] = best + (s_ === 1 ? 1 : 0);
        }
        cost.push(nc);
        from.push(nf);
      }
      prevI = i;
    }
    const sign = new Array<number>(n).fill(1);
    {
      let i = n - 1;
      while (i >= 0 && !raw_[i]) i--;
      if (i >= 0) {
        let st = cost[i][0] <= cost[i][1] ? 0 : 1;
        while (i >= 0) {
          if (raw_[i]) {
            sign[i] = st === 0 ? 1 : -1;
            const q = from[i][st];
            st = q;
          }
          i--;
        }
      }
    }
    const cx = new Float64Array(n);
    const cy = new Float64Array(n);
    const cz = new Float64Array(n);
    const w = new Float64Array(n);
    let last: V3 = [0, 0, 1];
    for (let i = 0; i < n; i++) {
      const v = raw_[i];
      if (v) {
        last = v3.mul(v, sign[i]);
        w[i] = 1;
      }
      [cx[i], cy[i], cz[i]] = last;
    }
    const lam = lamFor(2.5, fs);
    const sx = robustSmooth(cx, w, lam, 0.05);
    const sy = robustSmooth(cy, w, lam, 0.05);
    const sz = robustSmooth(cz, w, lam, 0.05);
    for (let i = 0; i < n; i++) {
      if (!raw_[i]) continue;
      const v: V3 = [sx[i], sy[i], sz[i]];
      if (v3.len(v) > 1e-4) palms[i][side] = v3.norm(v);
    }
  }

  // ---- arco: corpo rigido filtrato ----
  // dentro il tiro (dall'alzata al rilascio) l'arciere guarda il bersaglio; 0,3 s prima e dopo si passa piano al
  // video. Senza tiri riconosciuti resta la regola del braccio dell'arco alzato
  const anyArmed = frames.some((f) => f.armed);
  const aimLock: (number | undefined)[] = frames.map((f) => {
    if (!anyArmed) return undefined;
    if (f.armed) return 1;
    let best = 0;
    for (let j = 0; j < n; j++) {
      if (!frames[j].armed) continue;
      const d = Math.abs(frames[j].t - f.t);
      if (d < 0.3) best = Math.max(best, 1 - d / 0.3);
    }
    return best;
  });
  const faceHidden = lms.map((lm) => (lm ? faceBehindArm(lm, aspect) : false));
  // viso coperto: i suoi punti (naso, occhi, orecchie, bocca) si prendono tra quelli di prima e di dopo, rispetto
  // al centro delle spalle (la testa segue il corpo). Tratti fino a 2,5 s; ai bordi del video resta l'ultimo buono
  {
    const ok = (i: number) => i >= 0 && i < n && !faceHidden[i] && J[i][0] && J[i][11] && J[i][12];
    const off = (i: number, k: number): V3 | null => (J[i][k] && J[i][11] && J[i][12] ? v3.sub(J[i][k], v3.lerp(J[i][11], J[i][12], 0.5)) : null);
    let i = 0;
    while (i < n) {
      if (!faceHidden[i]) {
        i++;
        continue;
      }
      let e = i;
      while (e + 1 < n && faceHidden[e + 1]) e++;
      let a = i - 1;
      while (a >= 0 && !ok(a) && i - a < 6) a--;
      let b = e + 1;
      while (b < n && !ok(b) && b - e < 6) b++;
      const hasA = ok(a), hasB = ok(b);
      if ((hasA || hasB) && (frames[e].t - frames[i].t) <= 2.5) {
        for (let j = i; j <= e; j++) {
          if (!J[j][11] || !J[j][12]) continue;
          const mid = v3.lerp(J[j][11], J[j][12], 0.5);
          const t = hasA && hasB ? (j - a) / (b - a) : 0;
          for (let k = 0; k <= 10; k++) {
            const oa = hasA ? off(a, k) : null;
            const ob = hasB ? off(b, k) : null;
            const o = oa && ob ? v3.lerp(oa, ob, t) : (oa ?? ob);
            if (o) J[j][k] = v3.add(mid, o);
          }
        }
      }
      i = e + 1;
    }
  }
  const heads: (V3 | null)[] = new Array(n).fill(null);
  const bows: (BowPose | null)[] = frames.map((f, i) => {
    const lm = lms[i];
    if (!lm || !keep[i] || !Object.keys(J[i]).length) return null;
    try {
      const m = buildModel(lm, aspect, hand, f.gear, cal, null, f.t, { J: J[i], aimLock: aimLock[i] });
      if (m?.headF) heads[i] = m.headF;
      return m?.bowPose ?? null;
    } catch {
      return null;
    }
  });
  // dove guarda la testa, filtrato nel tempo: quando la mano passa davanti al viso i punti del viso saltano e la
  // testa girava di 25° in un fotogramma. Una testa vera si gira in qualche decimo di secondo
  // Con un avambraccio davanti al viso (alzata con la mano della corda alta) naso, occhi e bocca non si vedono:
  // il modello li inventa e la testa sembrava girarsi verso la camera mentre l'arciere guarda il bersaglio. In
  // quei fotogrammi il viso non conta: la testa resta tra come era prima e come è dopo
  const headFs: (V3 | undefined)[] = (() => {
    const out: (V3 | undefined)[] = new Array(n).fill(undefined);
    if (!heads.some(Boolean)) return out;
    const comps = [0, 1, 2].map((c) => {
      const y = new Float64Array(n);
      const w = new Float64Array(n);
      let last = 0;
      for (let i = 0; i < n; i++) {
        const h = heads[i];
        if (h) {
          y[i] = h[c];
          w[i] = faceHidden[i] ? 0 : 1;
          last = y[i];
        } else y[i] = last;
      }
      return robustSmooth(y, w, lamFor(2.5, fs), 0.02);
    });
    for (let i = 0; i < n; i++) {
      if (!heads[i]) continue;
      const v: V3 = [comps[0][i], comps[1][i], comps[2][i]];
      if (v3.len(v) > 0.3) out[i] = v3.norm(v);
    }
    return out;
  })();
  const bowOk = bows.map(Boolean);
  const comp = (get: (b: BowPose) => number, fc: number) => {
    const y = new Float64Array(n);
    const w = new Float64Array(n);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const b = bows[i];
      if (b) {
        y[i] = get(b);
        w[i] = 1;
        last = y[i];
      } else y[i] = last;
    }
    return robustSmooth(y, w, lamFor(fc, fs), 0.02);
  };
  const nx = comp((b) => b.n[0], 1.5);
  const ny = comp((b) => b.n[1], 1.5);
  const nz = comp((b) => b.n[2], 1.5);
  const ux = comp((b) => b.u[0], 2);
  const uy = comp((b) => b.u[1], 2);
  const uz = comp((b) => b.u[2], 2);
  // un arco non cambia lunghezza: dai fotogrammi in cui le punte si vedono davvero (gli altri hanno la lunghezza
  // di riserva). Quando la misura sbaglia di solito è corta (il flettente sparisce davanti a uno sfondo scuro):
  // un po' sopra la mediana
  const okB = bows.filter((b): b is BowPose => Boolean(b));
  const meas = okB.filter((b) => b.meas).map((b) => b.half).sort((a, b) => a - b);
  const halves = okB.map((b) => b.half).sort((a, b) => a - b);
  const half = meas.length >= 8 ? meas[Math.floor(meas.length * 0.6)] : halves.length ? halves[Math.floor(halves.length / 2)] : 0.8;
  // una freccia sola per tutto il video: lunga quanto la trazione più lunga (tolti i salti) più la punta oltre il rest.
  // Senza un tetto basso: se la trazione del modello è più lunga della freccia, la freccia si allungherebbe in tenuta
  const draws = okB.filter((b) => b.nocked && b.draw != null).map((b) => b.draw as number).sort((a, b) => a - b);
  // omero e avambraccio dell'arciere: gli stessi con cui sono state risolte le braccia (vedi armBonesSeen)
  const bones = { ua: UA, fa: FA };
  const arrowLen = draws.length >= 5 ? Math.max(0.66, Math.min(1.1, draws[Math.floor(draws.length * 0.95)] + 0.05)) : undefined;
  // freccia sulla corda: dentro un tiro sempre; fuori solo se lo stato dura (niente sfarfallio)
  const nockRaw = bows.map((b, i) => Boolean(frames[i].armed) || Boolean(b?.nocked));
  const nocked = nockRaw.slice();
  {
    let i = 0;
    while (i < n) {
      let j = i;
      while (j < n && nockRaw[j] === nockRaw[i]) j++;
      // un tratto breve (meno di 0,4 s) prende lo stato dei vicini
      if (frames[Math.min(n - 1, j)].t - frames[i].t < 0.4 && i > 0 && !frames[i].armed) for (let k = i; k < j; k++) nocked[k] = nocked[i - 1];
      i = j;
    }
  }
  return frames.map((_, i) => {
    if (!keep[i] || !Object.keys(J[i]).length || !J[i][11] || !J[i][12]) return null;
    let bow: BowPose | null = null;
    if (bowOk.some(Boolean)) {
      let u = v3.norm([ux[i], uy[i], uz[i]]);
      let nn: V3 = [nx[i], ny[i], nz[i]];
      // asse perpendicolare alla freccia, verso l'alto
      nn = v3.norm(v3.sub(nn, v3.mul(u, v3.dot(nn, u))));
      if (nn[1] < 0) nn = v3.mul(nn, -1);
      if (!Number.isFinite(u[0]) || !Number.isFinite(nn[0])) u = [1, 0, 0];
      bow = { n: nn, u, half, nocked: nocked[i] };
    }
    const lm = lms[i];
    const fr = lm ? imageFrame(lm, aspect, fixes[i]) : null;
    // il fotogramma segue lo spostamento dei piedi a terra: "come il video" resta allineato
    const frame = fr ? { ...fr, yTop: fr.yTop + shiftOf[i], yBot: fr.yBot + shiftOf[i] } : undefined;
    return { J: J[i], bow, palms: palms[i], frame, anchor: lowAnchor ? "mento" : "bocca", arrowLen, bones, headF: headFs[i], aimLock: aimLock[i] };
  });
}
