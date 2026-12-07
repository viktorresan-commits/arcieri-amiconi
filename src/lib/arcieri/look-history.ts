/**
 * Annulla e ripeti per l'editor dell'arciere (si salva tutto da sé: un tocco sbagliato deve potersi disfare), e
 * i passi della creazione guidata.
 */
export type Hist<T> = { past: T[]; future: T[]; at: number };
export const emptyHist = <T>(): Hist<T> => ({ past: [], future: [], at: -1e9 });

/** `prev` è il valore che c'era prima del cambio. Cambi entro `burst` ms dal precedente si fondono in uno. */
export function record<T>(h: Hist<T>, prev: T, now: number, cap = 30, burst = 600): Hist<T> {
  if (now - h.at < burst && h.past.length) return { past: h.past, future: [], at: now };
  return { past: [...h.past, prev].slice(-cap), future: [], at: now };
}
export function undo<T>(h: Hist<T>, present: T): { hist: Hist<T>; value: T } | null {
  if (!h.past.length) return null;
  const value = h.past[h.past.length - 1];
  return { value, hist: { past: h.past.slice(0, -1), future: [present, ...h.future], at: -1e9 } };
}
export function redo<T>(h: Hist<T>, present: T): { hist: Hist<T>; value: T } | null {
  if (!h.future.length) return null;
  const value = h.future[0];
  return { value, hist: { past: [...h.past, present], future: h.future.slice(1), at: -1e9 } };
}

export const WIZARD_STEPS = [
  ["persona", "Chi sei", "Corporatura, pelle e altezza."],
  ["viso", "Il viso", "Occhi, naso, bocca, barba."],
  ["capelli", "I capelli", "Taglio, colore e cappello."],
  ["abiti", "Gli abiti", "Sopra, sotto e ai piedi."],
  ["arco", "L'arco", "Il tuo arco e le frecce."],
] as const;
/** passo successivo (o precedente); null quando si è finito */
export function wizardMove(step: number, dir: 1 | -1): number | null {
  const n = step + dir;
  if (n >= WIZARD_STEPS.length) return null;
  return Math.max(0, n);
}
