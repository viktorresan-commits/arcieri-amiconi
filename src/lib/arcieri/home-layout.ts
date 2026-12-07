/**
 * Disposizione della Home sotto il gioco: quattro gruppi che si aprono e si chiudono (la Home ricorda come li
 * lasci e in che ordine li vuoi) e la riga «Adesso» con le cose da fare. Niente viene tolto: cambia solo dove sta.
 */
export const HOME_GROUPS = ["oggi", "tiro", "progressi", "compagnia"] as const;
export type HomeGroupId = (typeof HOME_GROUPS)[number];
const isGroup = (v: unknown): v is HomeGroupId => (HOME_GROUPS as readonly unknown[]).includes(v);

export function normalizeOrder(saved: unknown): HomeGroupId[] {
  const out: HomeGroupId[] = [];
  if (Array.isArray(saved)) for (const v of saved) if (isGroup(v) && !out.includes(v)) out.push(v);
  for (const g of HOME_GROUPS) if (!out.includes(g)) out.push(g);
  return out;
}
export function moveGroup(order: readonly HomeGroupId[], id: HomeGroupId, dir: 1 | -1): HomeGroupId[] {
  const i = order.indexOf(id);
  const j = i + dir;
  const out = [...order];
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
/** la prima volta è aperto solo «Oggi» */
export function normalizeOpen(saved: unknown): Record<HomeGroupId, boolean> {
  const s = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : null;
  return Object.fromEntries(HOME_GROUPS.map((g) => [g, s ? s[g] === true : g === "oggi"])) as Record<HomeGroupId, boolean>;
}

export type NowItem = { id: "serie" | "inviti" | "note" | "attrezzatura"; title: string; text: string; cta: string };
/** le cose da fare adesso, la più urgente per prima (la prossima gara è già in alto, nel gioco: qui non si ripete) */
export function nowItems(input: { invites: number; notes: number; gearMissing: boolean; /** serie di settimane in corso e giorni di tiro che mancano questa settimana per tenerla */ streak?: { weeks: number; missing: number } }): NowItem[] {
  const out: NowItem[] = [];
  const st = input.streak;
  if (st && st.weeks > 0 && st.missing > 0) out.push({ id: "serie", title: `Tieni la serie di ${st.weeks} ${st.weeks === 1 ? "settimana" : "settimane"}`, text: st.missing === 1 ? "Ti manca un giorno di tiro entro domenica." : `Ti mancano ${st.missing} giorni di tiro entro domenica.`, cta: "Allenati" });
  if (input.invites > 0) out.push({ id: "inviti", title: input.invites === 1 ? "1 invito a una sfida" : `${input.invites} inviti a sfide`, text: "Qualcuno della compagnia ti ha sfidato: accetta o lascia.", cta: "Guarda" });
  if (input.notes > 0) out.push({ id: "note", title: input.notes === 1 ? "1 nota da sistemare" : `${input.notes} note da sistemare`, text: "Te le sei segnate tu in allenamento o in gara.", cta: "Apri" });
  if (input.gearMissing) out.push({ id: "attrezzatura", title: "Scegli l'attrezzatura principale", text: "La vedi sull'arciere e all'inizio di ogni allenamento.", cta: "Scegli" });
  return out;
}
