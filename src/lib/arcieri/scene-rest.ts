/** quello che serve di un riquadro: metterci un segno e trovare i disegni che contiene */
type Box = {
  toggleAttribute(name: string, force: boolean): boolean;
  querySelectorAll(selector: string): Iterable<unknown>;
};

/**
 * Ferma le animazioni di un riquadro che non si vede (away = true) e le fa ripartire quando torna.
 * Quelle dei fogli di stile si fermano con il segno «data-away» sul riquadro (vedi styles.css); quelle
 * scritte dentro i disegni (le ali degli uccelli) vanno fermate disegno per disegno.
 * Una scena fuori dallo schermo continuava ad animarsi e teneva occupato il telefono.
 */
export function restScene(box: Box, away: boolean) {
  box.toggleAttribute("data-away", away);
  for (const svg of box.querySelectorAll("svg")) {
    try {
      const s = svg as { pauseAnimations(): void; unpauseAnimations(): void };
      if (away) s.pauseAnimations();
      else s.unpauseAnimations();
    } catch {
      /* browser senza animazioni nei disegni: resta il segno */
    }
  }
}
