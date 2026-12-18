import type { StationId } from "./shortcuts";

/**
 * Dove sta ogni voce dentro al dipinto della sua sezione: le coordinate sono frazioni della scena
 * (0,0 in alto a sinistra), scelte sull'oggetto che racconta la voce — l'arco per l'attrezzatura, la
 * clessidra per i tempi, la bacheca per le news. Le voci senza un oggetto (per esempio spostate di
 * sezione da chi gestisce il menu) restano in fondo, in fila, così non si perde mai niente.
 */
export type Spot = { x: number; y: number; /** il nome sopra il cerchio invece che sotto (oggetti vicini o in fondo alla scena) */ up?: true };

export const SECTION_SCENE: Record<StationId, string> = {
  prepara: "/sfondi/sezione-prepara.webp",
  allena: "/sfondi/sezione-allena.webp",
  gareggia: "/sfondi/sezione-gareggia.webp",
  impara: "/sfondi/sezione-impara.webp",
  squadra: "/sfondi/sezione-squadra.webp",
};

export const SECTION_SPOTS: Record<StationId, Record<string, Spot>> = {
  // bottega: arco, attrezzi, corda, bilancia, aste nude, penne, riga, borsa, cesto
  prepara: {
    attrezzatura: { x: 0.26, y: 0.18 },
    assetto: { x: 0.73, y: 0.24 },
    manutenzione: { x: 0.33, y: 0.37 },
    spine: { x: 0.5, y: 0.5 },
    tuning: { x: 0.19, y: 0.57 },
    balistica: { x: 0.84, y: 0.57 },
    allungo: { x: 0.64, y: 0.59 },
    borsa: { x: 0.22, y: 0.81 },
    acquisti: { x: 0.49, y: 0.82 },
  },
  // campo: bersagli, clessidra, campanella, cronometro, taccuino, treppiede, lanterna, orme, frecce
  allena: {
    rapido: { x: 0.18, y: 0.21 },
    foto: { x: 0.47, y: 0.21 },
    nuovo: { x: 0.82, y: 0.235 },
    tempi: { x: 0.19, y: 0.44, up: true },
    secco: { x: 0.33, y: 0.45 },
    timer: { x: 0.42, y: 0.435, up: true },
    fatto: { x: 0.57, y: 0.48 },
    gesto: { x: 0.84, y: 0.44 },
    respiro: { x: 0.3, y: 0.76 },
    routine: { x: 0.57, y: 0.85 },
    schede: { x: 0.86, y: 0.76 },
  },
  // tornei: tende, coppe, bacheca, lavagna dei punti, stendardi, registro, medaglie
  gareggia: {
    gare: { x: 0.45, y: 0.235 },
    classifiche: { x: 0.31, y: 0.465 },
    calendario: { x: 0.68, y: 0.5 },
    statistiche: { x: 0.88, y: 0.49 },
    sfide: { x: 0.27, y: 0.72 },
    segnapunti: { x: 0.56, y: 0.79 },
    confronta: { x: 0.72, y: 0.79 },
  },
  // studio: libreria, banderuola del vento, cannocchiale, mappamondo, manoscritto, lavagna, dadi, pergamena, riga
  impara: {
    glossario: { x: 0.18, y: 0.13 },
    vento: { x: 0.83, y: 0.165 },
    stima: { x: 0.67, y: 0.42 },
    regole: { x: 0.8, y: 0.52 },
    lezioni: { x: 0.33, y: 0.57 },
    energia: { x: 0.85, y: 0.6 },
    quiz: { x: 0.3, y: 0.855, up: true },
    "sfida-giorno": { x: 0.46, y: 0.835, up: true },
    unita: { x: 0.4, y: 0.9, up: true },
  },
  // sala della compagnia: stendardo, ritratti, coppe, arco appeso, bacheca, mercatino, cassetta, registro, fuoco
  squadra: {
    squadra: { x: 0.51, y: 0.135 },
    avatar: { x: 0.25, y: 0.27 },
    profilo: { x: 0.39, y: 0.27, up: true },
    istruttore: { x: 0.6, y: 0.27 },
    staff: { x: 0.76, y: 0.27, up: true },
    obiettivi: { x: 0.44, y: 0.345 },
    "storico-gesto": { x: 0.68, y: 0.345 },
    bacheca: { x: 0.25, y: 0.55 },
    mercatino: { x: 0.75, y: 0.52 },
    segreteria: { x: 0.87, y: 0.66 },
    storico: { x: 0.17, y: 0.84 },
    riepilogo: { x: 0.88, y: 0.85 },
  },
};
