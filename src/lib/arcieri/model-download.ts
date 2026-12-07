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

export function netInfo(): NetInfo | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetInfo }).connection;
}
