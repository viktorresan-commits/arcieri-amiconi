/**
 * Pausa dell'arciere animato mentre si tocca o si scorre l'editor: ridisegnarlo tutto a ogni fotogramma tiene
 * occupato il telefono proprio quando deve rispondere al dito. Fermo per un attimo, riparte da solo.
 */
let heldUntil = 0;
const clock = () => (typeof performance !== "undefined" ? performance.now() : 0);

export function holdAnimations(ms: number, now = clock()) {
  heldUntil = Math.max(heldUntil, now + ms);
}
export function animHeld(now = clock()) {
  return now < heldUntil;
}
