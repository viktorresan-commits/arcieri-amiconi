// Dopo la build: scrive sw-assets.json accanto ai file pubblicati, l'elenco di quello che il telefono
// tiene per aprire l'app senza rete (lo legge public/sw.js). Solo codice, stili, caratteri e icone:
// niente database di prova (pglite), mappe del codice o immagini grandi.
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const KINDS = /\.(js|css|woff2|svg)$/;
const MAX_BYTES = 1_500_000;
/** pagine da avere sempre sul telefono: l'inizio e l'allenamento */
const PAGES = ["/", "/allenamento"];
/** dove finiscono i file pubblicati: Vercel, poi il server Node di prova */
const ROOTS = [".vercel/output/static", ".output/public"];

/** @param {{ name: string; size: number }[]} files */
export function offlineAssets(files) {
  return files
    .filter((f) => KINDS.test(f.name) && f.size <= MAX_BYTES)
    .map((f) => `/assets/${f.name}`)
    .sort();
}

/** @param {string} root cartella pubblicata (con dentro assets/) */
export function writeOfflineList(root) {
  const dir = join(root, "assets");
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .map((name) => ({ name, path: join(dir, name) }))
    .filter((f) => statSync(f.path).isFile())
    .map((f) => ({ name: f.name, size: statSync(f.path).size }));
  const out = join(root, "sw-assets.json");
  writeFileSync(out, JSON.stringify({ assets: offlineAssets(files), pages: PAGES }));
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = ROOTS.map((root) => writeOfflineList(root)).filter(Boolean);
  if (!written.length) console.log("[sw-assets] nessuna cartella pubblicata trovata: elenco non scritto");
  for (const out of written) console.log(`[sw-assets] scritto ${out}`);
}
