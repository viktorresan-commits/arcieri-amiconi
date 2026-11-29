/**
 * Lettura nel telefono del cartellino di gara 3D scritto a mano (modulo FITAST: per ogni arciere le colonne
 * P, T1, T2, T3, TOT, PROG, S e 20 righe). Niente servizi esterni: l'arciere mette i quattro angoli sulla
 * sua colonna, la foto si raddrizza, le righe del modulo si ritrovano, e ogni casella T1..T3 diventa
 * 8 (vitale), 5 (corpo) o 0 («/», «0» o vuota), con quanto se ne è sicuri.
 * Poi il totale del portale FITAST, se c'è, fa scegliere la lettura più probabile che lo rispetta.
 */
export type V2 = [number, number];
/** angoli nell'ordine: in alto a sinistra, in alto a destra, in basso a destra, in basso a sinistra */
export type Quad = [V2, V2, V2, V2];
/** scuro 0..1 (1 = inchiostro) */
export type Gray = { w: number; h: number; d: Float32Array };
export type ArrowValue = 0 | 5 | 8;
export const VALUES: ArrowValue[] = [0, 5, 8];
export type CellRead = { v: ArrowValue; p: [number, number, number]; ink: number };
export type BlockRead = { rows: CellRead[][]; xs: number[]; ys: number[]; rect: Gray; /** i numeri stampati nella colonna P */ lanes: (Glyph | null)[] };

/** confini delle colonne P | T1 | T2 | T3 | TOT | PROG | S del modulo (frazioni della larghezza) */
export const COLS = [0, 0.107, 0.235, 0.363, 0.494, 0.662, 0.896, 1];
export const ROWS = 20;

export function toGray(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Gray {
  const d = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) {
    // l'inchiostro blu è scuro quanto il nero se si guarda il canale più scuro (rosso e verde)
    const lum = 0.36 * rgba[j] + 0.5 * rgba[j + 1] + 0.14 * rgba[j + 2];
    d[i] = 1 - lum / 255;
  }
  return { w, h, d };
}

/** matrice 3x3 che porta il quadrato unitario (0,0)(1,0)(1,1)(0,1) sul quadrilatero */
function squareToQuad(q: Quad): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** punto del quadrilatero per le coordinate (u, v) 0..1 della colonna raddrizzata */
export function quadPoint(q: Quad, u: number, v: number): V2 {
  const m = squareToQuad(q);
  const z = m[6] * u + m[7] * v + m[8];
  return [(m[0] * u + m[1] * v + m[2]) / z, (m[3] * u + m[4] * v + m[5]) / z];
}

/** la colonna dell'arciere raddrizzata (W x H), con lo sfondo pareggiato (ombre e carta non uniformi) */
export function warp(g: Gray, q: Quad, W: number, H: number): Gray {
  const m = squareToQuad(q);
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const z = m[6] * u + m[7] * v + m[8];
      const px = (m[0] * u + m[1] * v + m[2]) / z - 0.5;
      const py = (m[3] * u + m[4] * v + m[5]) / z - 0.5;
      const ix = Math.floor(px), iy = Math.floor(py);
      if (ix < 0 || iy < 0 || ix >= g.w - 1 || iy >= g.h - 1) continue;
      const fx = px - ix, fy = py - iy;
      const o = iy * g.w + ix;
      d[y * W + x] = (g.d[o] * (1 - fx) + g.d[o + 1] * fx) * (1 - fy) + (g.d[o + g.w] * (1 - fx) + g.d[o + g.w + 1] * fx) * fy;
    }
  }
  return flatten({ w: W, h: H, d });
}

