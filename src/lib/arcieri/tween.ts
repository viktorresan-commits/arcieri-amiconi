/**
 * Avanzamento di un'animazione a tempo, sempre fra 0 e 1. L'ora che arriva con requestAnimationFrame è quella
 * d'inizio del fotogramma e può venire qualche millisecondo PRIMA dell'ora letta alla partenza: senza il limite in
 * basso il primo avanzamento usciva negativo. Nei grafici della Balistica quel valore sceglieva un punto della
 * curva che non esiste e la pagina si chiudeva in errore (toccando «Grafici», a volte sì e a volte no).
 */
export function tween01(now: number, start: number, ms: number): number {
  const k = (now - start) / ms;
  return k >= 0 && k < 1 ? k : k < 0 ? 0 : 1;
}
