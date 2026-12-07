/** Una segnalazione dell'app ripulita per essere salvata: campi corti, niente altro di quello che arriva. */
export type AppReport = { kind: string; url: string; extra: string; errs: string; ua: string };

const cut = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function cleanReport(text: string): AppReport | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = cut(r.kind, 24);
  if (!/^[a-z-]{2,24}$/.test(kind)) return null;
  // solo il percorso della pagina: niente parametri, che possono portare dati
  const url = cut(r.url, 120).split("?")[0].split("#")[0];
  const errs = Array.isArray(r.errs) ? r.errs.map((e) => cut(e, 300)).slice(-6).join(" | ") : "";
  return { kind, url, extra: cut(r.extra, 400), errs: errs.slice(0, 1200), ua: cut(r.ua, 200) };
}

/** oltre quanti millisecondi una richiesta è «lenta» e si segnala */
export const SLOW_MS = 6000;
/**
 * Nota per una richiesta lenta: quanto ha aspettato il telefono e quanto di quel tempo è lavoro del server
 * (il resto è rete o avvio a freddo). Null se non era lenta.
 */
export function slowNote(key: string, clientMs: number, serverMs: number | null | undefined, net?: string, rtt?: number | null): string | null {
  if (!(clientMs >= SLOW_MS)) return null;
  const s = (ms: number) => (ms / 1000).toFixed(1) + "s";
  return `${key}: telefono ${s(clientMs)}, server ${serverMs != null && Number.isFinite(serverMs) ? s(serverMs) : "?"} | rete ${net || "?"} rtt ${rtt == null ? "?" : rtt}`;
}