/** toglie il fondo: ogni punto meno il fondo carta del suo intorno (il 30° percentile dei più chiari) */
function flatten(g: Gray): Gray {
  const { w, h, d } = g;
  const R = Math.max(6, Math.round(Math.min(w, h) / 40));
  // fondo: minimo dello scuro su finestre grandi, poi sfocato (veloce: per blocchi)
  const bw = Math.ceil(w / R), bh = Math.ceil(h / R);
  const bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++) {
      const vals: number[] = [];
      for (let y = by * R; y < Math.min(h, (by + 1) * R); y += 2) for (let x = bx * R; x < Math.min(w, (bx + 1) * R); x += 2) vals.push(d[y * w + x]);
      vals.sort((a, b) => a - b);
      bg[by * bw + bx] = vals.length ? vals[Math.floor(vals.length * 0.3)] : 0;
    }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1.001, Math.max(0, x / R - 0.5)), fy = Math.min(bh - 1.001, Math.max(0, y / R - 0.5));
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const ax = fx - ix, ay = fy - iy;
      const b = (bg[iy * bw + ix] * (1 - ax) + bg[iy * bw + Math.min(bw - 1, ix + 1)] * ax) * (1 - ay) + (bg[Math.min(bh - 1, iy + 1) * bw + ix] * (1 - ax) + bg[Math.min(bh - 1, iy + 1) * bw + Math.min(bw - 1, ix + 1)] * ax) * ay;
      out[y * w + x] = Math.max(0, Math.min(1, (d[y * w + x] - b) / Math.max(0.25, 1 - b)));
    }
  return { w, h, d: out };
}

/** righe e colonne del modulo nella foto raddrizzata: le linee stampate attraversano tutte le righe */
export function gridLines(r: Gray): { xs: number[]; ys: number[] } {
  const { w, h, d } = r;
  const colP = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = 0; y < h; y++) s += d[y * w + x] > 0.35 ? 1 : 0;
    colP[x] = s / h;
  }
  const near = (prof: Float32Array, at: number, rad: number) => {
    let best = at, bv = -1;
    for (let x = Math.max(0, Math.round(at - rad)); x <= Math.min(prof.length - 1, Math.round(at + rad)); x++) {
      // vicino a dove se l'aspetta, a parità di forza
      const v = prof[x] - Math.abs(x - at) / (rad * 8);
      if (v > bv) { bv = v; best = x; }
    }
    return best;
  };
  const xs = COLS.map((f, i) => (i === 0 || i === COLS.length - 1 ? f * w : near(colP, f * w, w * 0.035)));
  // righe: profilo solo sulle colonne T1..T3 e TOT (P e PROG hanno numeri più lunghi)
  const x0 = Math.round(xs[1]), x1 = Math.round(xs[5]);
  const rowP = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = x0; x < x1; x++) s += d[y * w + x] > 0.35 ? 1 : 0;
    rowP[y] = s / Math.max(1, x1 - x0);
  }
  const step = h / ROWS;
  const ys: number[] = [0];
  for (let i = 1; i < ROWS; i++) ys.push(near(rowP, i * step, step * 0.28));
  ys.push(h);
  return { xs, ys };
}

type Mask = { w: number; h: number; m: Uint8Array };

/**
 * Inchiostro della casella. Le cifre scritte grandi escono dalla casella: si guarda una finestra più larga,
 * si tolgono le linee del modulo sui bordi e si tengono solo i tratti che stanno soprattutto dentro la casella
 * (quelli delle caselle vicine restano fuori).
 */
