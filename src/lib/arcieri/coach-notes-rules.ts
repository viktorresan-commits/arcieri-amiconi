/**
 * Le regole delle note dell'allenatore, senza database: testo, oggetto a cui è legata la nota,
 * volée facoltativa e anteprima per l'avviso in Bacheca. Senza import: lo usano server e test.
 */

export const NOTE_MAX = 500;

/** il testo ripulito, oppure un errore da mostrare */
export function cleanNoteBody(raw: unknown): string {
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) throw new Error("Scrivi la nota.");
  if (body.length > NOTE_MAX) throw new Error(`Massimo ${NOTE_MAX} caratteri.`);
  return body;
}

const posInt = (v: unknown) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
};

/** la nota va su un allenamento oppure su un'analisi del gesto: uno solo dei due */
export function noteItem(input: unknown): { sessionId: number | null; gestureId: number | null } {
  const o = (input ?? {}) as { sessionId?: unknown; gestureId?: unknown };
  const sessionId = posInt(o.sessionId);
  const gestureId = posInt(o.gestureId);
  if ((sessionId == null) === (gestureId == null)) throw new Error("Manca l'allenamento o l'analisi a cui legare la nota.");
  return { sessionId, gestureId };
}

/** la volée (bersaglio e volée, da 0) se indicata per bene, altrimenti nessuna */
export function noteEnd(input: unknown): { block: number; end: number } | null {
  const o = (input ?? {}) as { block?: unknown; end?: unknown };
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
  return ok(o.block) && ok(o.end) ? { block: o.block, end: o.end } : null;
}

/** l'inizio della nota per l'avviso in Bacheca */
export function noteSnippet(body: string, max = 120): string {
  return body.length <= max ? body : `${body.slice(0, max - 1).trimEnd()}…`;
}
