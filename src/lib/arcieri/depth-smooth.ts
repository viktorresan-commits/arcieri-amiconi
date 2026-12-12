const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Liscia nel tempo una profondità (un valore per fotogramma, null dove manca) con una campana larga `sigma`
 * fotogrammi. Sullo schermo non cambia niente: si tocca solo la profondità.
 *
 * Un salto vero c'è solo al rilascio: tra due fotogrammi a cavallo di un rilascio i valori lontani (oltre 6-12 cm)
 * non si mescolano. `releases` sono gli indici dell'ultimo fotogramma con la freccia sulla corda; null se i tiri
 * non si conoscono, e allora il salto si rispetta ovunque, come si è sempre fatto.
 * Prima il salto si rispettava ovunque anche con i tiri noti: un gomito che scendeva veloce dopo il tiro
 * diventava uno scalino di 12 cm in un fotogramma.
 */
export function smoothDepth(z: (number | null)[], sigma: number, releases: number[] | null): (number | null)[] {
  const R = Math.ceil(sigma * 2.5);
  const across = (i: number, j: number) => {
    if (!releases) return true;
    const lo = Math.min(i, j);
    const hi = Math.max(i, j);
    return releases.some((r) => r >= lo && r < hi);
  };
  return z.map((z0, i) => {
    if (z0 == null) return null;
    let acc = 0;
    let ws = 0;
    for (let k = -R; k <= R; k++) {
      const v = z[i + k];
      if (v == null) continue;
      const edge = across(i, i + k) ? clamp01((0.12 - Math.abs(v - z0)) / 0.06) : 1;
      const w = Math.exp((-0.5 * k * k) / (sigma * sigma)) * edge;
      if (w <= 0) continue;
      acc += v * w;
      ws += w;
    }
    return ws > 0 ? acc / ws : z0;
  });
}