function cellInk(r: Gray, x0: number, y0: number, x1: number, y1: number): Mask & { cx0: number; cy0: number; cx1: number; cy1: number } {
  const cw = x1 - x0, ch = y1 - y0;
  const ax = Math.max(0, Math.round(x0 - cw * 0.22)), bx = Math.min(r.w, Math.round(x1 + cw * 0.22));
  const ay = Math.max(0, Math.round(y0 - ch * 0.3)), by = Math.min(r.h, Math.round(y1 + ch * 0.3));
  const w = Math.max(1, bx - ax), h = Math.max(1, by - ay);
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = r.d[(ay + y) * r.w + ax + x] > 0.33 ? 1 : 0;
  // linee del modulo: bande sottili sui bordi della casella, dove quasi tutta la riga (o colonna) è scura
  const band = Math.max(2, Math.round(Math.min(cw, ch) * 0.07));
  for (const ly of [y0, y1]) {
    for (let y = Math.round(ly - band - ay); y <= Math.round(ly + band - ay); y++) {
      if (y < 0 || y >= h) continue;
      let sum = 0;
      for (let x = 0; x < w; x++) sum += m[y * w + x];
      if (sum > w * 0.55) for (let x = 0; x < w; x++) m[y * w + x] = 0;
    }
  }
  for (const lx of [x0, x1]) {
    for (let x = Math.round(lx - band - ax); x <= Math.round(lx + band - ax); x++) {
      if (x < 0 || x >= w) continue;
      let sum = 0;
      for (let y = 0; y < h; y++) sum += m[y * w + x];
      if (sum > h * 0.55) for (let y = 0; y < h; y++) m[y * w + x] = 0;
    }
  }
  const cx0 = x0 - ax, cy0 = y0 - ay, cx1 = x1 - ax, cy1 = y1 - ay;
  // componenti: si tengono quelle con la maggior parte dei punti dentro la casella
  const lab = new Int32Array(w * h).fill(-1);
  const keep: boolean[] = [];
  const stack: number[] = [];
  let big = 0;
  const sizes: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!m[i] || lab[i] >= 0) continue;
    const id = keep.length;
    let n = 0, inside = 0;
    stack.push(i);
    lab[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w, py = (p - px) / w;
      n++;
      if (px >= cx0 && px <= cx1 && py >= cy0 && py <= cy1) inside++;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const qx = px + dx, qy = py + dy;
          if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
          const q = qy * w + qx;
          if (m[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
        }
    }
    keep.push(inside / n > 0.5);
    sizes.push(inside);
    if (inside / n > 0.5) big = Math.max(big, n);
  }
  for (let i = 0; i < w * h; i++) if (m[i] && (!keep[lab[i]] || sizes[lab[i]] < Math.max(6, big * 0.1))) m[i] = 0;
  return { w, h, m, cx0, cy0, cx1, cy1 };
}

/** buchi chiusi dall'inchiostro (anelli dell'8 e dello 0): area e altezza, rispetto all'ingombro */
function holes(k: Mask, bb: { x0: number; y0: number; x1: number; y1: number }) {
  const { w, m } = k;
  const W = bb.x1 - bb.x0 + 3, H = bb.y1 - bb.y0 + 3;
  const bgm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sx = bb.x0 + x - 1, sy = bb.y0 + y - 1;
      const inside = sx >= bb.x0 && sx <= bb.x1 && sy >= bb.y0 && sy <= bb.y1;
      bgm[y * W + x] = inside && m[sy * w + sx] ? 0 : 1;
    }
  const lab = new Int32Array(W * H).fill(-1);
  const out: { area: number; cy: number }[] = [];
  const stack: number[] = [];
  let id = 0;
  for (let i = 0; i < W * H; i++) {
    if (!bgm[i] || lab[i] >= 0) continue;
    let n = 0, sy = 0, touches = false;
    stack.push(i);
    lab[i] = id;
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % W, py = (p - px) / W;
      n++;
      sy += py;
      if (px === 0 || py === 0 || px === W - 1 || py === H - 1) touches = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const qx = px + dx, qy = py + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const q = qy * W + qx;
        if (bgm[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
      }
    }
    if (!touches) out.push({ area: n / ((W - 2) * (H - 2)), cy: (sy / n - 1) / Math.max(1, H - 3) });
    id++;
  }
  return out.filter((x) => x.area > 0.015);
}

