// Quanto ci mette l'app ad aprirsi: prima visita (niente sul telefono) e visita dopo (con la copia sul telefono),
// su una rete da telefono (4G lento simulato) e con un processore 4 volte più lento. Senza accesso: pagina d'ingresso.
import { mkdtempSync } from "node:fs";
import puppeteer from "puppeteer-core";
const base = "https://arcieri-amiconi.vercel.app";
const dir = mkdtempSync("/tmp/aa-speed-");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", userDataDir: dir, args: ["--no-sandbox"] });
async function visit(label, path, slow) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  if (slow) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  let bytes = 0, n = 0; const big = [];
  cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; n += 1; });
  cdp.on("Network.responseReceived", (e) => big.push([e.response.url.split("/").pop().split("?")[0].slice(0, 40), e.requestId]));
  const t0 = Date.now();
  await page.goto(base + path, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => window.__aaHydrated, { timeout: 120000 }).catch(() => {});
  const ready = Date.now() - t0;
  await sleep(1500);
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    const res = performance.getEntriesByType("resource");
    const top = res.map((r) => [r.name.split("/").pop().slice(0, 36), Math.round(r.transferSize / 1024), Math.round(r.decodedBodySize / 1024)]).sort((a, b) => b[2] - a[2]).slice(0, 8);
    return { ttfb: Math.round(nav.responseStart), fcp: fcp ? Math.round(fcp.startTime) : null, dom: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), js: Math.round(res.filter((r) => r.name.endsWith(".js")).reduce((a, r) => a + r.decodedBodySize, 0) / 1024), top };
  });
  console.log(`VELOCITA ${label} ${JSON.stringify({ ...m, pronta: ready, richieste: n, scaricatiKB: Math.round(bytes / 1024) })}`);
  await page.close();
}
await visit("prima-visita-4g", "/login", true);
await sleep(12000); // la copia sul telefono si salva
await visit("visita-dopo-4g", "/login", true);
await visit("visita-dopo-wifi", "/login", false);
// tempo del server: salute del database, 5 volte
for (let i = 0; i < 5; i++) { const t = Date.now(); const r = await fetch(`${base}/api/salute`).catch(() => null); console.log(`VELOCITA server ${r?.status} ${Date.now() - t} ms`); await sleep(400); }
await browser.close();
