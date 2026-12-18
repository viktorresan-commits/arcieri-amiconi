import type { StationId } from "./shortcuts";

/**
 * La sezione si apre sul suo banco di lavoro: un dipinto largo in cima, con sopra le voci che contano di
 * più, ognuna sull'oggetto che la racconta (l'arco è l'attrezzatura, la fettuccia l'allungo, il treppiede
 * l'analisi del gesto). Le coordinate sono frazioni del dipinto, 0,0 in alto a sinistra. Tutte le altre
 * voci della sezione stanno sotto, in elenco, con il loro nome e una riga di spiegazione: così il dipinto
 * resta pulito e non si perde niente.
 */
export type Spot = { x: number; y: number };

export const SECTION_SCENE: Record<StationId, string> = {
  prepara: "/sfondi/banda-prepara.webp",
  allena: "/sfondi/banda-allena.webp",
  gareggia: "/sfondi/banda-gareggia.webp",
  impara: "/sfondi/banda-impara.webp",
  squadra: "/sfondi/banda-squadra.webp",
};

export const SECTION_SPOTS: Record<StationId, Record<string, Spot>> = {
  // il banco: arco, mirino sul riser, frecce, fettuccia
  prepara: {
    assetto: { x: 0.4, y: 0.2 },
    attrezzatura: { x: 0.25, y: 0.4 },
    allungo: { x: 0.77, y: 0.55 },
    spine: { x: 0.14, y: 0.72 },
  },
  // il campo: l'arciere, il bersaglio grande, la clessidra, il telefono sul treppiede
  allena: {
    rapido: { x: 0.27, y: 0.33 },
    nuovo: { x: 0.89, y: 0.52 },
    tempi: { x: 0.45, y: 0.62 },
    gesto: { x: 0.1, y: 0.66 },
  },
  // il campo tornei: tendone, coppe, bacheca degli elenchi, registro
  gareggia: {
    gare: { x: 0.5, y: 0.22 },
    classifiche: { x: 0.51, y: 0.55 },
    calendario: { x: 0.09, y: 0.55 },
    segnapunti: { x: 0.85, y: 0.8 },
  },
  // lo studio: la libreria, i bersagli alla parete, il manoscritto
  impara: {
    glossario: { x: 0.8, y: 0.14 },
    regole: { x: 0.3, y: 0.29 },
    lezioni: { x: 0.45, y: 0.8 },
  },
  // la sala: gli stendardi, lo stemma, il mercatino, il tavolo
  squadra: {
    bacheca: { x: 0.73, y: 0.22 },
    squadra: { x: 0.33, y: 0.42 },
    mercatino: { x: 0.93, y: 0.5 },
    obiettivi: { x: 0.47, y: 0.76 },
  },
};
