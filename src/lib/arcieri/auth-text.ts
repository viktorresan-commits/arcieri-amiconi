/**
 * Messaggi dell'accesso quando a non rispondere è il server (database fermo, rete): non è l'account
 * della persona e i suoi dati restano. Tutto il resto è l'errore di Better Auth così com'è.
 */
export const SERVER_DOWN =
  "Il server dei dati è fermo in questo momento, quindi l'accesso non si può fare adesso. Non è un problema del tuo account e i tuoi dati non sono persi: riprova più tardi.";

export function authErrorText(e: { message?: string; status?: number } | null | undefined, fallback: string) {
  if (!e) return fallback;
  if ((e.status ?? 0) >= 500 || /quota|failed to get session|internal server error/i.test(e.message ?? "")) return SERVER_DOWN;
  return e.message || fallback;
}
