/**
 * Il verso delle dita della mano della corda, portato dentro al piano della corda.
 *
 * Nel video la mano resta in quel piano: seguendo solo l'avambraccio le dita entravano nello schermo di una
 * ventina di gradi e la mano sembrava girata. Sta in un file suo, senza altri pezzi del disegno, così si può
 * provare da sola.
 */
export type V3f = [number, number, number];

const dot = (a: V3f, b: V3f) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3f): V3f => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** F = verso delle dita, out = perpendicolare al piano della corda, k = quanto rientrare (da 0 a 1) */
export function flatToString(F: V3f, out: V3f, k: number): V3f {
  const f = norm(F);
  if (k <= 0) return f;
  const o = norm(out);
  const d = dot(f, o);
  const fl = norm([f[0] - o[0] * d, f[1] - o[1] * d, f[2] - o[2] * d]);
  return norm([f[0] * (1 - k) + fl[0] * k, f[1] * (1 - k) + fl[1] * k, f[2] * (1 - k) + fl[2] * k]);
}
