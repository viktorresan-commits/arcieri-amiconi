/**
 * Il gomito che non salta. Con omero e avambraccio di lunghezza fissa, data la spalla e il polso il gomito può
 * stare solo su un cerchio attorno alla linea spalla-polso. Il disegno sceglieva il punto del cerchio fotogramma
 * per fotogramma, il più vicino al gomito del video: quando due punti del cerchio sullo schermo cadono quasi
 * nello stesso posto (uno davanti, uno dietro) bastava un niente per passare dall'uno all'altro, e il gomito
 * disegnato saltava anche di 19-34 cm in un trentesimo di secondo. Qui il punto si sceglie sull'intero video:
 * vicino al gomito letto (sullo schermo conta di più della profondità), ma cambiare posto costa, e si paga solo
 * quando il gomito ci va davvero e ci resta.
 */
type V3 = [number, number, number];

const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const add = (p: V3, q: V3): V3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
const mul = (p: V3, k: number): V3 => [p[0] * k, p[1] * k, p[2] * k];
const dot = (p: V3, q: V3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const len = (p: V3) => Math.hypot(p[0], p[1], p[2]);

/** quanti punti del cerchio si provano */
const K = 48;
/** quanto costa spostarsi sul cerchio da un fotogramma all'altro, rispetto a stare lontani dal gomito letto */
const MOVE = 0.5;
/** la profondità del gomito letto conta meno di dove si vede sullo schermo */
const WZ = 0.3;
/** dentro il posto scelto, quanto il gomito resta attaccato a quello del fotogramma prima (toglie il tremolio) */
const SLIDE = 0.2;

/** il gomito per ogni fotogramma, a distanza a dalla spalla e b dal polso; null dove non c'è cerchio (resta com'è) */
export function trackElbow(frames: ({ S: V3; E: V3; W: V3 } | null)[], a: number, b: number, /** quanto è impossibile per il corpo il gomito in E al fotogramma i (0 = va bene), nella stessa misura del disegno */ strain?: (i: number, E: V3) => number): (V3 | null)[] {
  const n = frames.length;
  const rings = frames.map((f, fi) => {
    if (!f) return null;
    const u = sub(f.W, f.S);
    const d = len(u);
    if (d < 1e-4 || d >= a + b - 1e-6 || d <= Math.abs(a - b) + 1e-6) return null;
    const un = mul(u, 1 / d);
    const x = (d * d + a * a - b * b) / (2 * d);
    const r = Math.sqrt(Math.max(0, a * a - x * x));
    const C = add(f.S, mul(un, x));
    // base fissa nello spazio (non segue il gomito letto): i punti di due fotogrammi vicini si corrispondono
    let ref: V3 = Math.abs(un[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    ref = sub(ref, mul(un, dot(ref, un)));
    const p1 = mul(ref, 1 / len(ref));
    const p2 = cross(un, p1);
    const at = (th: number): V3 => add(C, add(mul(p1, r * Math.cos(th)), mul(p2, r * Math.sin(th))));
    const data = (th: number) => {
      const q = sub(at(th), f.E);
      return q[0] * q[0] + q[1] * q[1] + WZ * q[2] * q[2] + (strain ? strain(fi, at(th)) : 0);
    };
    return { at, data };
  });
  const out: (V3 | null)[] = new Array(n).fill(null);
  const angle = (k: number) => (k * 2 * Math.PI) / K;
  // programmazione dinamica sui punti del cerchio, fotogramma dopo fotogramma
  const cost: Float64Array[] = [];
  const from: Int16Array[] = [];
  const idx: number[] = [];
  let prevPts: V3[] | null = null;
  let prevI = -1;
  for (let i = 0; i < n; i++) {
    const ring = rings[i];
    if (!ring) continue;
    const pts = Array.from({ length: K }, (_, k) => ring.at(angle(k)));
    const c = new Float64Array(K);
    const fr = new Int16Array(K).fill(-1);
    for (let k = 0; k < K; k++) {
      let best = 0;
      if (prevPts) {
        // dopo un buco nei fotogrammi spostarsi costa meno
        const w = MOVE / Math.max(1, i - prevI);
        const pc = cost[cost.length - 1];
        best = Infinity;
        for (let q = 0; q < K; q++) {
          const dx = pts[k][0] - prevPts[q][0];
          const dy = pts[k][1] - prevPts[q][1];
          const dz = pts[k][2] - prevPts[q][2];
          const v = pc[q] + w * (dx * dx + dy * dy + dz * dz);
          if (v < best) {
            best = v;
            fr[k] = q;
          }
        }
      }
      c[k] = best + ring.data(angle(k));
    }
    cost.push(c);
    from.push(fr);
    idx.push(i);
    prevPts = pts;
    prevI = i;
  }
  if (!idx.length) return out;
  let k = 0;
  const last = cost[cost.length - 1];
  for (let q = 1; q < K; q++) if (last[q] < last[k]) k = q;
  const pick: number[] = new Array(idx.length);
  for (let s = idx.length - 1; s >= 0; s--) {
    pick[s] = k;
    if (s > 0) k = from[s][k];
  }
  // attorno al punto scelto, quello più vicino al gomito letto senza staccarsi da quello del fotogramma prima
  let prevOut: V3 | null = null;
  let prevAt = -1;
  for (const [s, i] of idx.entries()) {
    const ring = rings[i]!;
    const w = prevOut ? SLIDE / Math.max(1, i - prevAt) : 0;
    const prev = prevOut;
    const f = (th: number) => {
      if (!prev) return ring.data(th);
      const q = sub(ring.at(th), prev);
      return ring.data(th) + w * dot(q, q);
    };
    const step = (2 * Math.PI) / K;
    let lo = angle(pick[s]) - step;
    let hi = angle(pick[s]) + step;
    for (let it = 0; it < 30; it++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (f(m1) < f(m2)) hi = m2;
      else lo = m1;
    }
    const mid = (lo + hi) / 2;
    const th = f(mid) < f(angle(pick[s])) ? mid : angle(pick[s]);
    out[i] = ring.at(th);
    prevOut = out[i];
    prevAt = i;
  }
  return out;
}

/** quanto contano le lunghezze delle ossa rispetto al posto del gomito sullo schermo */
const ELASTIC_LEN = (globalThis as { __elasticLen?: number }).__elasticLen ?? 1.5;
/** quanto la profondità resta quella del punto di partenza (sul cerchio) */
const ELASTIC_Z = 0.15;

/**
 * Gomito dove lo mostra il video, con ossa appena elastiche. Sul cerchio delle due ossa rigide il gomito finiva
 * anche 5-9 cm sopra e avanti a quello del video quando spalla, gomito e polso letti non tornavano con le
 * lunghezze (all'ancoraggio il polso è al viso, e l'avambraccio letto è più lungo di qualche centimetro): il
 * braccio della corda si vedeva troppo alto. Qui si parte dal punto del cerchio (from: profondità e lato giusti,
 * senza salti) e si cerca il punto che sta sullo schermo dove è il gomito letto (read) e tiene le due lunghezze
 * quanto può: di solito le ossa cambiano del 3-8%, che non si vede, invece di spostare il gomito, che si vede.
 */
export function elasticElbow(S: V3, W: V3, read: V3, from: V3, a: number, b: number): V3 {
  let E: V3 = [from[0], from[1], from[2]];
  const step = 1 / (2 + 4 * ELASTIC_LEN);
  for (let it = 0; it < 80; it++) {
    const g: V3 = [2 * (E[0] - read[0]), 2 * (E[1] - read[1]), 2 * ELASTIC_Z * (E[2] - from[2])];
    for (const [P, L] of [[S, a], [W, b]] as const) {
      const v = sub(E, P);
      const l = len(v);
      if (l < 1e-6) continue;
      const k = (2 * ELASTIC_LEN * (l - L)) / l;
      g[0] += k * v[0];
      g[1] += k * v[1];
      g[2] += k * v[2];
    }
    E = [E[0] - step * g[0], E[1] - step * g[1], E[2] - step * g[2]];
  }
  // mai oltre il 12% di differenza su un osso: oltre, il video non è credibile e vale il cerchio
  const ra = len(sub(E, S)) / a;
  const rb = len(sub(E, W)) / b;
  const worst = Math.max(Math.abs(ra - 1), Math.abs(rb - 1));
  if (worst > 0.12) {
    const t = 0.12 / worst;
    E = [from[0] + (E[0] - from[0]) * t, from[1] + (E[1] - from[1]) * t, from[2] + (E[2] - from[2]) * t];
  }
  return E;
}
