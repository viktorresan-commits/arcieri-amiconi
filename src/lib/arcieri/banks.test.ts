import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BANKS, bankById, copyOrder, playLink } from "./banks.ts";

test("banche: sigle e pacchetti unici e ben scritti", () => {
  assert.ok(BANKS.length >= 12);
  assert.equal(new Set(BANKS.map((b) => b.id)).size, BANKS.length);
  assert.equal(new Set(BANKS.map((b) => b.pkg)).size, BANKS.length);
  for (const b of BANKS) assert.match(b.pkg, /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, b.pkg);
  for (const id of ["fineco", "intesa", "bcc", "poste", "unicredit", "bper", "mps"]) assert.ok(bankById(id), id);
  assert.equal(bankById("non-esiste"), null);
  assert.equal(bankById(null), null);
});
test("ogni banca è dichiarata nell'APK, altrimenti Android non la lascia aprire", () => {
  const yml = fs.readFileSync(new URL("../../../.github/workflows/apk.yml", import.meta.url), "utf8");
  for (const b of BANKS) assert.ok(yml.includes(`<package android:name="${b.pkg}" />`), `manca ${b.pkg} in apk.yml`);
  const pkg = JSON.parse(fs.readFileSync(new URL("../../../apk/package.json", import.meta.url), "utf8"));
  assert.ok(pkg.dependencies["@capacitor/app-launcher"], "manca il plugin che apre le altre app");
});
test("pagina della app su Google Play", () => {
  assert.equal(playLink("com.fineco.it"), "https://play.google.com/store/apps/details?id=com.fineco.it");
});
test("dati del bonifico da copiare: l'IBAN per ultimo, niente righe vuote", () => {
  assert.deepEqual(copyOrder({ holder: "A.S.D. COMPAGNIA DI PROVA", iban: "IT60X0542811101000000123456", amount: "10,00", text: " Iscrizione - Mario Rossi " }), ["Iscrizione - Mario Rossi", "10,00", "A.S.D. COMPAGNIA DI PROVA", "IT60X0542811101000000123456"]);
  assert.deepEqual(copyOrder({ holder: "", iban: "IT60X0542811101000000123456", amount: "10,00", text: "" }), ["10,00", "IT60X0542811101000000123456"]);
});
