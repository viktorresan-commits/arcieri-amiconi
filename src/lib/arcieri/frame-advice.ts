/**
 * Guida all'inquadratura mentre si riprende il gesto: dice, dai punti del corpo trovati nell'immagine, se
 * l'arciere è ben inquadrato o cosa cambiare. `ok` vuol dire che la ripresa si può analizzare bene.
 */
export type FramePoint = { x: number; y: number; visibility?: number };
export type FrameAdvice = { ok: boolean; text: string };

const seen = (p: FramePoint | undefined) => Boolean(p && (p.visibility ?? 1) >= 0.5);

export function frameAdvice(lm: readonly FramePoint[] | null | undefined): FrameAdvice {
  if (!lm || lm.length < 29) return { ok: false, text: "Non vedo l'arciere: inquadralo di fronte, a 3–5 metri." };
  const head = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => lm[i]).filter(seen);
  const trunk = [11, 12, 23, 24].map((i) => lm[i]).filter(seen);
  const feet = [27, 28, 29, 30, 31, 32].map((i) => lm[i]).filter(seen);
  if (trunk.length < 3) return { ok: false, text: "Non vedo l'arciere: inquadralo di fronte, a 3–5 metri." };
  const all = [...head, ...trunk, ...feet, ...[13, 14, 15, 16].map((i) => lm[i]).filter(seen)];
  const top = Math.min(...(head.length ? head : trunk).map((p) => p.y));
  const bot = Math.max(...(feet.length ? feet : trunk).map((p) => p.y));
  const cx = trunk.reduce((s, p) => s + p.x, 0) / trunk.length;
  const left = Math.min(...all.map((p) => p.x));
  const right = Math.max(...all.map((p) => p.x));
  if (top < 0.04 || (feet.length > 0 && bot > 0.97)) return { ok: false, text: "Troppo vicino: fai un passo indietro, la testa e i piedi devono stare nell'immagine." };
  if (left < 0.02 || right > 0.98 || cx < 0.25 || cx > 0.75) {
    return { ok: false, text: "Arciere troppo di lato: mettilo al centro della cornice." };
  }
  if (feet.length > 0 && bot - top < 0.4) return { ok: false, text: "Troppo lontano: avvicinati, l'arciere deve riempire più di metà dell'altezza." };
  if (feet.length === 0) return { ok: true, text: "Va bene così. Con i piedi nell'immagine si leggono anche appoggio e bacino." };
  return { ok: true, text: "Inquadratura giusta: puoi registrare." };
}
