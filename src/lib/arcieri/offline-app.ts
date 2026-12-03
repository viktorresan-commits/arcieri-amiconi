/**
 * Copia dell'app sul telefono (public/sw.js): si registra all'avvio e, qualche secondo dopo che l'app
 * è partita con la rete, si aggiorna scaricando solo i file nuovi. Così al campo si apre anche senza rete.
 */
import { isNativeApp } from "./native";

const PAGES = "aa-pages";

export function startOfflineCopy() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (import.meta.env.DEV || window.location.protocol !== "https:") return;
  navigator.serviceWorker
    .register("/sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then((reg) => {
      const refresh = () => {
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (!navigator.onLine || saveData) return;
        // nell'app Android le pagine con la rete devono passare da Capacitor: la copia lo deve sapere
        const app = isNativeApp() || /; wv\)/.test(navigator.userAgent);
        reg.active?.postMessage({ type: "aa-precache", app });
      };
      // dopo l'avvio, per non rubare la rete alla prima pagina
      window.setTimeout(refresh, 8000);
      window.addEventListener("online", () => window.setTimeout(refresh, 3000));
    })
    .catch(() => {
      /* telefono o browser senza copia: l'app funziona come prima, solo con la rete */
    });
}

/** Uscendo dall'app: via anche le pagine tenute sul telefono. */
export function forgetOfflinePages() {
  try {
    // anche il segno dell'ultimo aggiornamento, così al prossimo accesso le pagine si riprendono subito
    if (typeof caches !== "undefined") void Promise.all([caches.delete(PAGES), caches.delete("aa-meta")]);
  } catch {
    /* niente */
  }
}
