/** Quello che il browser dice della rete (navigator.connection): non tutti lo dicono. */
export type NetInfo = { type?: string; saveData?: boolean; effectiveType?: string };

/**
 * Prima di scaricare un modello pesante si chiede solo quando costa davvero: rete del telefono
 * o risparmio dati attivo, e il modello non è ancora in memoria. Se il browser non dice che rete è
 * (effectiveType "4g" vale anche per il Wi-Fi) non si disturba.
 */
export function askBeforeDownload(net: NetInfo | undefined, cached: boolean): boolean {
  if (cached || !net) return false;
  return net.saveData === true || net.type === "cellular";
}

/**
 * Scaricare il modello da soli, in sottofondo, appena si apre l'Analisi del gesto: solo quando non costa niente
 * (Wi-Fi o cavo dichiarati dal browser, senza risparmio dati) e non è già sul telefono. Se il browser non dice che
 * rete è non si scarica: 60 MB all'insaputa di chi è sulla rete del telefono no.
 */
export function prefetchInBackground(net: NetInfo | undefined, cached: boolean): boolean {
  if (cached || !net || net.saveData === true) return false;
  return net.type === "wifi" || net.type === "ethernet";
}

export function netInfo(): NetInfo | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetInfo }).connection;
}
