import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

/**
 * Figure vettoriali «fotografate» in un'immagine. Nelle schede degli arcieri ogni figura è un disegno di
 * 1000-2000 forme: con 16 iscritti la pagina ne aveva 36 000 e il telefono si fermava per secondi (schede
 * disegnate a metà). Ogni figura si disegna una volta sola, fuori dalla pagina e una alla volta, e diventa
 * un'immagine piccola, tenuta anche per le visite dopo (IndexedDB): nella pagina resta un solo elemento.
 */

const VERSION = 1;
/** immagini pronte: chiave completa → indirizzo dell'immagine */
const mem = new Map<string, string>();
/** l'ultima immagine fatta per una figura (qualunque misura): si mostra subito quando la scheda torna */
const lastById = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
/** immagini esterne dentro il disegno, già convertite (un'immagine SVG non può caricarle da sé) */
const inlined = new Map<string, Promise<string | null>>();

let dbP: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbP) return dbP;
  dbP = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open("aa-snap", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("img")) req.result.createObjectStore("img");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbP;
}

async function idbGet(key: string): Promise<Blob | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const r = d.transaction("img", "readonly").objectStore("img").get(key);
      r.onsuccess = () => resolve(r.result instanceof Blob ? r.result : null);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, blob: Blob) {
  const d = await db();
  if (!d) return;
  try {
    const st = d.transaction("img", "readwrite").objectStore("img");
    // senza crescere all'infinito: oltre 600 immagini (aspetti cambiati, altri telefoni) si riparte da capo
    const c = st.count();
    c.onsuccess = () => {
      if (c.result > 600) st.clear();
      st.put(blob, key);
    };
  } catch {
    /* niente: resta in memoria */
  }
}

function toDataUrl(href: string): Promise<string | null> {
  let p = inlined.get(href);
  if (!p) {
    p = fetch(href)
      .then((r) => (r.ok ? r.blob() : null))
      .then(
        (b) =>
          b &&
          new Promise<string | null>((resolve) => {
            const fr = new FileReader();
            fr.onload = () => resolve(typeof fr.result === "string" ? fr.result : null);
            fr.onerror = () => resolve(null);
            fr.readAsDataURL(b);
          }),
      )
      .catch(() => null);
    inlined.set(href, p);
  }
  return p;
}

function loadImg(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.decoding = "async";
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("immagine"));
    i.src = url;
  });
}

/** disegna l'elemento (uno o più <svg> che riempiono il riquadro) in un'immagine w×h (pixel CSS) */
async function rasterize(el: ReactElement, w: number, h: number): Promise<Blob | null> {
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    flushSync(() => root.render(el));
    const svgs = Array.from(host.children).filter((n): n is SVGSVGElement => n instanceof SVGSVGElement);
    if (!svgs.length) return null;
    const scale = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const W = Math.max(1, Math.round(w * scale));
    const H = Math.max(1, Math.round(h * scale));
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    for (const svg of svgs) {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      for (const im of Array.from(clone.querySelectorAll("image"))) {
        const href = im.getAttribute("href") || im.getAttribute("xlink:href") || "";
        if (!href || href.startsWith("data:")) continue;
        const d = await toDataUrl(new URL(href, location.href).href);
        // un'immagine che non si riesce a portare dentro mancherebbe: meglio il disegno dal vivo
        if (!d) return null;
        im.setAttribute("href", d);
        im.removeAttribute("xlink:href");
      }
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(W));
      clone.setAttribute("height", String(H));
      clone.removeAttribute("class");
      clone.removeAttribute("style");
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
      try {
        ctx.drawImage(await loadImg(url), 0, 0, W, H);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const webp = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/webp", 0.92));
    if (webp && webp.type === "image/webp") return webp;
    return await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
  } finally {
    root.unmount();
  }
}

/** il prossimo disegno quando il telefono è libero (dopo lo scorrimento e i tocchi), al più tardi tra poco */
function later(f: () => void) {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 500 });
  else setTimeout(f, 60);
}

type Job = { key: string; make: () => ReactElement; w: number; h: number; done: (url: string | null) => void };
const queue: Job[] = [];
let running = false;

/** una figura alla volta, con una pausa tra l'una e l'altra: intanto la pagina scorre */
function pump() {
  if (running) return;
  const job = queue.shift();
  if (!job) return;
  running = true;
  rasterize(job.make(), job.w, job.h)
    .then((blob) => {
      if (!blob) return job.done(null);
      void idbPut(job.key, blob);
      job.done(URL.createObjectURL(blob));
    })
    .catch(() => job.done(null))
    .finally(() => {
      running = false;
      later(pump);
    });
}

/** impronta corta della descrizione (l'aspetto intero può essere lungo): due FNV-1a a 32 bit */
function hash(text: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function snapshotKey(id: string, w: number, h: number) {
  const dpr = typeof window === "undefined" ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  return `v${VERSION}|${hash(id)}|${Math.round(w)}x${Math.round(h)}@${dpr.toFixed(2)}`;
}

/** l'immagine già pronta di una figura, se c'è (anche di un'altra misura): per mostrarla subito */
export function lastSnapshot(id: string) {
  return lastById.get(id);
}

/** l'immagine della figura alla misura data: dalla memoria, dal telefono o disegnata ora (null: non si può) */
export function requestSnapshot(id: string, make: () => ReactElement, w: number, h: number): Promise<string | null> {
  const key = snapshotKey(id, w, h);
  const ready = mem.get(key);
  if (ready) return Promise.resolve(ready);
  let p = pending.get(key);
  if (!p) {
    p = idbGet(key)
      .then((blob) => {
        if (blob) return URL.createObjectURL(blob);
        return new Promise<string | null>((resolve) => {
          queue.push({ key, make, w, h, done: resolve });
          later(pump);
        });
      })
      .then((url) => {
        pending.delete(key);
        if (url) {
          mem.set(key, url);
          lastById.set(id, url);
        }
        return url;
      });
    pending.set(key, p);
  }
  return p;
}
