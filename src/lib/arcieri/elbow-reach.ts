/**
 * Il gomito non si chiude oltre il suo limite. Con omero e avambraccio di lunghezza fissa, l'angolo del gomito lo
 * decide solo la distanza fra spalla e polso: sotto una certa distanza il braccio dovrebbe piegarsi più di quanto
 * un gomito vero può fare (nel corpo disegnato arrivava a 20-21°, dopo il rilascio, quando la mano della corda
 * finisce davanti alla spalla). Sullo schermo spalla e polso sono quelli del video e restano lì; quello che il
 * video non dice è la profondità, ed è lì che il polso si allontana dalla spalla di quel che serve: dalla parte
 * dove sta già, e piano (la spinta comincia qualche fotogramma prima e finisce qualche fotogramma dopo).
 */
type V3 = [number, number, number];

/** la distanza minima fra spalla e polso (m): quella col gomito piegato fino a minDeg (angolo fra omero e avambraccio) */
export function minReach(a: number, b: number, minDeg: number): number {
  return Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * Math.cos((minDeg * Math.PI) / 180)));
}

/**
 * Di quanto spostare il polso in profondità, fotogramma per fotogramma, perché non stia più vicino alla spalla di
 * dMin (0 dove non serve). Un tratto di fotogrammi vicini va tutto dalla stessa parte: quella dove il polso sta di
 * più; se non si capisce (polso nel piano della spalla) decide front: il verso del davanti del petto (+1 o -1).
 */
export function reachPushes(frames: ({ S: V3; W: V3 } | null)[], dMin: number, front: (i: number) => number): number[] {
  const n = frames.length;
  const out: number[] = new Array(n).fill(0);
  /** profondità che manca: distanza dal piano della spalla che serve, se il polso è troppo vicino */
  const depth = (f: { S: V3; W: V3 } | null): number | null => {
    if (!f) return null;
    const flat2 = (f.W[0] - f.S[0]) ** 2 + (f.W[1] - f.S[1]) ** 2;
    const dz = f.W[2] - f.S[2];
    if (flat2 + dz * dz >= dMin * dMin) return null;
    return Math.sqrt(dMin * dMin - flat2);
  };
  let i = 0;
  while (i < n) {
    if (depth(frames[i]) == null) {
      i++;
      continue;
    }
    let j = i;
    let side = 0;
    while (j < n && depth(frames[j]) != null) {
      const f = frames[j]!;
      side += f.W[2] - f.S[2];
      j++;
    }
    const sign = Math.abs(side) > 1e-9 ? Math.sign(side) : front(i) < 0 ? -1 : 1;
    for (let k = i; k < j; k++) {
      const f = frames[k]!;
      out[k] = f.S[2] + sign * depth(f)! - f.W[2];
    }
    i = j;
  }
  return out;
}

/**
 * La spinta che arriva piano: sale in R fotogrammi prima del punto dove serve e scende in R fotogrammi dopo,
 * e non è mai meno di quella che serve. Le spinte verso la camera e quelle via dalla camera restano separate.
 */
export function spreadPush(need: number[], R: number): number[] {
  const n = need.length;
  const r = Math.max(1, R);
  return need.map((_, i) => {
    let pos = 0;
    let neg = 0;
    for (let j = Math.max(0, i - r + 1); j <= Math.min(n - 1, i + r - 1); j++) {
      const v = need[j] * (1 - Math.abs(i - j) / r);
      if (v > pos) pos = v;
      if (v < neg) neg = v;
    }
    return pos + neg || 0;
  });
}

/**
 * La mano può mettersi sulla corda? No se per arrivarci il polso finisce più vicino alla spalla di dMin e più
 * vicino di dov'era: succede quando il rilascio viene riconosciuto in ritardo e la cocca è ancora data «in mano»
 * mentre la mano è già andata indietro. Meglio la mano dove la mostra il video che un gomito chiuso a 18°.
 */
export function seatKeepsReach(S: V3, before: V3, after: V3, dMin: number): boolean {
  const d = (p: V3) => Math.hypot(p[0] - S[0], p[1] - S[1], p[2] - S[2]);
  return d(after) >= dMin || d(after) >= d(before);
}
