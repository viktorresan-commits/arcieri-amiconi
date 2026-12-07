/**
 * Con quale analisi confrontare quella aperta: la tua migliore (punteggio più alto, la più recente
 * a parità; le righe arrivano dalla più recente). Se quella aperta è già la migliore, la seconda.
 */
export function bestToCompare(rows: { id: number; score: number | null }[], openId: number): { id: number; score: number; openIsBest: boolean } | null {
  const open = rows.find((r) => r.id === openId);
  let best: { id: number; score: number } | null = null;
  for (const r of rows) {
    if (r.id === openId || r.score == null) continue;
    if (!best || r.score > best.score) best = { id: r.id, score: r.score };
  }
  if (!best) return null;
  return { ...best, openIsBest: open?.score != null && open.score >= best.score };
}
