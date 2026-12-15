/**
 * Le spalle di una persona non cambiano larghezza. Nei punti letti dal video la distanza fra le due spalle cambiava
 * dell'11-23% nello stesso filmato (la profondità sbaglia, e con le braccia alzate il punto della spalla scivola
 * lungo il braccio): nel corpo disegnato le clavicole si allungavano e si accorciavano. Qui la larghezza è una
 * sola, quella dell'arciere (la mediana sull'intero video), e in ogni fotogramma le due spalle si avvicinano o si
 * allontanano dal loro centro di quel poco che serve: la linea delle spalle resta inclinata e girata com'era.
 */
type V3 = [number, number, number];

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** la larghezza delle spalle dell'arciere (m): la mediana sull'intero video; null con meno di 16 fotogrammi */
export function shoulderWidthOf(frames: (Record<number, V3> | null | undefined)[]): number | null {
  const w: number[] = [];
  for (const J of frames) if (J?.[11] && J[12]) w.push(dist(J[11], J[12]));
  if (w.length < 16) return null;
  w.sort((x, y) => x - y);
  return w.length % 2 ? w[(w.length - 1) / 2] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2;
}

/** le due spalle alla larghezza data, attorno al loro centro; null se manca una spalla o sono sovrapposte */
export function rigidShoulders(J: Record<number, V3>, width: number): { 11: V3; 12: V3 } | null {
  const L = J[11];
  const R = J[12];
  if (!L || !R) return null;
  const w = dist(L, R);
  if (w < 0.05) return null;
  const k = width / w / 2;
  const m: V3 = [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2, (L[2] + R[2]) / 2];
  const h: V3 = [(L[0] - R[0]) * k, (L[1] - R[1]) * k, (L[2] - R[2]) * k];
  return { 11: [m[0] + h[0], m[1] + h[1], m[2] + h[2]], 12: [m[0] - h[0], m[1] - h[1], m[2] - h[2]] };
}