/** misure di una casella per il classificatore (null = vuota) */
export function cellFeatures(r: Gray, x0: number, y0: number, x1: number, y1: number): { ink: number; f: number[] | null } {
  const k = cellInk(r, x0, y0, x1, y1);
  const { w, h, m } = k;
  let n = 0, sx = 0, sy = 0;
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (m[y * w + x]) {
        n++; sx += x; sy += y;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
  const cellW = k.cx1 - k.cx0, cellH = k.cy1 - k.cy0;
  const ink = n / Math.max(1, cellW * cellH);
  if (ink < 0.015 || bx1 < 0) return { ink, f: null };
  const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
  const mx = sx / n, my = sy / n;
  let cxx = 0, cyy = 0, cxy = 0;
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (m[y * w + x]) { cxx += (x - mx) ** 2; cyy += (y - my) ** 2; cxy += (x - mx) * (y - my); }
  cxx /= n; cyy /= n; cxy /= n;
  const tr = cxx + cyy, det = cxx * cyy - cxy * cxy;
  const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l2 = Math.max(1e-6, tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det)));
  const elong = Math.min(8, Math.sqrt(l1 / l2));
  // inclinazione dell'asse principale: «/» sale verso destra
  const slant = l1 > l2 * 1.5 ? (cxy < 0 ? 1 : -1) * Math.min(1, Math.abs(cxy) / Math.sqrt(cxx * cyy + 1e-9)) : 0;
  const fill = n / (bw * bh);
  const band = (t0: number, t1: number) => {
    let rows = 0, runs = 0, both = 0;
    for (let y = by0; y <= by1; y++) {
      const t = (y - by0) / bh;
      if (t < t0 || t > t1) continue;
      let c = 0, prev = 0, left = 0, right = 0;
      for (let x = bx0; x <= bx1; x++) {
        const v = m[y * w + x];
        if (v && !prev) c++;
        prev = v;
        if (v && x < bx0 + bw * 0.36) left = 1;
        if (v && x > bx1 - bw * 0.36) right = 1;
      }
      if (!c) continue;
      rows++;
      runs += c;
      both += left && right && c >= 2 ? 1 : 0;
    }
    return [Math.min(3, runs / Math.max(1, rows)) / 2, both / Math.max(1, rows)];
  };
  const hs = holes(k, { x0: bx0, y0: by0, x1: bx1, y1: by1 });
  const hMax = hs.reduce((a, x) => (x.area > a.area ? x : a), { area: 0, cy: 0.5 });
  // immagine 10x10 della cifra, nel suo quadrato (proporzioni tenute)
  const G = 10;
  const side = Math.max(bw, bh);
  const ox = bx0 - (side - bw) / 2, oy = by0 - (side - bh) / 2;
  const img = new Array(G * G).fill(0);
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++)
      if (m[y * w + x]) {
        const gx = Math.min(G - 1, Math.floor(((x - ox) / side) * G)), gy = Math.min(G - 1, Math.floor(((y - oy) / side) * G));
        img[gy * G + gx] += 1;
      }
  const cellPx = (side / G) ** 2;
  for (let i = 0; i < img.length; i++) img[i] = Math.min(1, img[i] / cellPx);
  const f = [
    ...img,
    elong / 4, slant, fill, Math.min(2, hs.length) / 2, hMax.area, hMax.cy,
    ...band(0.16, 0.42), ...band(0.43, 0.57), ...band(0.58, 0.84),
    Math.min(3, bw / bh) / 2, Math.min(1, bh / cellH), Math.min(1, bw / cellW), Math.min(0.6, ink) * 2,
  ];
  return { ink, f };
}

/** una casella: 8, 5 o 0, con le probabilità (somma 1) */
export function readCell(r: Gray, x0: number, y0: number, x1: number, y1: number): CellRead {
  const { ink, f } = cellFeatures(r, x0, y0, x1, y1);
  if (!f) return { v: 0, p: [0.96, 0.02, 0.02], ink };
  const p = classify(f);
  const best = p[0] >= p[1] && p[0] >= p[2] ? 0 : p[1] >= p[2] ? 1 : 2;
  return { v: VALUES[best], p, ink };
}

/** regressione logistica a tre classi (0, 5, 8) addestrata su cartellini veri */
export function classify(f: number[], W: number[][] = WEIGHTS): [number, number, number] {
  const z = W.map((row) => row.reduce((s, wv, i) => s + wv * (i < f.length ? f[i] : 1), 0));
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const t = e[0] + e[1] + e[2];
  return [e[0] / t, e[1] / t, e[2] / t];
}

