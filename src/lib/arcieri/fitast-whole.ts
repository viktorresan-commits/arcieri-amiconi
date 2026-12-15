/**
 * La classifica di una gara si legge una categoria alla volta e vale per tutti solo se il giro arriva in fondo.
 * Una lettura a metà (chi ha lasciato la pagina, pagine finite, portale che non risponde) salvata come buona non
 * si rileggeva più: chi gareggia nelle categorie rimaste fuori non compariva fra i risultati della gara.
 */

/**
 * Legge tutte le combinazioni, in ordine. Una risposta mancata si riprova una volta; se ci si ferma (`halted`) o
 * una combinazione non risponde, il giro non è intero e non si va avanti: quello che si è letto non va salvato.
 */
export async function readWhole<C, P>(combos: readonly C[], read: (c: C) => Promise<P | null>, halted: () => boolean): Promise<{ pages: { combo: C; page: P }[]; whole: boolean }> {
  const pages: { combo: C; page: P }[] = [];
  for (const combo of combos) {
    if (halted()) return { pages, whole: false };
    let page = await read(combo);
    if (page == null && !halted()) page = await read(combo);
    if (page == null) return { pages, whole: false };
    pages.push({ combo, page });
  }
  return { pages, whole: true };
}

const DAY = 86_400_000;

/**
 * La classifica salvata di una gara è quella definitiva: letta più di due giorni dopo la gara, e non prima di
 * `since` (da quando una lettura a metà non si salva più; quelle di prima si rileggono una volta).
 */
export function definitive(at: string, day: string, since: string): boolean {
  const t = Date.parse(at);
  const d = Date.parse(day);
  if (!at || !day || !Number.isFinite(t) || !Number.isFinite(d)) return false;
  return t - d > 2 * DAY && t >= Date.parse(since);
}

/**
 * Da quando la classifica di una gara si salva solo se letta per intero (tutte le categorie). Quelle salvate
 * prima potevano essere a metà (pagina lasciata durante la lettura, al più 24 categorie): si rileggono una volta.
 */
export const WHOLE_SINCE = "2026-12-15T18:39:00.000Z";

/** fra le classifiche salvate ce n'è qualcuna di gara letta prima di `since` (forse a metà): da rileggere */
export function savedBefore(items: readonly { kind: string; updatedAt: string }[], since: string): boolean {
  const t = Date.parse(since);
  return items.some((x) => x.kind === "gara-arcieri" && Date.parse(x.updatedAt) < t);
}
