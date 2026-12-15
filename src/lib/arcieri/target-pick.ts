/**
 * Un tocco sul bersaglio: è su una freccia già segnata (la sceglie: numero, spostamento) o è una freccia nuova?
 * Il segno di una freccia ha raggio MARK_R (il bersaglio ha raggio 1). Prima «sulla freccia» voleva dire entro
 * 0,16: tre volte il segno. Con una freccia nel giallo, quasi tutto il giallo sceglieva quella invece di segnarne
 * un'altra, e una rosata stretta non si riusciva a mettere senza ingrandire. Ora sceglie solo il tocco sul segno o
 * che lo sfiora; accanto è una freccia nuova.
 */
export const MARK_R = 0.055;
/** quanto oltre il bordo del segno il tocco sceglie ancora la freccia (il dito non è una punta) */
const FINGER = 0.045;

/** indice del segno toccato (il più vicino), o -1 se il tocco è su una zona libera */
export function nearestMark(marks: ({ x: number; y: number } | null)[], x: number, y: number, zoom: number, markR = MARK_R, finger = FINGER): number {
  let best = -1;
  let bestD = markR + finger / Math.max(1, zoom);
  marks.forEach((m, index) => {
    if (!m) return;
    const d = Math.hypot(m.x - x, m.y - y);
    if (d < bestD) {
      bestD = d;
      best = index;
    }
  });
  return best;
}
