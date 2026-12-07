/**
 * Controllo dei punti a mano: i punti che contano per arco e freccia (cocca, punta, punte dell'arco,
 * impugnatura, mano e gomito della corda), quali l'app ha letto con poca sicurezza, e cosa cambia
 * spostandone uno. Coordinate 0..1 del fotogramma; niente dipendenze, così si prova.
 */
type Pt = { x: number; y: number; z?: number; visibility?: number };
type Line = { x1: number; y1: number; x2: number; y2: number; measured?: boolean };
export type FixGear = { arrow: (Line & { tilt: number }) | null; bow: (Line & { cant: number }) | null; loose?: number };
export type HandleId = "nock" | "tip" | "bowTop" | "bowBottom" | "grip" | "drawHand" | "drawElbow";
export type Handle = { id: HandleId; label: string; x: number; y: number; sure: boolean };

const SURE = 0.5;
const idx = (hand: string) => (hand === "mancino" ? { grip: 16, drawHand: 15, drawElbow: 13 } : { grip: 15, drawHand: 16, drawElbow: 14 });
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** estremi della freccia: cocca = quello dalla parte della mano della corda */
function arrowEnds(a: Line, draw: Pt) {
  const first = dist(a.x1, a.y1, draw.x, draw.y) <= dist(a.x2, a.y2, draw.x, draw.y);
  return first ? { nock: 1 as const, tip: 2 as const } : { nock: 2 as const, tip: 1 as const };
}

export function pointHandles(lm: Pt[], gear: FixGear | null, hand: string): Handle[] {
  const i = idx(hand);
  const out: Handle[] = [];
  const draw = lm[i.drawHand];
  if (gear?.arrow && draw) {
    const e = arrowEnds(gear.arrow, draw);
    const a = gear.arrow;
    const at = (k: 1 | 2) => (k === 1 ? { x: a.x1, y: a.y1 } : { x: a.x2, y: a.y2 });
    out.push({ id: "nock", label: "Cocca", ...at(e.nock), sure: Boolean(a.measured) });
    out.push({ id: "tip", label: "Punta", ...at(e.tip), sure: Boolean(a.measured) });
  }
  if (gear?.bow) {
    const b = gear.bow;
    const topFirst = b.y1 <= b.y2;
    out.push({ id: "bowTop", label: "Punta alta dell'arco", x: topFirst ? b.x1 : b.x2, y: topFirst ? b.y1 : b.y2, sure: Boolean(b.measured) });
    out.push({ id: "bowBottom", label: "Punta bassa dell'arco", x: topFirst ? b.x2 : b.x1, y: topFirst ? b.y2 : b.y1, sure: Boolean(b.measured) });
  }
  const body: [HandleId, string, number][] = [["grip", "Impugnatura", i.grip], ["drawHand", "Mano della corda", i.drawHand], ["drawElbow", "Gomito della corda", i.drawElbow]];
  for (const [id, label, k] of body) {
    const p = lm[k];
    if (p) out.push({ id, label, x: p.x, y: p.y, sure: (p.visibility ?? 1) >= SURE });
  }
  return out;
}

/** Sposta un punto: restituisce punti e attrezzatura nuovi (gli originali non cambiano). aspect = larghezza / altezza. */
export function moveHandle<P extends Pt, G extends FixGear>(lm: P[], gear: G | null, hand: string, id: HandleId, x: number, y: number, aspect: number): { lm: P[]; gear: G } {
  const i = idx(hand);
  const nx = Math.max(0, Math.min(1, x));
  const ny = Math.max(0, Math.min(1, y));
  const next = lm.slice();
  const g = { arrow: gear?.arrow ? { ...gear.arrow } : null, bow: gear?.bow ? { ...gear.bow } : null, ...(gear?.loose != null ? { loose: gear.loose } : {}) } as G;
  if (id === "grip" || id === "drawHand" || id === "drawElbow") {
    const k = i[id];
    next[k] = { ...next[k], x: nx, y: ny, visibility: 1 };
    return { lm: next, gear: g };
  }
  if ((id === "nock" || id === "tip") && g.arrow && lm[i.drawHand]) {
    const e = arrowEnds(g.arrow, lm[i.drawHand]);
    const k = id === "nock" ? e.nock : e.tip;
    if (k === 1) Object.assign(g.arrow, { x1: nx, y1: ny });
    else Object.assign(g.arrow, { x2: nx, y2: ny });
    const a = g.arrow;
    const nock = e.nock === 1 ? { x: a.x1, y: a.y1 } : { x: a.x2, y: a.y2 };
    const tip = e.nock === 1 ? { x: a.x2, y: a.y2 } : { x: a.x1, y: a.y1 };
    // come nella lettura automatica: positivo quando la punta sale
    g.arrow.tilt = (Math.atan2(nock.y - tip.y, Math.abs(tip.x - nock.x) * aspect) * 180) / Math.PI;
    g.arrow.measured = true;
  }
  if ((id === "bowTop" || id === "bowBottom") && g.bow) {
    const topFirst = g.bow.y1 <= g.bow.y2;
    const first = (id === "bowTop") === topFirst;
    if (first) Object.assign(g.bow, { x1: nx, y1: ny });
    else Object.assign(g.bow, { x2: nx, y2: ny });
    const b = g.bow;
    const top = b.y1 <= b.y2 ? { x: b.x1, y: b.y1 } : { x: b.x2, y: b.y2 };
    const bot = b.y1 <= b.y2 ? { x: b.x2, y: b.y2 } : { x: b.x1, y: b.y1 };
    const bw = lm[i.grip];
    const dw = lm[i.drawHand];
    // + quando la cima dell'arco pende verso la mano della corda
    const toward = bw && dw ? Math.sign(dw.x - bw.x) || 1 : 1;
    g.bow.cant = (Math.atan2((top.x - bot.x) * aspect * toward, bot.y - top.y) * 180) / Math.PI;
    g.bow.measured = true;
  }
  return { lm: next, gear: g };
}
