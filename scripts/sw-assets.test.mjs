// L'elenco dei file che il telefono tiene per aprire l'app senza rete (vedi public/sw.js).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { offlineAssets, writeOfflineList } from "./sw-assets.mjs";

test("tiene codice, stili, caratteri e icone; lascia fuori i file pesanti", () => {
  const files = [
    { name: "kit-Be7cLQyd.js", size: 662_000 },
    { name: "styles-DDiVX7f7.css", size: 228_000 },
    { name: "font-abc.woff2", size: 40_000 },
    { name: "logo-1.svg", size: 3_000 },
    { name: "pglite-DgipwPsY.wasm", size: 10_088_000 },
    { name: "pglite-n8RDJ3Sw.data", size: 6_295_000 },
    { name: "kit-Be7cLQyd.js.map", size: 900_000 },
    { name: "foto-grande.png", size: 400_000 },
    { name: "enorme.js", size: 3_000_000 },
  ];
  assert.deepEqual(offlineAssets(files), ["/assets/font-abc.woff2", "/assets/kit-Be7cLQyd.js", "/assets/logo-1.svg", "/assets/styles-DDiVX7f7.css"]);
});

test("scrive sw-assets.json nella cartella pubblicata, con le pagine da tenere", () => {
  const root = mkdtempSync(join(tmpdir(), "sw-"));
  try {
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "assets", "a-1.js"), "x");
    writeFileSync(join(root, "assets", "b-2.css"), "y");
    const out = writeOfflineList(root);
    const json = JSON.parse(readFileSync(join(root, "sw-assets.json"), "utf8"));
    assert.equal(out, join(root, "sw-assets.json"));
    assert.deepEqual(json.assets, ["/assets/a-1.js", "/assets/b-2.css"]);
    assert.deepEqual(json.pages, ["/", "/allenamento"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("senza cartella pubblicata non scrive niente", () => {
  const root = mkdtempSync(join(tmpdir(), "sw-"));
  try {
    assert.equal(writeOfflineList(join(root, "non-c-e")), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
