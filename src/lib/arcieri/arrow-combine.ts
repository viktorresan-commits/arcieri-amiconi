/**
 * Lettura classica (aste seguite fino alla punta) controllata dal riconoscitore addestrato: un'asta resta se
 * il riconoscitore vede una punta lì vicino, e un punto di cui il riconoscitore è sicuro si aggiunge se non
 * c'è già un'asta. Coordinate faccia (raggio 1). Nessun import: si prova con node.
 */
export type CombineHit = { nx: number; ny: number; kind: "asta" | "foro" | "modello" };
export type Peak = { nx: number; ny: number; conf: number };

/** stessa freccia se le punte sono più vicine di così (raggi faccia) */
export const SAME_ARROW = 0.09;
export const MAX_ARROWS = 12;
/** soglie del riconoscitore: un'asta resta se il calore alla punta è almeno keep; un punto nuovo entra da add */
export const MODEL_THR = { keep: 0.2, add: 0.5 };

export function combineWithHeat<T extends CombineHit>(
  hits: T[],
  heatAt: (nx: number, ny: number) => number,
  peaks: Peak[],
  thr: { keep: number; add: number },
): (T | (CombineHit & { kind: "modello" }))[] {
  // i fori e i punti non letti dalle aste non si toccano: il riconoscitore giudica solo le aste
  const kept: (T | (CombineHit & { kind: "modello" }))[] = hits.filter((h) => h.kind !== "asta" || heatAt(h.nx, h.ny) >= thr.keep);
  for (const p of [...peaks].sort((a, b) => b.conf - a.conf)) {
    if (kept.length >= MAX_ARROWS) break;
    if (p.conf < thr.add) break;
    if (kept.some((h) => Math.hypot(h.nx - p.nx, h.ny - p.ny) < SAME_ARROW)) continue;
    kept.push({ nx: p.nx, ny: p.ny, kind: "modello" });
  }
  return kept.slice(0, MAX_ARROWS);
}
