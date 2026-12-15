/**
 * Il nome cercato nelle classifiche delle gare GIÀ FATTE, lette dal portale FITAST e salvate per tutti
 * (campionato in corso e archivio): in quali gare c'è, in che categoria, a che posto e con quanti punti.
 * Si risponde subito, senza rileggere il portale. Le categorie trovate servono poi a cercarlo sul portale
 * nelle gare non ancora salvate. Senza rete né database: si prova da solo.
 */
export type SavedRow = { place: number | null; name: string; team: string; score: number | null; camp: number | null };
export type SavedTable = { gara_id: string; gara_title: string; held_on: string | null; category: string; rows: SavedRow[]; /** righe della classifica intera, se qui ce ne sono solo alcune */ total?: number };
export type PastHit = { garaId: string; title: string; day: string; category: string; place: number | null; name: string; team: string; score: number | null; camp: number | null; /** arcieri in quella classifica */ total: number };

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const letters = (s: string) => s.replace(/[^A-Z]+/g, " ").trim();

/** le parole cercate come le tiene l'indice dell'archivio: maiuscole, senza accenti, solo lettere, almeno due */
export function indexWords(q: string): string[] {
  return [...new Set(letters(strip(q)).split(" ").filter((w) => w.length > 1))];
}

/** il nome scritto in due modi (D'ANGELO come «D ANGELO» e come «DANGELO»), per trovarlo comunque lo si scriva */
const haystack = (name: string) => {
  const up = strip(name);
  return ` ${letters(up)} ${letters(up.replace(/['’`]/g, ""))} `;
};

/**
 * Le righe delle classifiche salvate il cui nome contiene tutte le parole cercate (in qualunque ordine),
 * una per arciere e per gara (nella categoria più precisa), dalla gara più recente. Più le categorie in cui
 * il nome compare, dalla più frequente.
 */
export function pastHits(tables: readonly SavedTable[], q: string, limit = 60): { hits: PastHit[]; combos: string[] } {
  const words = indexWords(q);
  if (!words.length) return { hits: [], combos: [] };
  const best = new Map<string, PastHit>();
  const seen = new Map<string, number>();
  const parts = (c: string) => c.split("·").filter((x) => x.trim()).length;
  for (const t of tables) {
    const rows = Array.isArray(t.rows) ? t.rows : [];
    for (const r of rows) {
      const name = String(r?.name ?? "");
      if (!name) continue;
      const hay = haystack(name);
      if (!words.every((w) => hay.includes(w))) continue;
      const category = String(t.category ?? "");
      seen.set(category, (seen.get(category) ?? 0) + 1);
      const hit: PastHit = {
        garaId: String(t.gara_id ?? ""),
        title: String(t.gara_title ?? ""),
        day: String(t.held_on ?? "").slice(0, 10),
        category,
        place: r.place ?? null,
        name,
        team: String(r.team ?? ""),
        score: r.score ?? null,
        camp: r.camp ?? null,
        total: Number(t.total) || rows.length,
      };
      const key = `${hit.garaId}|${hit.day}|${letters(strip(name))}|${letters(strip(hit.team))}`;
      const old = best.get(key);
      // la categoria più precisa (MESSERE · TRADIZIONALE prima di MESSERE)
      if (!old || parts(category) > parts(old.category) || (parts(category) === parts(old.category) && category.length > old.category.length)) best.set(key, hit);
    }
  }
  const hits = [...best.values()]
    .sort((a, b) => b.day.localeCompare(a.day) || Number(b.garaId) - Number(a.garaId) || (a.place ?? 9999) - (b.place ?? 9999) || a.name.localeCompare(b.name, "it"))
    .slice(0, Math.max(1, limit));
  const combos = [...seen.entries()].filter(([c]) => c.trim()).sort((a, b) => b[1] - a[1] || parts(b[0]) - parts(a[0])).map(([c]) => c).slice(0, 6);
  return { hits, combos };
}