// pesi (classe 0, 5, 8; l'ultimo è il termine costante), da 7 colonne di cartellini veri trascritti a mano
// (tre scritture diverse; le frecce fuori come «/», «0» piccolo o «0» grande e tondo, che prima si leggeva 8):
// vedi scripts/cartellini/addestra.ts
export let WEIGHTS: number[][] = [[0.0292,-0.0084,-0.0966,-0.0637,-0.068,-0.0256,-0.0095,-0.1738,-0.1217,-0.017,-0.0399,-0.1513,-0.1689,-0.1366,-0.2027,-0.3002,-0.1497,0.0417,0.0362,-0.1314,-0.0411,-0.2652,-0.3198,-0.1357,-0.2755,-0.2313,-0.206,0.0686,0.1745,-0.0713,-0.1356,-0.3101,-0.1607,-0.2884,-0.2088,-0.2352,-0.1468,0.1553,0.383,0.1829,-0.1649,-0.1225,-0.105,-0.4058,-0.2435,-0.2287,-0.2573,-0.0291,0.2325,0.1734,0.0697,0.1033,-0.0967,-0.214,-0.2599,-0.3049,-0.2839,-0.0595,0.0581,-0.1282,0.3153,0.3215,0.1798,0.0411,-0.2872,-0.1861,-0.1773,-0.0126,-0.0762,-0.2323,0.0112,0.342,0.1868,-0.031,-0.2064,-0.365,-0.1084,-0.0192,-0.1576,-0.2039,-0.069,0.138,0.1274,0.1252,-0.0448,-0.0926,0.0441,-0.0301,-0.1547,-0.1021,0.0799,0.0362,-0.0627,0.0691,0.0563,0.0587,-0.045,-0.0935,-0.0979,-0.0474,0.4796,0.3783,-0.1199,-0.25,0.1745,-0.0912,-0.1395,-0.1065,0.2101,0.2414,-0.2647,0.0618,-0.0113,-0.2951,-0.1974,-0.3784,1.8976],[-0.0248,-0.0196,0.007,0.1145,0.1258,0.1037,0.0105,-0.0009,0.144,0.1395,-0.0965,-0.1096,0.0424,0.1398,0.1451,0.2801,0.1828,-0.2155,-0.0543,0.202,0.1198,0.1642,0.3575,0.2231,0.179,0.1754,-0.0193,-0.1639,-0.1545,0.152,0.1781,0.3475,0.303,0.1681,0.1996,0.0949,-0.0612,-0.2508,-0.39,-0.0859,0.2521,0.2251,0.2099,0.2096,0.0387,-0.0434,-0.0516,-0.1454,-0.2688,-0.0614,-0.0938,-0.1847,0.0311,0.0464,-0.0009,0.0198,0.0887,0.2256,0.0516,0.1425,-0.3836,-0.4184,-0.4128,-0.2591,0.0048,0.0138,0.225,0.322,0.1911,0.1841,-0.0421,-0.188,-0.2662,0.0216,0.0513,0.3167,0.2693,0.2368,0.16,0.2336,0.1526,-0.0675,-0.1824,-0.0818,-0.0873,0.0661,-0.0145,0.0832,0.0333,0.0789,0.011,-0.0149,-0.0498,-0.1226,-0.1821,-0.2139,-0.0846,0.0368,0.0122,-0.0081,-0.2283,-0.3177,0.0274,-0.7484,-0.134,-0.1343,-0.413,-0.0685,-0.2955,-0.1067,-0.2487,-0.2115,0.097,0.0713,0.1658,0.1543,0.6991],[-0.0044,0.028,0.0896,-0.0508,-0.0578,-0.0781,-0.001,0.1747,-0.0223,-0.1224,0.1364,0.2609,0.1266,-0.0031,0.0575,0.0202,-0.0331,0.1738,0.0181,-0.0707,-0.0787,0.1011,-0.0377,-0.0873,0.0965,0.056,0.2253,0.0954,-0.0201,-0.0807,-0.0425,-0.0374,-0.1423,0.1202,0.0092,0.1403,0.208,0.0955,0.007,-0.097,-0.0872,-0.1026,-0.1049,0.1962,0.2048,0.2721,0.3089,0.1745,0.0363,-0.1121,0.024,0.0814,0.0656,0.1676,0.2608,0.2851,0.1952,-0.1661,-0.1096,-0.0143,0.0683,0.0968,0.233,0.2179,0.2823,0.1723,-0.0477,-0.3094,-0.115,0.0481,0.0309,-0.154,0.0794,0.0093,0.1551,0.0483,-0.1609,-0.2176,-0.0024,-0.0297,-0.0836,-0.0705,0.055,-0.0435,0.1321,0.0265,-0.0296,-0.0531,0.1214,0.0232,-0.0909,-0.0213,0.1125,0.0535,0.1259,0.1552,0.1295,0.0568,0.0857,0.0555,-0.2513,-0.0605,0.0925,0.9984,-0.0405,0.2254,0.5525,0.1751,0.0854,-0.1347,0.5134,0.1496,-0.0857,0.2237,0.0316,0.224,-2.5967]];
export function setWeights(w: number[][]) {
  WEIGHTS = w;
}

