/** Fase del tiro al tempo t (per l'etichetta sopra la figura) e inizi delle fasi (tacche sulla barra del video). */
export type PhaseSpan = { name: string; from: number; to: number };
export type ShotSpan = { phases: PhaseSpan[] };

export function phaseAt(shots: ShotSpan[], t: number): { name: string; shot: number } | null {
  for (let i = 0; i < shots.length; i++) {
    for (const p of shots[i].phases) if (t >= p.from && t < p.to) return { name: p.name, shot: i + 1 };
  }
  return null;
}

export function phaseMarks(shots: ShotSpan[], duration: number): number[] {
  if (!(duration > 0)) return [];
  const out: number[] = [];
  for (const s of shots) for (const p of s.phases) if (p.from >= 0 && p.from <= duration) out.push(Math.round((p.from / duration) * 1000) / 1000);
  return out;
}
