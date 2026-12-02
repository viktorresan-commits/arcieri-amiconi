/**
 * La × piccola accanto a ogni freccia letta da foto: un tocco e la freccia sparisce. Posizioni in pixel
 * dello schermo (la × resta della stessa misura qualunque sia lo zoom della foto). Nessun import.
 */

/** dove sta la × rispetto al punto: in alto a sinistra (in alto a destra c'è il numero) */
export const BADGE_DX = -17;
export const BADGE_DY = -17;
/** raggio disegnato della × */
export const BADGE_R = 8;
/** raggio in cui il dito prende la × (più grande del disegno) */
export const BADGE_HIT = 14;
/** raggio in cui il dito prende una freccia */
export const POINT_HIT = 22;

export function tapTarget(points: { x: number; y: number }[], tx: number, ty: number): { kind: "togli" | "freccia" | "vuoto"; index: number } {
  let badge = -1;
  let db = Infinity;
  let point = -1;
  let dp = Infinity;
  points.forEach((p, i) => {
    const b = Math.hypot(p.x + BADGE_DX - tx, p.y + BADGE_DY - ty);
    if (b < db) {
      db = b;
      badge = i;
    }
    const d = Math.hypot(p.x - tx, p.y - ty);
    if (d < dp) {
      dp = d;
      point = i;
    }
  });
  if (badge >= 0 && db <= BADGE_HIT && db < dp) return { kind: "togli", index: badge };
  if (point >= 0 && dp < POINT_HIT) return { kind: "freccia", index: point };
  return { kind: "vuoto", index: -1 };
}
