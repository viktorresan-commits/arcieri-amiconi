/**
 * Quando rileggere dal portale FITAST le classifiche salvate per tutti. Conta quando sono state lette le
 * classifiche, non le piazzole delle prossime gare (quelle si rileggono a parte, anche più volte al giorno:
 * non devono far sembrare aggiornati i risultati). E non si riprova più di una volta ogni tanto.
 */
export type Stamped = { kind: string; updatedAt: string };

/** l'ultima lettura di una classifica (generale o di gara), come data ISO; "" se non ce ne sono */
export function resultsAt(items: readonly Stamped[]): string {
  let last = "";
  for (const x of items) if (x.kind !== "gara-piazzole" && x.updatedAt > last) last = x.updatedAt;
  return last;
}

/** classifiche da rileggere: mai lette, o lette da più di staleMs */
export function leagueStale(items: readonly Stamped[], now: number, staleMs: number): boolean {
  const at = Date.parse(resultsAt(items));
  return !Number.isFinite(at) || now - at > staleMs;
}

/** si può riprovare? `last` è il momento dell'ultimo tentativo in millisecondi (anche scritto come testo) */
export function askAgain(last: string | number | null | undefined, now: number, everyMs: number): boolean {
  const t = typeof last === "number" ? last : last == null || last === "" ? NaN : Number(last);
  // mai provato, valore rovinato o orologio tornato indietro: si riprova
  if (!Number.isFinite(t) || t <= 0 || t > now) return true;
  return now - t >= everyMs;
}

/**
 * Ogni quanto, durante una ricerca, rileggere dal portale le piazzole delle prossime gare. `upcoming`: i numeri
 * delle gare da fare che il calendario conosce; `saved`: quelle di cui l'elenco è già salvato. Se di qualcuna
 * l'elenco manca (esce a ridosso della gara) si riprova spesso; se ci sono tutti, di rado.
 */
export function nextEveryMs(upcoming: readonly string[], saved: readonly string[]): number {
  const waiting = upcoming.some((id) => !saved.includes(id));
  return (waiting ? 2 : 10) * 60_000;
}