/**
 * La colonna S (gli spot della riga, cioè gli 8), quando chi scrive la usa: una riga con la S vuota non ha
 * 8, una con la S scritta ne ha almeno uno. Conta solo se la colonna è netta: diverse righe senza
 * inchiostro e le altre scritte bene (se la S non si usa, o è sporca di scritte vicine, non dice niente).
 */
export function spotRows(rect: Gray, xs: number[], ys: number[]): (boolean | null)[] | null {
  const ink = Array.from({ length: ROWS }, (_, i) => cellFeatures(rect, xs[6], ys[i], xs[7], ys[i + 1]).ink);
  const low = ink.filter((v) => v < 0.045).length;
  const high = ink.filter((v) => v > 0.07).length;
  if (low < 3 || high < 1 || low + high < ROWS - 2) return null;
  return ink.map((v) => (v < 0.045 ? false : v > 0.07 ? true : null));
}

/** la S nella lettura: niente 8 dove è vuota; dove è scritta, l'8 più probabile se non ce n'era nessuno */
export function applySpots(rows: CellRead[][], spots: (boolean | null)[]): CellRead[][] {
  const norm = (p: number[]): [number, number, number] => {
    const t = p[0] + p[1] + p[2] || 1;
    return [p[0] / t, p[1] / t, p[2] / t];
  };
  const pick = (c: CellRead, p: [number, number, number]): CellRead => {
    const best = p[0] >= p[1] && p[0] >= p[2] ? 0 : p[1] >= p[2] ? 1 : 2;
    return { ...c, p, v: VALUES[best] };
  };
  return rows.map((row, i) => {
    const s = spots[i];
    if (s === false) return row.map((c) => pick(c, norm([c.p[0], c.p[1], c.p[2] * 0.02])));
    if (s === true && !row.some((c) => c.v === 8)) {
      const k = row.reduce((b, c, j) => (c.p[2] > row[b].p[2] ? j : b), 0);
      if (row[k].p[2] < 0.08) return row;
      return row.map((c, j) => (j === k ? pick(c, norm([c.p[0], c.p[1], c.p[2] * 8])) : c));
    }
    return row;
  });
}

/** la sagoma di un numero in una casella: quanto inchiostro in ogni quadretto del suo ingombro, e larghezza/altezza */
export type Glyph = { g: Float32Array; aspect: number };
const GH = 10, GW = 14;

/** sagoma da una maschera qualunque (casella della foto o numero disegnato nel telefono); null se vuota */
export function glyphFrom(w: number, h: number, on: (x: number, y: number) => boolean): Glyph | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (on(x, y)) {
        n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
  if (n < 8 || x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const g = new Float32Array(GH * GW);
  const cnt = new Float32Array(GH * GW);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const k = Math.min(GH - 1, Math.floor(((y - y0) / bh) * GH)) * GW + Math.min(GW - 1, Math.floor(((x - x0) / bw) * GW));
      cnt[k]++;
      if (on(x, y)) g[k]++;
    }
  for (let k = 0; k < g.length; k++) g[k] = cnt[k] ? g[k] / cnt[k] : 0;
  return { g, aspect: bw / bh };
}

/** la sagoma del numero di piazzola stampato nella casella P di una riga */
export function laneGlyph(rect: Gray, xs: number[], ys: number[], i: number): Glyph | null {
  const k = cellInk(rect, xs[0], ys[i], xs[1], ys[i + 1]);
  return glyphFrom(k.w, k.h, (x, y) => k.m[y * k.w + x] === 1);
}

const glyphCost = (a: Glyph, b: Glyph) => {
  let d = 0;
  for (let k = 0; k < a.g.length; k++) d += (a.g[k] - b.g[k]) ** 2;
  return d / a.g.length + 0.15 * Math.log(a.aspect / b.aspect) ** 2;
};

