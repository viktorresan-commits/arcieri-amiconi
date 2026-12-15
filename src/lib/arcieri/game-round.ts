/**
 * Il giro di 20 piazzole del gioco della Home: medaglie, passo sul giro migliore, serie d'oro e piazzole
 * chiave con il loro premio. Solo conti: il gioco (home-game.tsx) li mostra e assegna i punti esperienza.
 */

export type Medal = "bronzo" | "argento" | "oro" | "platino";

/** quota del massimo del giro che serve per ogni medaglia */
export const MEDALS: { id: Medal; label: string; /** "medaglia …" */ of: string; /** "N punti …" */ to: string; share: number; color: string }[] = [
  { id: "bronzo", label: "Bronzo", of: "di bronzo", to: "al bronzo", share: 0.55, color: "#c98a52" },
  { id: "argento", label: "Argento", of: "d'argento", to: "all'argento", share: 0.7, color: "#cfd6dd" },
  { id: "oro", label: "Oro", of: "d'oro", to: "all'oro", share: 0.82, color: "#ffd27a" },
  { id: "platino", label: "Platino", of: "di platino", to: "al platino", share: 0.92, color: "#9fe8ff" },
];
const need = (share: number, max: number) => Math.ceil(max * share - 1e-9);
export const medalInfo = (id: Medal) => MEDALS.find((m) => m.id === id) ?? MEDALS[0];

/** la medaglia di un giro (o di un record): null sotto il bronzo */
export function medalOf(total: number, max: number): Medal | null {
  let got: Medal | null = null;
  if (!(max > 0)) return null;
  for (const m of MEDALS) if (total >= need(m.share, max)) got = m.id;
  return got;
}

/** la prossima medaglia e i punti che mancano; null dopo il platino */
export function nextMedal(total: number, max: number): { medal: Medal; missing: number } | null {
  for (const m of MEDALS) {
    const n = need(m.share, max);
    if (total < n) return { medal: m.id, missing: n - total };
  }
  return null;
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** quanti punti sei avanti (o indietro, se negativo) rispetto al tuo giro migliore, alla stessa piazzola */
export function paceVs(stations: number[], record: number[] | null | undefined): number | null {
  if (!record || stations.length === 0 || record.length < stations.length) return null;
  const ref = record.slice(0, stations.length);
  if (ref.some((v) => !Number.isFinite(v)) || stations.some((v) => !Number.isFinite(v))) return null;
  return sum(stations) - sum(ref);
}

/** il totale a fine giro alla media tenuta finora */
export function projected(stations: number[], total = 20): number | null {
  if (stations.length === 0) return null;
  return Math.round((sum(stations) / stations.length) * total);
}

/** freccia d'oro: nel giallo del bersaglio (10 o 9), 6 o 5 nel Field, zona vitale nelle sagome */
export const goldArrow = (score: number, mode: string) => score >= (mode === "field" ? 5 : mode === "sagome" ? 8 : 9);
/** la serie d'oro dopo una freccia: cresce di una nel giallo, riparte da zero alla prima fuori */
export const streakAfter = (prev: number, score: number, mode: string) => (goldArrow(score, mode) ? prev + 1 : 0);

export type KeyStation = {
  n: number;
  title: string;
  hint: string;
  /** vento al massimo del livello */
  wind: boolean;
  /** la distanza più lunga del livello */
  far: boolean;
  /** carrello al massimo (solo nei livelli con il bersaglio che scorre) */
  fast: boolean;
};

/**
 * Le piazzole chiave del giro: 5, 10, 15 e 20. Ognuna ha una prova dentro i limiti del livello
 * (non inventa condizioni che il livello non ha) e un premio se si fanno almeno i sette decimi dei punti.
 */
export function keyStation(n: number, level: { motion: number }): KeyStation | null {
  const moving = level.motion > 0;
  if (n === 5) return { n, title: "Controvento", hint: "vento al massimo del livello", wind: true, far: false, fast: false };
  if (n === 10) return { n, title: "Lunga distanza", hint: "il bersaglio più lontano del livello", wind: false, far: true, fast: false };
  if (n === 15) {
    return moving
      ? { n, title: "Bersaglio veloce", hint: "il carrello corre al massimo", wind: false, far: false, fast: true }
      : { n, title: "Lontano e ventoso", hint: "distanza massima con vento", wind: true, far: true, fast: false };
  }
  if (n === 20) return { n, title: "Finale", hint: moving ? "lontano, con vento e carrello veloce" : "lontano, con vento al massimo", wind: true, far: true, fast: moving };
  return null;
}

/** punti da fare in una piazzola chiave per prendere il premio */
export const keyGoal = (perStation: number) => Math.ceil(perStation * 0.7 - 1e-9);

/** i traguardi del giro, detti alla fine della piazzola */
export const milestoneLabel = (n: number) => (n === 5 ? "Un quarto di giro" : n === 10 ? "Metà giro" : n === 15 ? "Tre quarti di giro" : null);
