/**
 * Chi può fare cosa nella gestione delle compagnie. Un posto solo, senza base dati, così si prova.
 *
 * - Fondatore: tutto, ovunque. Nessuno lo modifica né lo toglie.
 * - Admin di compagnia (uno per compagnia, lo nomina solo il fondatore): nella SUA compagnia nomina presidenti
 *   e allenatori, invita, toglie persone. Fuori dalla sua compagnia non vede e non tocca niente, e non arriva
 *   a nessuna funzione del fondatore.
 * - Presidente: nella sua compagnia nomina allenatori, invita, toglie persone (non l'admin).
 * - Allenatore: nella sua compagnia invita e toglie persone (non presidente né admin).
 */
export type Actor = { founder: boolean; companyId: number; president: boolean; coach: boolean; companyAdmin: boolean };
export type Target = { founder: boolean; companyId: number; president: boolean; companyAdmin: boolean; self: boolean };

const same = (a: Actor, t: Target) => a.companyId === t.companyId;

export function canSetCompanyAdmin(a: Actor, t: Target) {
  return a.founder && !t.founder;
}
export function canSetPresident(a: Actor, t: Target) {
  if (a.founder) return true;
  return a.companyAdmin && same(a, t) && !t.founder;
}
export function canSetCoach(a: Actor, t: Target) {
  if (a.founder) return true;
  return (a.companyAdmin || a.president) && same(a, t) && !t.founder;
}
export function canInvite(a: Actor, companyId: number) {
  if (a.founder) return true;
  return (a.companyAdmin || a.president || a.coach) && a.companyId === companyId;
}
/** chi vede l'elenco delle persone di una compagnia */
export function seesCompany(a: Actor, companyId: number) {
  if (a.founder) return true;
  return (a.companyAdmin || a.president || a.coach) && a.companyId === companyId;
}
/** perché non si può togliere quella persona dalla compagnia, o null se si può */
export function removeBlock(a: Actor, t: Target): string | null {
  if (t.self) return "Per uscire scegli un'altra compagnia.";
  if (t.founder) return "Il fondatore non si può togliere.";
  if (a.founder) return null;
  if (!a.companyAdmin && !a.president && !a.coach) return "Tolgono persone dalla compagnia l'admin, il presidente e gli allenatori.";
  if (!same(a, t)) return "Puoi gestire solo la tua compagnia.";
  if (t.companyAdmin) return "L'admin della compagnia lo toglie solo il fondatore.";
  if (t.president && !a.companyAdmin) return "Il presidente lo toglie l'admin della compagnia o il fondatore.";
  return null;
}