/**
 * La piazzola di partenza dai numeri stampati nella colonna P: le righe vanno in fila (14, 15 … 20, 1 … 13),
 * quindi vince la partenza la cui fila di numeri somiglia di più, riga per riga, ai numeri disegnati nel
 * telefono. `sure` quando la seconda partenza possibile è nettamente peggiore.
 */
export function startFromGlyphs(glyphs: (Glyph | null)[], templates: Map<number, Glyph>): { start: number; sure: boolean } | null {
  const seen = glyphs.filter(Boolean).length;
  if (seen < 8 || templates.size < ROWS) return null;
  const costs: { s: number; c: number }[] = [];
  for (let s = 1; s <= ROWS; s++) {
    const order = laneOrder(s);
    let c = 0;
    glyphs.forEach((gl, i) => {
      const t = templates.get(order[i]);
      if (gl && t) c += glyphCost(gl, t);
    });
    costs.push({ s, c: c / seen });
  }
  costs.sort((a, b) => a.c - b.c);
  const [best, next] = costs;
  // su cartellini veri: le partenze giuste staccano la seconda di 0,04 e oltre, quelle sbagliate (numeri
  // minuscoli in foto piccole) di 0,012 al massimo
  return { start: best.s, sure: next.c - best.c > 0.03 };
}

/** legge la colonna di un arciere: 20 righe x T1..T3 */
export function readBlock(g: Gray, q: Quad): BlockRead {
  // risoluzione della colonna raddrizzata: circa 60 punti per casella T
  const W = 480, H = 20 * 46;
  const rect = warp(g, q, W, H);
  const { xs, ys } = gridLines(rect);
  let rows: CellRead[][] = [];
  for (let i = 0; i < ROWS; i++) {
    const cells: CellRead[] = [];
    for (let c = 1; c <= 3; c++) cells.push(readCell(rect, xs[c], ys[i], xs[c + 1], ys[i + 1]));
    rows.push(cells);
  }
  const spots = spotRows(rect, xs, ys);
  if (spots) rows = applySpots(rows, spots);
  const lanes = Array.from({ length: ROWS }, (_, i) => laneGlyph(rect, xs, ys, i));
  return { rows, xs, ys, rect, lanes };
}

/**
 * La lettura più probabile che dà proprio quel totale (dal portale FITAST): si sceglie una casella alla
 * volta tenendo la somma, e vince la combinazione con la probabilità più alta. null se impossibile.
 */
export function fitTotal(rows: CellRead[][], total: number): ArrowValue[][] | null {
  const cells = rows.flat();
  const maxT = cells.length * 8;
  if (total < 0 || total > maxT || total % 1) return null;
  const NEG = -1e9;
  // best[s] = log-probabilità migliore per somma s; scelte per ricostruire
  let best = new Float64Array(maxT + 1).fill(NEG);
  best[0] = 0;
  const choice: Int8Array[] = [];
  for (const c of cells) {
    const next = new Float64Array(maxT + 1).fill(NEG);
    const ch = new Int8Array(maxT + 1).fill(-1);
    for (let s = 0; s <= maxT; s++) {
      if (best[s] <= NEG / 2) continue;
      for (let k = 0; k < 3; k++) {
        const t = s + VALUES[k];
        if (t > maxT) continue;
        const v = best[s] + Math.log(Math.max(1e-4, c.p[k]));
        if (v > next[t]) { next[t] = v; ch[t] = k; }
      }
    }
    choice.push(ch);
    best = next;
  }
  if (best[total] <= NEG / 2) return null;
  const vals: ArrowValue[] = new Array(cells.length);
  let s = total;
  for (let i = cells.length - 1; i >= 0; i--) {
    const k = choice[i][s];
    if (k < 0) return null;
    vals[i] = VALUES[k];
    s -= VALUES[k];
  }
  const out: ArrowValue[][] = [];
  for (let i = 0; i < rows.length; i++) out.push(vals.slice(i * 3, i * 3 + 3));
  return out;
}

/** ordine delle piazzole partendo da quella del gruppo: 11, 12, … 20, 1, … 10 */
export function laneOrder(start: number, n = ROWS) {
  const s = Math.max(1, Math.min(n, Math.round(start) || 1));
  return Array.from({ length: n }, (_, i) => ((s - 1 + i) % n) + 1);
}
