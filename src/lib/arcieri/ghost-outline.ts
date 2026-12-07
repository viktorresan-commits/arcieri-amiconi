/**
 * Contorno di una silhouette: le celle piene che toccano una cella vuota (o il margine), come coppie x, y.
 * Serve a disegnare la postura corretta in trasparenza sopra la sagoma dell'arciere.
 */
export function maskEdges(mask: Uint8Array, W: number, H: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]) out.push(x, y);
    }
  }
  return out;
}

/**
 * Contorno della sagoma corretta solo dove si scosta dalla tua: le celle di bordo di `fixed` che non hanno un bordo
 * di `own` entro `r` celle. Dove la postura è già giusta non si disegna niente, così si vede solo cosa cambia.
 */
export function diffEdges(own: Uint8Array, fixed: Uint8Array, W: number, H: number, r: number): number[] {
  const near = new Uint8Array(W * H);
  const e0 = maskEdges(own, W, H);
  // bordo della tua sagoma allargato di r celle (prima in orizzontale, poi in verticale)
  const row = new Uint8Array(W * H);
  for (let i = 0; i < e0.length; i += 2) {
    const y = e0[i + 1];
    for (let x = Math.max(0, e0[i] - r); x <= Math.min(W - 1, e0[i] + r); x++) row[y * W + x] = 1;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!row[y * W + x]) continue;
      for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++) near[yy * W + x] = 1;
    }
  }
  const e1 = maskEdges(fixed, W, H);
  const out: number[] = [];
  for (let i = 0; i < e1.length; i += 2) if (!near[e1[i + 1] * W + e1[i]]) out.push(e1[i], e1[i + 1]);
  return out;
}
