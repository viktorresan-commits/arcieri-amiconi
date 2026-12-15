/**
 * Il busto di una persona non si accorcia. Quando qualcosa copre l'obiettivo (una mano che passa davanti) i punti
 * della parte alta del corpo scendono tutti insieme di una decina di centimetri mentre le anche restano dove sono:
 * nel corpo disegnato il busto si schiacciava del 17% per mezzo secondo. Qui la lunghezza è quella dell'arciere
 * (la mediana sull'intero video) e la parte alta torna al suo posto lungo il busto. Chi si piega un poco verso la
 * camera si vede più corto davvero: dentro quei limiti (dal 6% in meno al 3% in più) non si tocca niente.
 */
type V3 = [number, number, number];

const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const SHORT = 0.94;
const LONG = 1.03;

/** la lunghezza del busto dell'arciere (m), dal centro delle anche al centro delle spalle; null con meno di 16 fotogrammi */
export function torsoLengthOf(frames: (Record<number, V3> | null | undefined)[]): number | null {
  const v: number[] = [];
  for (const J of frames) {
    if (!J?.[11] || !J[12] || !J[23] || !J[24]) continue;
    const s = mid(J[11], J[12]);
    const h = mid(J[23], J[24]);
    v.push(Math.hypot(s[0] - h[0], s[1] - h[1], s[2] - h[2]));
  }
  if (v.length < 16) return null;
  v.sort((x, y) => x - y);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
}

/** di quanto spostare la parte alta del corpo (tutto tranne anche e gambe) perché il busto torni nei limiti; null se va già bene */
export function torsoShift(J: Record<number, V3>, length: number): V3 | null {
  if (!J[11] || !J[12] || !J[23] || !J[24]) return null;
  const s = mid(J[11], J[12]);
  const h = mid(J[23], J[24]);
  const u: V3 = [s[0] - h[0], s[1] - h[1], s[2] - h[2]];
  const l = Math.hypot(u[0], u[1], u[2]);
  if (l < 0.05) return null;
  const want = Math.max(length * SHORT, Math.min(length * LONG, l));
  if (want === l) return null;
  const k = (want - l) / l;
  return [u[0] * k, u[1] * k, u[2] * k];
}
