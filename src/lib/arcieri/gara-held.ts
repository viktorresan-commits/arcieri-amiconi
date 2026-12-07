/**
 * Una gara rimandata o annullata resta nel portale con zero punti, zero punti campionato e nessuno spot:
 * non è un risultato, e nei grafici faceva un buco a zero. Zero punti veri su una gara tirata non capitano.
 */
export function garaHeld(e: { score: number | null; championshipPoints: number | null; spot: number | null }): boolean {
  return !(e.score === 0 && !e.championshipPoints && !e.spot);
}
