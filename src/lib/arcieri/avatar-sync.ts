/**
 * Chi vince fra l'aspetto dell'arciere su questo telefono e quello salvato nel profilo (server).
 * Un telefono appena installato ha l'aspetto di partenza: non deve mai coprire quello del profilo, deve
 * riprenderlo. (Prima lo copriva: reinstallando l'app la personalizzazione andava persa.)
 */
export type SyncStep = "adotta" | "manda" | "niente";

export function avatarSyncStep(p: {
  /** su questo telefono l'aspetto è mai stato toccato (c'è la sua voce salvata) */
  localKnown: boolean;
  /** l'aspetto di questo telefono è quello di partenza */
  localIsDefault: boolean;
  /** nel profilo c'è un aspetto personalizzato (diverso da quello di partenza) */
  serverCustom: boolean;
  /** l'aspetto mostrato è diverso dall'ultimo mandato da questo telefono */
  changed: boolean;
}): SyncStep {
  if (p.serverCustom && (!p.localKnown || p.localIsDefault)) return "adotta";
  if (!p.localKnown) return "niente";
  return p.changed ? "manda" : "niente";
}

/** due aspetti uguali voce per voce (l'ordine delle voci non conta) */
export function sameLook(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}
