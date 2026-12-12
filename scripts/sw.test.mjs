// La copia dell'app sul telefono (public/sw.js): si carica qui con un archivio e una rete finti e si
// guarda cosa apre. Le stesse situazioni sono provate anche in un Chrome vero prima di pubblicare.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://app.test";

class FakeResponse {
  constructor(body = "", init = {}) {
    this.body = String(body);
    this.status = init.status ?? 200;
    this.type = init.type ?? "basic";
    this.redirected = init.redirected ?? false;
    const h = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    this.headers = { get: (name) => h[name.toLowerCase()] ?? null };
    this.init = { ...init, headers: h };
  }
  get ok() {
    return this.status >= 200 && this.status < 300;
  }
  clone() {
    return new FakeResponse(this.body, this.init);
  }
  async text() {
    return this.body;
  }
  static redirect(url, status = 302) {
    return new FakeResponse("", { status, headers: { location: url }, type: "default" });
  }
}

/** come il browser: una richiesta di pagina copiata con delle opzioni non è più "di navigazione" */
class FakeRequest {
  constructor(input, init) {
    this.url = typeof input === "string" ? new URL(input, ORIGIN).href : input.url;
    this.method = input.method ?? "GET";
    this.mode = init && input.mode === "navigate" ? "same-origin" : (input.mode ?? "cors");
    this.cache = init?.cache ?? input.cache ?? "default";
  }
}

