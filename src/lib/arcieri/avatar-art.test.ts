// Si prova impacchettato (importa senza estensione, come il resto dell'app):
//   esbuild src/lib/arcieri/avatar-art.test.ts --bundle --platform=node --format=esm --outfile=/tmp/avatar-art.mjs && node --test /tmp/avatar-art.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { AVATAR_DEFAULT, AVATAR_PRESETS, cartoonEyes, cartoonHead, isCartoon } from "./avatar";

test("stile del disegno: chi non sceglie il cartoon resta esattamente com'è (testa e occhi in scala 1)", () => {
  assert.equal(AVATAR_DEFAULT.art, "classico");
  assert.equal(cartoonHead(AVATAR_DEFAULT), 1);
  assert.equal(cartoonEyes(AVATAR_DEFAULT), 1);
  // aspetti salvati prima che esistesse la scelta (campo assente o vuoto) e valori sconosciuti: classico
  for (const art of ["", undefined, "altro"] as unknown as string[]) {
    assert.equal(isCartoon({ art }), false);
    assert.equal(cartoonHead({ art, body: "uomo" }), 1);
    assert.equal(cartoonEyes({ art }), 1);
  }
});

test("nessun abito pronto impone il cartoon: è una scelta della persona, che resta quando si cambia abito", () => {
  for (const pr of AVATAR_PRESETS) assert.equal((pr.look as { art?: string }).art, undefined, pr.id);
});

test("cartoon: testa e occhi più grandi; i ragazzi, che hanno già la testa grande, crescono meno", () => {
  assert.equal(isCartoon({ art: "cartoon" }), true);
  const adult = cartoonHead({ art: "cartoon", body: "uomo" });
  const kid = cartoonHead({ art: "cartoon", body: "ragazza" });
  assert.ok(adult > 1.15 && adult < 1.3);
  assert.ok(kid > 1.05 && kid < adult);
  assert.equal(cartoonHead({ art: "cartoon", body: "donna" }), adult);
  assert.ok(cartoonEyes({ art: "cartoon" }) > 1.1 && cartoonEyes({ art: "cartoon" }) < 1.3);
});
