/**
 * Quanto il gomito della corda è tirato sul prolungamento della freccia (0-1). k: quanto la mano è in presa sulla
 * corda; dist: distanza fra cocca e impugnatura (m). Sotto i 20 cm la corda è ferma al suo posto e la linea non
 * conta; prima a 20 cm il peso passava da zero a pieno in un fotogramma e all'inizio della trazione il gomito
 * disegnato saltava di 17-19 cm, per tornare indietro pochi fotogrammi dopo. Ora cresce piano fra 20 e 30 cm.
 */
export function drawLineWeight(k: number, dist: number): number {
  const grip = Math.max(0, Math.min(1, (k - 0.3) / 0.4));
  const t = Math.max(0, Math.min(1, (dist - 0.2) / 0.1));
  return grip * t * t * (3 - 2 * t);
}
