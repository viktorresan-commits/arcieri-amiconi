/*
 * Arcieri Amiconi: copia dell'app sul telefono, così si apre anche senza rete (al campo, nei boschi).
 *
 * - I file dell'app (/assets: codice e stili, con il nome che cambia a ogni versione) si tengono sul
 *   telefono e si danno da lì: aprono prima anche con la rete.
 * - Le pagine: con la rete arrivano dal server (e se ne tiene una copia); senza rete, o con una rete che
 *   non risponde, si apre la copia. Nell'app Android con la rete la pagina passa sempre da Capacitor,
 *   che ci aggiunge il collegamento al telefono (foto, condivisione, accesso con Google). L'app si
 *   riconosce dal nome del browser («wv», la WebView di Android) o perché la pagina lo ha detto.
 * - I dati (allenamenti, classifiche...) non passano da qui: li tiene l'app (copia sul telefono e bozza).
 * - Dopo l'avvio la pagina chiede di aggiornare la copia ("aa-precache"): si scaricano solo i file nuovi
 *   dell'elenco /sw-assets.json scritto alla pubblicazione, e si tolgono quelli delle versioni vecchie.
 * - Una pagina tenuta si apre solo se sul telefono ci sono anche i file che chiama: una pagina di una
 *   versione vecchia senza i suoi file resterebbe ferma su «L'app non è partita».
 */
const ASSETS = "aa-assets";
const PAGES = "aa-pages";
const META = "aa-meta";
const PAGE_WAIT_MS = 6000;
/** con la stessa versione dell'app le pagine tenute si riprendono al massimo ogni tanto */
const PAGES_EVERY_MS = 6 * 60 * 60 * 1000;

/** "app" (Android) o "browser"; "app" non torna più indietro */
let mode = /; wv\)/.test(self.navigator.userAgent) ? "app" : null;
caches
  .open(META)
  .then((c) => c.match("/__aa-mode"))
  .then((r) => (r ? r.text() : null))
  .then((saved) => {
    if (saved === "app" || (!mode && saved === "browser")) mode = saved;
  })
  .catch(() => {});

function setMode(next) {
  if (mode === "app" || mode === next) return Promise.resolve();
  mode = next;
  return caches.open(META).then((c) => c.put("/__aa-mode", new Response(next)));
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  const kind = event.data && event.data.type;
  if (kind === "aa-precache") event.waitUntil(setMode(event.data.app ? "app" : "browser").then(precache).catch(() => {}));
  if (kind === "aa-forget") event.waitUntil(caches.delete(PAGES));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_capacitor") || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_serverFn")) return;
  if (req.mode === "navigate") {
    // nell'app Android con la rete: niente di nostro, la pagina deve passare da Capacitor
    if (mode === "app" && self.navigator.onLine) return;
    event.respondWith(page(req, url));
    return;
  }
  if (url.pathname.startsWith("/assets/")) event.respondWith(asset(req));
});

async function asset(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") cache.put(req, res.clone()).catch(() => {});
  return res;
}

