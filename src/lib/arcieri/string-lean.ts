/**
 * In trazione, se il corpo ricostruito porta la corda dentro il petto, il busto si scosta un poco in profondità.
 * La testa e le mani no: all'ancoraggio la mano della corda tocca il viso, e se la testa se ne andava con il busto
 * (fino a 5 cm) la mano restava per aria accanto alla testa e il corpo scivolava di lato durante la tenuta.
 */
/** al più 2,5 cm: con la testa ferma, oltre le spalle le scivolerebbero sotto */
export const LEAN_CAP = 0.025;
/** aria tra corda e petto che si cerca (prima 3 cm: la corda il petto lo sfiora davvero) */
export const STRING_AIR = 0.012;

/** quanto il punto i (indici della posa) segue lo spostamento del busto */
export function leanWeight(i: number): number {
  if (i === 11 || i === 12) return 1;
  if (i === 13 || i === 14) return 0.5;
  if (i === 23 || i === 24) return 0.6;
  if (i === 25 || i === 26) return 0.25;
  return 0;
}
