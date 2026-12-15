/**
 * Il tempo di un allenamento da mostrare (ms). Chi non avvia il cronometro salvava «00:00» anche dopo un'ora al
 * campo: in quel caso vale il tempo dall'inizio alla fine. Oltre le sei ore non è un allenamento ma una bozza
 * lasciata aperta e chiusa dopo: lì non si inventa niente.
 */
const MAX_SPAN_MS = 6 * 60 * 60 * 1000;

export function sessionTime(s: { durationMs: number; startedAt: string; endedAt: string | null }): number {
  if (s.durationMs > 0) return s.durationMs;
  if (!s.endedAt) return 0;
  const span = new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime();
  return span > 0 && span <= MAX_SPAN_MS ? span : 0;
}
