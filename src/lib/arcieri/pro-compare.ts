/**
 * Confronto fra l'analisi di adesso e l'ultima salvata: di quanto è cambiato il punteggio, quali zone sono
 * migliorate o peggiorate (almeno 4 punti: sotto è rumore della ripresa) e cosa non viene più segnalato.
 */
export type ProNow = { total: number; areas: { id: string; label: string; score: number | null }[]; issues: string[] };
export type ProLast = { total: number; areas: Record<string, number | null>; issues: string[] };
export type ProDelta = { total: number; better: { label: string; d: number }[]; worse: { label: string; d: number }[]; fixed: string[] };

const MIN = 4;

export function compareWithLast(now: ProNow, last: ProLast | null | undefined): ProDelta | null {
  if (!last || !last.total || !Object.keys(last.areas ?? {}).length) return null;
  const moved: { label: string; d: number }[] = [];
  for (const a of now.areas) {
    const before = last.areas[a.id];
    if (a.score == null || before == null) continue;
    const d = Math.round(a.score - before);
    if (Math.abs(d) >= MIN) moved.push({ label: a.label, d });
  }
  const better = moved.filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 3);
  const worse = moved.filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 3);
  const fixed = (last.issues ?? []).filter((t) => !now.issues.includes(t)).slice(0, 4);
  return { total: Math.round(now.total - last.total), better, worse, fixed };
}
