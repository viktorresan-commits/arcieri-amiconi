/**
 * Quanto ogni fotogramma è «dentro un tiro» (dall'alzata al rilascio, la freccia è sulla corda): 1 dentro,
 * poi si spegne piano in `fade` secondi prima dell'alzata e dopo il rilascio, 0 lontano dal tiro.
 * Null se nel filmato non c'è nessun tiro riconosciuto (allora valgono le regole di sempre).
 *
 * Serve alle regole dell'ancoraggio: «la mano tocca il viso» si capiva solo dalla posizione, e scattava
 * anche quando la mano della corda, scendendo dopo il tiro, passava davanti al collo. Lì spostava il gomito
 * come all'ancoraggio per qualche fotogramma, e il gomito saltava di 17-20 cm.
 */
export function shotGate(frames: { t: number; armed?: boolean }[], fade = 0.3): number[] | null {
  const armedAt = frames.filter((f) => f.armed).map((f) => f.t);
  if (!armedAt.length) return null;
  return frames.map((f) => {
    if (f.armed) return 1;
    let best = 0;
    for (const t of armedAt) {
      const d = Math.abs(t - f.t);
      if (d < fade) best = Math.max(best, 1 - d / fade);
    }
    return best;
  });
}
