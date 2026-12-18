import type { StationId } from "./shortcuts";

/**
 * La sezione si apre sul suo ambiente: un dipinto in piedi, grande, come affacciarsi dentro al posto.
 * Sopra ci sono le voci che contano, ognuna sull'oggetto che la racconta (l'arco è l'attrezzatura, la
 * clessidra il tempo di allungo, il treppiede l'analisi del gesto); tutte le altre stanno sotto, in
 * elenco, col nome e la riga che spiega cosa fanno.
 *
 * Le coordinate sono frazioni del dipinto intero (0,0 in alto a sinistra). Il riquadro ne mostra la parte
 * alta: ci stanno i punti fino a circa 0,72 di altezza.
 */
export type Spot = { x: number; y: number };

export const SECTION_SCENE: Record<StationId, string> = {
  prepara: "/sfondi/sezione-prepara.webp",
  allena: "/sfondi/sezione-allena.webp",
  gareggia: "/sfondi/sezione-gareggia.webp",
  impara: "/sfondi/sezione-impara.webp",
  squadra: "/sfondi/sezione-squadra.webp",
};

/** quanto è alto il dipinto rispetto al riquadro che lo mostra (riquadro 3:4, dipinto 9:16) */
export const SCENE_SCALE = (4 / 3) / (16 / 9);

export const SECTION_SPOTS: Record<StationId, Record<string, Spot>> = {
  // la bottega: l'arco appeso, l'astuccio delle chiavi, la matassa di corda, la bilancia
  prepara: {
    attrezzatura: { x: 0.25, y: 0.3 },
    assetto: { x: 0.1, y: 0.46 },
    manutenzione: { x: 0.47, y: 0.47 },
    spine: { x: 0.22, y: 0.61 },
  },
  // il campo all'alba: i bersagli in fila, la clessidra, il taccuino, il telefono sul treppiede
  allena: {
    rapido: { x: 0.25, y: 0.225 },
    nuovo: { x: 0.5, y: 0.3 },
    gesto: { x: 0.77, y: 0.47 },
    tempi: { x: 0.21, y: 0.53 },
    fatto: { x: 0.37, y: 0.58 },
  },
  // il campo tornei: i tendoni, le coppe, la bacheca degli elenchi, gli stendardi
  gareggia: {
    gare: { x: 0.66, y: 0.33 },
    classifiche: { x: 0.54, y: 0.47 },
    sfide: { x: 0.13, y: 0.52 },
    calendario: { x: 0.8, y: 0.65 },
  },
  // lo studio: la banderuola, la libreria, il cannocchiale, il mappamondo, il manoscritto
  impara: {
    vento: { x: 0.8, y: 0.12 },
    glossario: { x: 0.66, y: 0.26 },
    stima: { x: 0.6, y: 0.6 },
    lezioni: { x: 0.28, y: 0.66 },
    regole: { x: 0.78, y: 0.7 },
  },
  // la sala: i ritratti, lo stendardo, le coppe, il mercatino, la bacheca
  squadra: {
    avatar: { x: 0.15, y: 0.22 },
    squadra: { x: 0.62, y: 0.28 },
    obiettivi: { x: 0.12, y: 0.345 },
    mercatino: { x: 0.18, y: 0.47 },
    bacheca: { x: 0.6, y: 0.55 },
  },
};
