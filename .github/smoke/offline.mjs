// L'app si apre senza rete? Prima apertura con la rete (la copia si salva sul "telefono"), poi si riapre
// Chrome con la rete morta e si guardano l'inizio e Allenamento. Senza accesso: si vede l'app partire.
import { mkdtempSync } from "node:fs";
import puppeteer from "puppeteer-core";

const base = "https://arcieri-amiconi.vercel.app";
const chrome = "/usr/bin/google-chrome";
const dir = mkdtempSync("/tmp/aa-chrome-");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "OK " : "NO "} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) bad += 1;
};

// aspetta la versione con la copia sul telefono (la pubblicazione può essere ancora in corso)
for (let i = 0; i < 40; i++) {
  const r = await fetch(`${base}/sw-assets.json`, { cache: "no-store" }).catch(() => null);
  if (r?.ok && (r.headers.get("content-type") ?? "").includes("json")) break;
  await sleep(15000);
}
// e quella in cui la copia di una pagina si apre solo se ha i suoi file
for (let i = 0; i < 40; i++) {
  const r = await fetch(`${base}/sw.js`, { cache: "no-store" }).catch(() => null);
  if (r?.ok && (await r.text()).includes("function startable")) break;
  await sleep(15000);
}

let browser = await puppeteer.launch({ executablePath: chrome, userDataDir: dir, args: ["--no-sandbox"] });
let page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true });
await page.goto(base + "/", { waitUntil: "networkidle2", timeout: 60000 });
let kept = null;
for (let i = 0; i < 30; i++) {
  await sleep(2000);
  kept = await page.evaluate(async () => {
    const out = {};
    for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname);
    return out;
  });
  if ((kept["aa-pages"] ?? []).includes("/allenamento") && (kept["aa-assets"] ?? []).length > 20) break;
}
check("con la rete il telefono tiene pagine e codice", (kept["aa-pages"] ?? []).includes("/") && (kept["aa-assets"] ?? []).length > 20, `pagine ${JSON.stringify(kept["aa-pages"])}, file ${(kept["aa-assets"] ?? []).length}`);
await browser.close();

browser = await puppeteer.launch({ executablePath: chrome, userDataDir: dir, args: ["--no-sandbox", "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>"] });
for (const path of ["/", "/allenamento"]) {
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const t0 = Date.now();
  try {
    await page.goto(base + path, { waitUntil: "load", timeout: 30000 });
  } catch (e) {
    errors.push(`apertura: ${e.message}`);
  }
  await sleep(4000);
  const info = await page.evaluate(() => ({ started: Boolean(window.__aaHydrated), text: document.body.innerText.slice(0, 200).replace(/\s+/g, " ") })).catch(() => ({ started: false, text: "" }));
  check(`senza rete ${path} si apre e l'app parte`, info.started && /Arcieri Amiconi/i.test(info.text), `${Date.now() - t0} ms, "${info.text.slice(0, 120)}"${errors.length ? `, errori: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
// Una pagina di una versione vecchia rimasta sul telefono senza più i suoi file (era «L'app non è partita»):
// non si deve aprire quella, ma l'inizio, e l'app deve partire.
{
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/", { waitUntil: "load", timeout: 30000 }).catch((e) => errors.push(`apertura: ${e.message}`));
  await sleep(2000);
  await page
    .evaluate(async () => {
      const old = '<!doctype html><html><head><link rel="modulepreload" href="/assets/index-vecchia0.js"/></head><body><p>pagina vecchia</p><script type="module" src="/assets/index-vecchia0.js"></script></body></html>';
      await (await caches.open("aa-pages")).put("/allenamento", new Response(old, { headers: { "content-type": "text/html; charset=utf-8" } }));
    })
    .catch((e) => errors.push(`copia: ${e.message}`));
  const t0 = Date.now();
  await page.goto(base + "/allenamento", { waitUntil: "load", timeout: 30000 }).catch((e) => errors.push(`apertura: ${e.message}`));
  await sleep(4000);
  const info = await page.evaluate(() => ({ started: Boolean(window.__aaHydrated), text: document.body.innerText.slice(0, 200).replace(/\s+/g, " ") })).catch(() => ({ started: false, text: "" }));
  check("senza rete una pagina vecchia senza i suoi file non blocca l'app", info.started && !/pagina vecchia/.test(info.text), `${Date.now() - t0} ms, "${info.text.slice(0, 120)}"${errors.length ? `, errori: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