/** la risposta, se arriva entro ms (una richiesta di pagina non si può interrompere: se arriva dopo, serve alla copia) */
function within(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("rete lenta")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function isHtml(res) {
  return res.ok && res.type === "basic" && (res.headers.get("content-type") || "").includes("text/html");
}

/** i file dell'app (codice e stili in /assets) che una pagina chiama per partire */
function assetRefs(html) {
  return [...new Set(html.match(/\/assets\/[\w.~$+@-]+?\.(?:js|css)(?![\w.-])/g) || [])];
}

/**
 * La copia di una pagina, ma solo se può partire: è una pagina dell'app e sul telefono ci sono tutti i file
 * che chiama. Una copia di una versione vecchia, senza più i suoi file, non si apre.
 */
async function startable(shelf, pathname) {
  const copy = await shelf.match(pathname);
  if (!copy) return null;
  const refs = assetRefs(await copy.clone().text());
  if (!refs.length) return null;
  const files = await caches.open(ASSETS);
  const have = new Set((await files.keys()).map((r) => new URL(r.url).pathname));
  return refs.every((ref) => have.has(ref)) ? copy : null;
}

/**
 * La pagina si chiede sempre al server. Tornando indietro o riaprendo una scheda rimasta aperta il browser
 * altrimenti dà la pagina che aveva in memoria senza chiedere: quella di una versione vecchia, che chiama
 * file che non ci sono più.
 */
function fresh(req) {
  try {
    return new Request(req, { cache: "no-cache" });
  } catch {
    return req;
  }
}

async function page(req, url) {
  const cache = await caches.open(PAGES);
  if (self.navigator.onLine) {
    // se un browser non accetta la richiesta rifatta, si chiede come si è sempre fatto
    const net = fetch(fresh(req))
      .catch(() => fetch(req))
      .then((res) => {
        // con dei parametri nell'indirizzo la risposta può essere un'altra cosa (la guida per installare l'app):
        // non prende il posto della copia della pagina
        if (isHtml(res) && !url.search) cache.put(url.pathname, res.clone()).catch(() => {});
        return res;
      });
    try {
      return await within(net, PAGE_WAIT_MS);
    } catch {
      // rete lenta o che non risponde: si apre la copia, se c'è e parte; altrimenti si aspetta la rete
      const copy = await startable(cache, url.pathname);
      if (copy) return copy;
      try {
        return await net;
      } catch {
        // niente rete davvero: sotto, come senza rete
      }
    }
  }
  const hit = await startable(cache, url.pathname);
  if (hit) return hit;
  // pagina mai aperta su questo telefono, o tenuta senza i suoi file: si apre l'inizio, da lì si naviga dentro l'app
  if (url.pathname !== "/" && (await startable(cache, "/"))) return Response.redirect("/", 302);
  return new Response(OFFLINE_HTML, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
}

async function precache() {
  const list = await fetch("/sw-assets.json", { cache: "no-store" });
  if (!list.ok) return;
  const text = await list.text();
  const { assets = [], pages = [] } = JSON.parse(text);
  // stessa versione e pagine riprese da poco: niente da fare (ogni apertura dell'app chiede questo)
  const meta = await caches.open(META);
  const last = await meta.match("/__aa-list");
  const lastAt = Number((await meta.match("/__aa-list-at").then((r) => (r ? r.text() : "0"))) || 0);
  if (last && (await last.text()) === text && Date.now() - lastAt < PAGES_EVERY_MS) return;
  const files = await caches.open(ASSETS);
  const have = new Set((await files.keys()).map((r) => new URL(r.url).pathname));
  // uno alla volta, per non rubare la rete all'app
  for (const path of assets) {
    if (have.has(path)) continue;
    const res = await fetch(path);
    if (!res.ok) return;
    await files.put(path, res);
  }
  // pagine: quelle dell'elenco e quelle già aperte, riprese con i file della versione nuova
  const shelf = await caches.open(PAGES);
  const kept = (await shelf.keys()).map((r) => new URL(r.url).pathname);
  const renewed = new Set();
  for (const path of [...new Set([...pages, ...kept])]) {
    const res = await fetch(path, { cache: "no-store", credentials: "same-origin" });
    if (isHtml(res) && !res.redirected) {
      await shelf.put(path, res);
      renewed.add(path);
    } else if (res.status === 404) await shelf.delete(path);
  }
  // Una pagina tenuta deve avere sempre i suoi file. Quella che adesso non si è potuta riprendere (il server
  // in quel momento non l'ha data) ed è fatta per i file di un'altra versione si toglie: senza rete si passa
  // dall'inizio. Dei file restano quelli dell'elenco e quelli che una pagina tenuta chiama.
  const listed = new Set(assets);
  const keep = new Set(assets);
  for (const req of await shelf.keys()) {
    const copy = await shelf.match(req);
    const refs = copy ? assetRefs(await copy.text()) : [];
    if (!renewed.has(new URL(req.url).pathname) && !refs.every((ref) => listed.has(ref))) await shelf.delete(req);
    else for (const ref of refs) keep.add(ref);
  }
  // via i file delle versioni vecchie (le pagine ormai usano quelli nuovi)
  for (const req of await files.keys()) {
    if (!keep.has(new URL(req.url).pathname)) await files.delete(req);
  }
  await meta.put("/__aa-list", new Response(text));
  await meta.put("/__aa-list-at", new Response(String(Date.now())));
}

const OFFLINE_HTML = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Arcieri Amiconi</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0c1210;color:#f3f0e8;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:26px;font-weight:700;margin:0 0 8px">Arcieri Amiconi</p>
<p style="opacity:.85;max-width:22rem;margin:0 auto">Sei senza rete e l'app non è ancora salvata su questo telefono. Aprila una volta con la rete: dopo si apre anche senza.</p>
<button onclick="location.reload()" style="margin-top:16px;min-height:44px;padding:0 18px;border-radius:12px;border:0;background:#3d8a4e;color:#fff;font-weight:600;font-size:15px">Riprova</button></div></body></html>`;
