/**
 * Le decisioni della ricerca del nome sul portale FITAST che non hanno bisogno della rete: quali gare si
 * sanno già da fare, in che ordine leggere quelle nuove, quando l'elenco delle gare non serve, in quante
 * categorie cercare e quando una gara senza il nome si può non rileggere più. Si prova da solo.
 */
export type CalGara = { startsOn: string; fitast?: { garaId?: string | null } | null };

/** i numeri FITAST delle gare del calendario dell'app, per giorno (aaaa-mm-gg) */
export function idsByDay(comps: readonly CalGara[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of comps) {
    const id = String(c.fitast?.garaId ?? "");
    const day = String(c.startsOn ?? "").slice(0, 10);
    if (!/^\d{3,6}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const list = out.get(day) ?? [];
    if (!list.includes(id)) list.push(id);
    out.set(day, list);
  }
  return out;
}

/**
 * La data già nota di una gara, per numero: quella vista sul portale nelle ricerche di prima; dal calendario
 * dell'app ci si fida solo per le gare ancora da fare (così non si aprono), quelle fatte si leggono dal portale.
 */
export function knownDay(id: string, learned: Readonly<Record<string, string>>, calendar: ReadonlyMap<string, string>, today: string): string {
  if (learned[id]) return learned[id];
  const c = calendar.get(id) ?? "";
  return c > today ? c : "";
}

/** le gare nuove si leggono dalla più recente; a pari data dal numero più alto; quelle senza data per ultime */
export function newestFirst<T extends { id: string; date: string | null }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => Number(Boolean(b.date)) - Number(Boolean(a.date)) || (b.date ?? "").localeCompare(a.date ?? "") || Number(b.id) - Number(a.id));
}

/**
 * L'elenco delle gare non apre le classifiche (due gare di fila a vuoto e nessuna aperta): si smette di
 * provarle una per una e si passa a leggerle per numero. Con il campionato scelto no: lì di ogni gara si
 * cerca il numero.
 */
export function listStuck(fails: number, opened: number, oneSeason: boolean): boolean {
  return !oneSeason && opened === 0 && fails >= 2;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
/** una categoria (es. MESSERE · TRADIZIONALE) come chiave: senza badare a maiuscole, accenti e spazi */
export const comboKey = (texts: readonly string[]) => texts.map(norm).join("|");

/** scansione per numero senza sapere dove il nome gareggia: gare lette in tutte le categorie prima di ridurle */
export const COLD_GARE = 3;

/**
 * In quali categorie cercare il nome in una gara (oltre a quella già mostrata dalla pagina).
 * `all`: le altre categorie, già in ordine di probabilità. `known`: le chiavi delle categorie in cui il nome è
 * già comparso (in questa ricerca o nelle classifiche salvate). `shown`: la chiave di quella mostrata.
 * `cold`: non si sa ancora dove gareggia e si è all'inizio della scansione.
 */
export function comboPlan<T extends { texts: string[] }>(all: readonly T[], o: { scanning: boolean; known: readonly string[]; shown: string; cold: boolean }): T[] {
  // gara scelta o campionato scelto: tutte, finché il nome compare
  if (!o.scanning) return [...all];
  const known = new Set(o.known);
  if (known.size) {
    const mine = all.filter((c) => known.has(comboKey(c.texts)));
    // dove gareggia di solito: basta quello (se è la categoria mostrata e non c'è, restano le altre sue)
    if (mine.length || known.has(o.shown)) return mine.slice(0, 3);
  }
  return o.cold ? [...all] : all.slice(0, 4);
}

/**
 * Una gara letta senza trovare il nome si può non rileggere nelle ricerche dopo solo se l'assenza è sicura:
 * provate tutte le categorie, oppure guardato nelle categorie in cui il nome gareggia.
 */
export function absenceSure(s: { tried: number; total: number; knownChecked: boolean }): boolean {
  return s.knownChecked || s.tried >= s.total;
}

const GARA_ID = /^\d{3,6}$/;

/**
 * I numeri che possono essere la gara di un giorno (l'elenco del portale spesso non li scrive): prima quelli
 * già visti sul portale, poi quelli del calendario dell'app. La memoria del telefono si perde reinstallando
 * l'app; il calendario no.
 */
export function sameDayIds(day: string, learned: Readonly<Record<string, string>>, calendar: ReadonlyMap<string, string>): string[] {
  if (!day) return [];
  const out: string[] = [];
  const add = (id: string, d: string) => {
    if (d === day && GARA_ID.test(id) && !out.includes(id)) out.push(id);
  };
  for (const [id, d] of Object.entries(learned)) add(id, d);
  for (const [id, d] of calendar) add(id, d.slice(0, 10));
  return out;
}

/**
 * Da quale numero partire per cercare, fra i numeri vicini, la gara di un giorno: da quella nota (dal portale o
 * dal calendario) con la data più vicina; `seed` se non se ne conosce nessuna.
 */
export function nearestId(day: string, learned: Readonly<Record<string, string>>, calendar: ReadonlyMap<string, string>, seed: number): number {
  const t = Date.parse(day);
  if (!Number.isFinite(t)) return seed;
  let best = seed;
  let gap = Infinity;
  const look = (id: string, d: string) => {
    const x = Date.parse(d.slice(0, 10));
    if (!GARA_ID.test(id) || !Number.isFinite(x)) return;
    const g = Math.abs(x - t);
    if (g < gap) [best, gap] = [Number(id), g];
  };
  for (const [id, d] of Object.entries(learned)) look(id, d);
  for (const [id, d] of calendar) look(id, d);
  return best;
}

/**
 * Il numero provato è davvero la gara di quella riga dell'elenco? Se il numero lo scrive l'elenco del portale,
 * sì. Se viene dal calendario dell'app o dalle gare già viste (stesso giorno), la classifica aperta deve portare
 * la stessa data: una gara spostata o due gare vicine aprirebbero la classifica di un'altra.
 */
export function sameGara(o: { fromList: boolean; pageDay: string | null; listDay: string | null }): boolean {
  if (o.fromList) return true;
  return Boolean(o.pageDay) && Boolean(o.listDay) && o.pageDay === o.listDay;
}