const page = (refs, mark = "") => new FakeResponse(`<!doctype html><html><head>${refs.map((r) => (r.endsWith(".css") ? `<link rel="stylesheet" href="${r}"/>` : `<link rel="modulepreload" href="${r}"/>`)).join("")}</head><body>${mark}<script type="module" async="" src="${refs.find((r) => r.includes("index-")) ?? refs[0]}"></script></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
const V1 = ["/assets/styles-1.css", "/assets/index-1.js", "/assets/kit-1.js"];
const V2 = ["/assets/styles-2.css", "/assets/index-2.js", "/assets/kit-2.js"];

function load({ online = true } = {}) {
  const stores = new Map();
  const path = (key) => new URL(typeof key === "string" ? key : key.url, ORIGIN).pathname;
  const cache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      match: async (key) => map.get(path(key))?.clone(),
      put: async (key, res) => void map.set(path(key), res),
      delete: async (key) => map.delete(path(key)),
      keys: async () => [...map.keys()].map((p) => ({ url: ORIGIN + p })),
    };
  };
  const timers = [];
  const calls = [];
  const world = {
    net: async () => new FakeResponse("", { status: 404 }),
    online,
  };
  const ctx = vm.createContext({
    self: {
      navigator: {
        userAgent: "Mozilla/5.0 (Linux; Android 10; K) Chrome/158.0.0.0 Mobile Safari/537.36",
        get onLine() {
          return world.online;
        },
      },
      location: { origin: ORIGIN },
      addEventListener() {},
      skipWaiting() {},
      clients: { claim: async () => {} },
    },
    caches: { open: async (name) => cache(name), delete: async (name) => stores.delete(name) },
    fetch: (input, init) => {
      const req = typeof input === "string" ? { url: new URL(input, ORIGIN).href } : input;
      const call = { path: new URL(req.url).pathname, cache: init?.cache ?? req.cache ?? "default" };
      calls.push(call);
      return world.net(call);
    },
    Response: FakeResponse,
    Request: FakeRequest,
    URL,
    setTimeout: (fn) => timers.push(fn),
    clearTimeout: (id) => void (timers[id - 1] = null),
  });
  vm.runInContext(SOURCE, ctx, { filename: "sw.js" });
  return {
    ctx,
    calls,
    world,
    /** passano i secondi d'attesa della rete */
    tick: () => timers.splice(0).forEach((fn) => fn?.()),
    put: (name, key, res) => cache(name).put(key, res),
    has: async (name, key) => Boolean(await cache(name).match(key)),
    get: (name, key) => cache(name).match(key),
    keys: async (name) => (await cache(name).keys()).map((r) => new URL(r.url).pathname).sort(),
    open: (pathname, how = {}) => ctx.page({ url: ORIGIN + pathname, method: "GET", mode: "navigate", cache: "default", ...how }, new URL(ORIGIN + pathname)),
  };
}

const settle = () => new Promise((ok) => setImmediate(ok));
/** una rete che non risponde finché non lo si decide */
function hanging() {
  let answer;
  const promise = new Promise((ok) => (answer = ok));
  return { promise, answer };
}

test("con la rete la pagina si chiede sempre al server, anche tornando indietro o riaprendo una scheda", async () => {
  const sw = load();
  sw.world.net = async () => page(V2, "nuova");
  const res = await sw.open("/allenamento", { cache: "force-cache" });
  assert.match(await res.text(), /nuova/);
  assert.deepEqual(sw.calls, [{ path: "/allenamento", cache: "no-cache" }]);
});

test("se il browser non accetta la richiesta rifatta, la pagina si chiede come prima", async () => {
  const sw = load();
  sw.world.net = async ({ cache }) => {
    if (cache === "no-cache") throw new TypeError("richiesta non valida");
    return page(V2, "dal server");
  };
  const res = await sw.open("/allenamento");
  assert.match(await res.text(), /dal server/);
});

test("una pagina aperta con dei parametri nell'indirizzo non prende il posto della copia", async () => {
  const sw = load();
  await sw.put("aa-pages", "/", page(V1, "inizio"));
  sw.world.net = async () => new FakeResponse("<!doctype html><p>guida per installare</p>", { headers: { "content-type": "text/html" } });
  const res = await sw.ctx.page({ url: `${ORIGIN}/?install=1&platform=ios`, method: "GET", mode: "navigate" }, new URL(`${ORIGIN}/?install=1&platform=ios`));
  assert.match(await res.text(), /guida/);
  await settle();
  assert.match(await (await sw.get("aa-pages", "/")).text(), /inizio/);
});

test("una pagina aperta con la rete resta come copia", async () => {
  const sw = load();
  sw.world.net = async () => page(V2, "gare");
  await sw.open("/gare");
  await settle();
  assert.match(await (await sw.get("aa-pages", "/gare")).text(), /gare/);
});

test("rete lenta: la copia che ha tutti i suoi file si apre senza aspettare", async () => {
  const sw = load();
  await sw.put("aa-pages", "/allenamento", page(V1, "copia"));
  for (const f of V1) await sw.put("aa-assets", f, new FakeResponse("x"));
  const slow = hanging();
  sw.world.net = () => slow.promise;
  const opening = sw.open("/allenamento");
  await settle();
  sw.tick();
  assert.match(await (await opening).text(), /copia/);
});

test("rete lenta: una copia a cui mancano i file non si apre, si aspetta la pagina dal server", async () => {
  const sw = load();
  await sw.put("aa-pages", "/allenamento", page(V1, "copia vecchia"));
  await sw.put("aa-assets", "/assets/styles-1.css", new FakeResponse("x"));
  const slow = hanging();
  sw.world.net = () => slow.promise;
  let opened = null;
  const opening = sw.open("/allenamento").then((res) => (opened = res));
  await settle();
  sw.tick();
  await settle();
  assert.equal(opened, null, "non deve aprire la copia rotta");
  slow.answer(page(V2, "dal server"));
  assert.match(await (await opening).text(), /dal server/);
});

test("senza rete: la copia buona si apre", async () => {
  const sw = load({ online: false });
  await sw.put("aa-pages", "/allenamento", page(V1, "copia"));
  for (const f of V1) await sw.put("aa-assets", f, new FakeResponse("x"));
  const res = await sw.open("/allenamento");
  assert.match(await res.text(), /copia/);
  assert.deepEqual(sw.calls, []);
});

test("senza rete: una copia a cui mancano i file lascia il posto all'inizio, se l'inizio è a posto", async () => {
  const sw = load({ online: false });
  await sw.put("aa-pages", "/allenamento", page(["/assets/index-0.js"], "rotta"));
  await sw.put("aa-pages", "/", page(V1, "inizio"));
  for (const f of V1) await sw.put("aa-assets", f, new FakeResponse("x"));
  const res = await sw.open("/allenamento");
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/");
});

test("senza rete e senza una copia che parte: si dice che manca la rete, non si apre una pagina rotta", async () => {
  const sw = load({ online: false });
  await sw.put("aa-pages", "/", page(["/assets/index-0.js"], "rotta"));
  const res = await sw.open("/");
  assert.equal(res.status, 503);
  assert.match(await res.text(), /senza rete/i);
});

/** dopo l'aggiornamento: per ogni pagina tenuta, i file che chiama e che mancano */
async function missingFiles(sw) {
  const out = [];
  for (const p of await sw.keys("aa-pages")) {
    const text = await (await sw.get("aa-pages", p)).text();
    for (const m of text.matchAll(/\/assets\/[A-Za-z0-9_.~-]+\.(?:js|css)/g)) if (!(await sw.has("aa-assets", m[0]))) out.push(`${p} -> ${m[0]}`);
  }
  return [...new Set(out)];
}

async function withVersion1(sw) {
  await sw.put("aa-pages", "/", page(V1, "inizio 1"));
  await sw.put("aa-pages", "/allenamento", page(V1, "allenamento 1"));
  for (const f of V1) await sw.put("aa-assets", f, new FakeResponse("x"));
}

test("aggiornamento: arrivano i file nuovi, le pagine si riprendono e i file vecchi si tolgono", async () => {
  const sw = load();
  await withVersion1(sw);
  sw.world.net = async ({ path }) => {
    if (path === "/sw-assets.json") return new FakeResponse(JSON.stringify({ assets: V2, pages: ["/", "/allenamento"] }));
    if (path.startsWith("/assets/")) return new FakeResponse("y");
    return page(V2, `${path} 2`);
  };
  await sw.ctx.precache();
  assert.deepEqual(await sw.keys("aa-assets"), [...V2].sort());
  assert.match(await (await sw.get("aa-pages", "/allenamento")).text(), /allenamento 2/);
  assert.deepEqual(await missingFiles(sw), []);
});

test("aggiornamento: una pagina che il server in quel momento non dà non resta sul telefono senza i suoi file", async () => {
  const sw = load();
  await withVersion1(sw);
  sw.world.net = async ({ path }) => {
    if (path === "/sw-assets.json") return new FakeResponse(JSON.stringify({ assets: V2, pages: ["/", "/allenamento"] }));
    if (path.startsWith("/assets/")) return new FakeResponse("y");
    if (path === "/allenamento") return new FakeResponse("errore", { status: 500, headers: { "content-type": "text/html" } });
    return page(V2, `${path} 2`);
  };
  await sw.ctx.precache();
  assert.match(await (await sw.get("aa-pages", "/")).text(), /inizio|\/ 2/);
  assert.deepEqual(await missingFiles(sw), []);
});

test("aggiornamento: stessa versione, una pagina che il server in quel momento non dà resta com'è", async () => {
  const sw = load();
  await withVersion1(sw);
  sw.world.net = async ({ path }) => {
    if (path === "/sw-assets.json") return new FakeResponse(JSON.stringify({ assets: V1, pages: ["/", "/allenamento"] }));
    if (path === "/allenamento") return new FakeResponse("errore", { status: 502, headers: { "content-type": "text/html" } });
    return page(V1, `${path} ripresa`);
  };
  await sw.ctx.precache();
  assert.match(await (await sw.get("aa-pages", "/allenamento")).text(), /allenamento 1/);
  assert.deepEqual(await sw.keys("aa-assets"), [...V1].sort());
  assert.deepEqual(await missingFiles(sw), []);
});

test("aggiornamento: i file che una pagina tenuta chiama non si tolgono, anche se non sono nell'elenco", async () => {
  const sw = load();
  await withVersion1(sw);
  await sw.put("aa-pages", "/gare", page([...V1, "/assets/gare-grande-1.js"], "gare 1"));
  await sw.put("aa-assets", "/assets/gare-grande-2.js", new FakeResponse("grande"));
  sw.world.net = async ({ path }) => {
    if (path === "/sw-assets.json") return new FakeResponse(JSON.stringify({ assets: V2, pages: ["/", "/allenamento"] }));
    if (path.startsWith("/assets/")) return new FakeResponse("y");
    if (path === "/gare") return page([...V2, "/assets/gare-grande-2.js"], "gare 2");
    return page(V2, `${path} 2`);
  };
  await sw.ctx.precache();
  assert.equal(await sw.has("aa-assets", "/assets/gare-grande-2.js"), true);
  assert.equal(await sw.has("aa-assets", "/assets/index-1.js"), false);
  assert.deepEqual(await missingFiles(sw), []);
});

test("aggiornamento: stessa versione ripresa da poco, non si richiede niente", async () => {
  const sw = load();
  await withVersion1(sw);
  const list = JSON.stringify({ assets: V1, pages: ["/", "/allenamento"] });
  await sw.put("aa-meta", "/__aa-list", new FakeResponse(list));
  await sw.put("aa-meta", "/__aa-list-at", new FakeResponse(String(Date.now())));
  sw.world.net = async () => new FakeResponse(list);
  await sw.ctx.precache();
  assert.deepEqual(
    sw.calls.map((c) => c.path),
    ["/sw-assets.json"],
  );
});

test("i file dell'app si danno dal telefono; quelli nuovi si prendono dalla rete e si tengono", async () => {
  const sw = load();
  await sw.put("aa-assets", "/assets/kit-1.js", new FakeResponse("dal telefono"));
  sw.world.net = async () => new FakeResponse("dalla rete");
  const hit = await sw.ctx.asset({ url: `${ORIGIN}/assets/kit-1.js` });
  assert.equal(await hit.text(), "dal telefono");
  assert.deepEqual(sw.calls, []);
  const miss = await sw.ctx.asset({ url: `${ORIGIN}/assets/kit-2.js` });
  assert.equal(await miss.text(), "dalla rete");
  await settle();
  assert.equal(await sw.has("aa-assets", "/assets/kit-2.js"), true);
});
