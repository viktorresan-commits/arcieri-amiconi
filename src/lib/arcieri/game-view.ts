/**
 * Misure del gioco della Home che non dipendono dal disegno: grandezza del bersaglio, dove finisce la
 * freccia rispetto al mirino, sensibilità della mira e inquadratura del cannocchiale.
 * Il mondo del gioco è 300 × 400 (vedi home-game.tsx).
 */

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (v: number) => {
  const k = clamp(v, 0, 1);
  return k * k * (3 - 2 * k);
};

/** raggio del bersaglio com'era fino a dicembre 2026: la difficoltà del gioco è misurata su questo */
export const baseRadius = (dist: number) => 34 * Math.sqrt(18 / dist);
/** raggio disegnato adesso: più grande, soprattutto da lontano (a 70 m era 17, ora 25) */
export const targetRadius = (dist: number) => 42 * Math.pow(18 / dist, 0.38);
/** di quanto è cresciuto il bersaglio: vento, caduta, dispersione e tremolio crescono uguale, così i punti valgono come prima */
export const viewScale = (dist: number) => targetRadius(dist) / baseRadius(dist);

/**
 * Dove finisce la freccia rispetto al mirino, senza la dispersione casuale: deriva del vento e caduta
 * per trazione incompleta. La usa il tiro vero e, nel livello Facile, la guida che mostra il punto d'arrivo.
 */
export function impactOffset(wind: number, dist: number, pull: number) {
  const z = viewScale(dist);
  return { dx: wind * (dist / 18) * 1.4 * z, dy: (1 - clamp(pull, 0, 1)) * (40 + dist * 0.8) * z };
}
/** dispersione casuale della freccia (mezza larghezza), nella scala di adesso */
export const spreadOf = (dist: number) => (0.6 + dist / 60) * viewScale(dist);

/**
 * Sensibilità della mira: quanto si sposta il mirino per ogni unità percorsa dal dito, secondo la velocità
 * del dito (unità del mondo al secondo). Piano = regolazione fine, veloce = spostamento ampio.
 * Prima era 0,45 fisso: il mirino non si riusciva a fermare su un anello.
 */
export const aimGain = (speed: number) => 0.2 + 0.4 * Math.min(1, Math.max(0, speed) / 260);

export type Spot = { x: number; y: number; r: number };
type Box = { left: number; right: number; top: number; bottom: number };

/**
 * Dove aprire il cannocchiale: lontano dal dito, mai sul bersaglio, dentro la parte di campo che si vede
 * (su schermi bassi il cielo in cima è accorciato: visibleTop). Sopra il bersaglio se ci sta, altrimenti
 * sotto, altrimenti sul lato dell'arciere all'altezza delle gambe.
 */
export function pickScopeSpot(o: { finger: { x: number; y: number }; target: Box; visibleTop: number; W?: number; H?: number }): Spot | null {
  const W = o.W ?? 300;
  const H = o.H ?? 400;
  const t = o.target;
  const cx = (t.left + t.right) / 2;
  const list: { spot: Spot; bias: number }[] = [];
  // sopra: sotto l'intestazione (data, punti e piazzola) e la riga dei consigli
  const topA = o.visibleTop + 106;
  const rA = Math.min(52, (t.top - 6 - topA) / 2);
  // da vicino il bersaglio è grande e sopra resta poco posto: un cannocchiale un po' più piccolo va bene lo stesso
  if (rA >= 36) list.push({ spot: { x: clamp(cx - 34, rA + 6, W - rA - 6), y: topA + rA, r: rA }, bias: 30 });
  // sotto il cavalletto
  const topC = t.bottom + 4;
  const rC = Math.min(46, (H - 4 - topC) / 2);
  if (rC >= 38 && topC >= o.visibleTop) list.push({ spot: { x: clamp(cx - 6, rC + 6, W - rC - 6), y: topC + rC, r: rC }, bias: 0 });
  // a sinistra, all'altezza delle gambe dell'arciere
  const rB = 46;
  if (rB + 8 + rB < t.left - 4 && H - 10 - rB * 2 >= o.visibleTop) list.push({ spot: { x: rB + 8, y: H - 10 - rB, r: rB }, bias: -40 });
  let best: Spot | null = null;
  let bestV = -Infinity;
  let far: Spot | null = null;
  let farD = -Infinity;
  for (const c of list) {
    const d = Math.hypot(c.spot.x - o.finger.x, c.spot.y - o.finger.y);
    if (d > farD) {
      farD = d;
      far = c.spot;
    }
    // mai sotto il dito
    if (d <= c.spot.r + 20) continue;
    if (d + c.bias > bestV) {
      bestV = d + c.bias;
      best = c.spot;
    }
  }
  return best ?? far;
}

/**
 * Cosa inquadra il cannocchiale (centro e mezza larghezza, in unità del mondo): fermo sul bersaglio
 * mentre miri; dopo il rilascio si allarga quanto basta per prendere la freccia che arriva, la segue
 * e stringe di nuovo sull'impatto.
 */
export function scopeView(o: { goal: { x: number; y: number }; half: number; arrow?: { x: number; y: number } | null; u?: number }) {
  const { goal, half } = o;
  if (!o.arrow) return { cx: goal.x, cy: goal.y, half };
  const b = smooth((o.u ?? 0) / 0.18);
  const mid = { x: (o.arrow.x + goal.x) / 2, y: (o.arrow.y + goal.y) / 2 };
  const need = Math.max(half, Math.hypot(o.arrow.x - goal.x, o.arrow.y - goal.y) / 2 + half * 0.45);
  return { cx: goal.x + (mid.x - goal.x) * b, cy: goal.y + (mid.y - goal.y) * b, half: half + (need - half) * b };
}
