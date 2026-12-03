/**
 * La richiesta è fallita perché manca la rete (non per una risposta del server)?
 * I telefoni lo dicono in modi diversi; in più conta il telefono stesso, se sa di essere offline.
 */
export function isOfflineError(e: unknown, online: boolean = typeof navigator === "undefined" ? true : navigator.onLine): boolean {
  if (!online) return true;
  if (!(e instanceof Error)) return false;
  return /failed to fetch|networkerror|load failed|network request failed/i.test(e.message);
}
