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

/**
 * Omero e avambraccio dell'arciere da come si VEDONO nel video (x e y, senza la profondità): un osso di scorcio
 * sembra più corto, mai più lungo, quindi è lungo quanto il più lungo che si vede — il 95° percentile, per non
 * credere a un punto saltato — nel braccio che si vede meglio. Serve a decidere le profondità: con un osso creduto
 * più lungo del vero (prima: una proporzione fissa del busto, fino al 18% in più) il gomito era obbligato a stare
 * 20 cm davanti o dietro anche col braccio nel piano del video, e quando cambiava lato attraversava il corpo.
 * `prior`: le proporzioni del corpo disegnato; il risultato resta fra l'85% e il 110% di quelle (un video ripreso
 * lungo la linea di tiro può non mostrare mai il braccio per intero).
 */
export function armBonesSeen(frames: (Record<number, V3> | null | undefined)[], prior: ArmBones): ArmBones {
  const ua: number[][] = [[], []];
  const fa: number[][] = [[], []];
  const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const J of frames) {
    if (!J) continue;
    for (const [k, [s, e, w]] of ([[11, 13, 15], [12, 14, 16]] as const).entries()) {
      if (J[s] && J[e]) ua[k].push(flat(J[s], J[e]));
      if (J[e] && J[w]) fa[k].push(flat(J[e], J[w]));
    }
  }
  const p95 = (v: number[]) => {
    const s = [...v].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.round(0.95 * (s.length - 1)))];
  };
  const longest = (arms: number[][]) => {
    const ok = arms.filter((v) => v.length >= 16).map(p95);
    return ok.length ? Math.max(...ok) : null;
  };
  const fit = (seen: number | null, body: number) => (seen == null ? body : Math.max(body * 0.85, Math.min(body * 1.1, seen)));
  return { ua: fit(longest(ua), prior.ua), fa: fit(longest(fa), prior.fa) };
}
