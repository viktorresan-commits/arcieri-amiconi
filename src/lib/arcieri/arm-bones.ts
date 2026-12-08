/**
 * Omero e avambraccio dell'arciere, in metri: la mediana delle lunghezze nella posa risolta sull'intero video
 * (tutte e due le braccia insieme). In un singolo fotogramma la profondità sbaglia e l'omero «si vede» anche di
 * 12 cm; la mediana no. Il disegno tiene le ossa di questa misura per tutto il video.
 */
type V3 = [number, number, number];
export type ArmBones = { ua: number; fa: number };

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (v: number[]) => {
  const s = [...v].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export function armBonesOf(frames: (Record<number, V3> | null | undefined)[]): ArmBones | undefined {
  const ua: number[] = [];
  const fa: number[] = [];
  for (const J of frames) {
    if (!J) continue;
    for (const [s, e, w] of [[11, 13, 15], [12, 14, 16]] as const) {
      if (J[s] && J[e]) ua.push(dist(J[s], J[e]));
      if (J[e] && J[w]) fa.push(dist(J[e], J[w]));
    }
  }
  if (ua.length < 16 || fa.length < 16) return undefined;
  return { ua: Math.max(0.22, Math.min(0.38, median(ua))), fa: Math.max(0.2, Math.min(0.33, median(fa))) };
}
