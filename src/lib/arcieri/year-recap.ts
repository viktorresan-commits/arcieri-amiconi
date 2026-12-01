/**
 * Il riepilogo dell'anno («Il tuo 2026»): quale anno mostrare, quando compare in Home e due conti sui mesi.
 * Senza import: lo usano server, telefono e test.
 */

/** a gennaio si guarda l'anno appena chiuso, negli altri mesi quello in corso */
export function recapYearFor(date: Date): number {
  return date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear();
}

/** il riquadro in Home c'è dal 1° dicembre al 31 gennaio */
export function showYearCard(date: Date): boolean {
  return date.getMonth() === 11 || date.getMonth() === 0;
}

type MonthTally = { month: string; arrows: number; tenths: number };

/**
 * Quanto è salita la media (in decimi): i primi mesi con abbastanza frecce contro gli ultimi, al massimo tre
 * per parte e senza sovrapporsi, medie pesate per frecce. null se i mesi utili sono meno di due.
 */
export function avgRise(months: MonthTally[], minArrows = 30): { from: number; to: number } | null {
  const ok = months.filter((m) => m.arrows >= minArrows).sort((a, b) => a.month.localeCompare(b.month));
  if (ok.length < 2) return null;
  const k = Math.min(3, Math.floor(ok.length / 2));
  const avg = (list: MonthTally[]) => list.reduce((a, m) => a + m.tenths, 0) / list.reduce((a, m) => a + m.arrows, 0);
  return { from: avg(ok.slice(0, k)), to: avg(ok.slice(-k)) };
}

/** il mese (YYYY-MM) con più frecce; a parità il più recente */
export function busiestMonth(arrowsByMonth: Record<string, number>): string | null {
  let best: string | null = null;
  for (const [month, n] of Object.entries(arrowsByMonth)) {
    if (n <= 0) continue;
    if (best == null || n > arrowsByMonth[best] || (n === arrowsByMonth[best] && month > best)) best = month;
  }
  return best;
}
