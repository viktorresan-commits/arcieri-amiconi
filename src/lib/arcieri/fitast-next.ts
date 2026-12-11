/**
 * Il nome cercato nelle piazzole delle PROSSIME gare (lette dal portale e salvate per tutti): in quale
 * piazzola tira e con chi. Le classifiche esistono solo per le gare fatte: per quelle da fare c'è solo questo.
 */
// come norm di fitast-nav (qui da solo: questo file si prova senza altri pezzi)
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

export type PzRow = { place: number | null; name: string; team: string };
export type NextHit = { piazzola: number | null; name: string; team: string; mates: { name: string; team: string }[] };

/** le righe il cui nome contiene tutte le parole cercate (in qualunque ordine), ognuna con i compagni di piazzola */
export function nextPiazzolaHits(rows: readonly PzRow[], q: string): NextHit[] {
  const words = norm(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  const mine = rows.filter((r) => {
    const name = ` ${norm(r.name)} `;
    return words.every((w) => name.includes(w));
  });
  return mine.map((m) => ({
    piazzola: m.place,
    name: m.name,
    team: m.team,
    // senza numero di piazzola non si sa con chi: nessun compagno
    mates: m.place == null ? [] : rows.filter((r) => r !== m && r.place === m.place).map((r) => ({ name: r.name, team: r.team })),
  }));
}
