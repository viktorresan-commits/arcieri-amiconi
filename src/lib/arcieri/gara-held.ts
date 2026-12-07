/**
 * Una gara rimandata o annullata resta nel portale con zero punti, zero punti campionato e nessuno spot,
 * oppure con la riga vuota (né punti, né posto, né campionato): non è un risultato, e nei grafici faceva
 * un buco a zero. Zero punti veri su una gara tirata non capitano. Una gara segnata nell'app senza
 * punteggio invece resta: il risultato può arrivare dopo.
 */
export function garaHeld(e: { score: number | null; championshipPoints: number | null; spot: number | null; rank?: number | null; fromPortal?: boolean }): boolean {
  if (e.score === 0 && !e.championshipPoints && !e.spot) return false;
  if (e.fromPortal && e.score == null && e.championshipPoints == null && e.rank == null) return false;
  return true;
}
