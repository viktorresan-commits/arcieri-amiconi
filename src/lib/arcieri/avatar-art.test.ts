// Si prova impacchettato (importa senza estensione, come il resto dell'app):
//   esbuild src/lib/arcieri/avatar-art.test.ts --bundle --platform=node --format=esm --outfile=/tmp/avatar-art.mjs && node --test /tmp/avatar-art.mjs
import { test as nodeTest } from "node:test";
import assert from "node:assert/strict";
import { ART_STYLES_ON, AVATAR_DEFAULT, AVATAR_PRESETS, artShape, cartoonEyes, cartoonHead, isCartoon, isPainted } from "./avatar";

// le prove che descrivono Cartoon e Dipinto girano solo con gli stili accesi
const STYLE_TESTS = /^(cartoon:|dipinto: è una scelta)/;
const test = (name: string, fn: () => void | Promise<void>) => (STYLE_TESTS.test(name) && !ART_STYLES_ON ? nodeTest.skip(name, fn) : nodeTest(name, fn));

nodeTest("stili spenti: chiunque, anche chi aveva scelto Cartoon o Dipinto, è disegnato classico", () => {
  if (ART_STYLES_ON) return;
  for (const art of ["cartoon", "dipinto", "classico", ""]) {
    assert.equal(isCartoon({ art }), false);
    assert.equal(isPainted({ art }), false);
    for (const body of ["uomo", "donna", "ragazzo", "ragazza"] as const) for (const v of Object.values(artShape({ art, body }))) assert.equal(v, 1);
    assert.equal(cartoonHead({ art, body: "uomo" }), 1);
    assert.equal(cartoonEyes({ art }), 1);
  }
});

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

test("classico: ogni proporzione resta a 1, così chi non sceglie il cartoon non cambia di un pixel", () => {
  for (const art of ["classico", "", undefined, "eroico", "compatto"] as unknown as string[]) {
    for (const v of Object.values(artShape({ art, body: "uomo" }))) assert.equal(v, 1);
  }
});

test("cartoon: non cresce solo la testa. Spalle, braccia, mani e scarpe la seguono e le gambe si accorciano appena", () => {
  const s = artShape({ art: "cartoon", body: "donna" });
  assert.ok(s.w > 1 && s.sh > 1 && s.arm > 1 && s.hand > 1.1 && s.foot > 1.05 && s.gear > 1);
  assert.ok(s.leg < 1 && s.leg > 0.88, "gambe appena più corte, non da pupazzo");
  // mani e scarpe crescono più del corpo: è quello che tiene in equilibrio la testa grande
  assert.ok(s.hand > s.w && s.foot > s.w);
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

test("dipinto: è una scelta in più; il disegno a tratti usato altrove (tiro, gioco, miniature) resta in scala 1", async () => {
  const { isPainted, paintFilter, PAINT_HEADS, PAINT_TUNICS, PAINT_HUES } = await import("./avatar");
  assert.equal(isPainted(AVATAR_DEFAULT), false);
  assert.equal(isPainted({ art: "dipinto" }), true);
  for (const v of Object.values(artShape({ art: "dipinto", body: "uomo" }))) assert.equal(v, 1);
  // le scelte di partenza esistono tra i pezzi dipinti
  assert.ok(PAINT_HEADS.some((h) => h.id === AVATAR_DEFAULT.paintHead));
  // chi aveva salvato la prima versione ("arciere") ritrova gli stessi capelli; valori sconosciuti non rompono la figura
  const { paintHeadOf } = await import("./avatar");
  assert.equal(paintHeadOf({ paintHead: "arciere" }), "intrecciati");
  assert.equal(paintHeadOf({ paintHead: "boh" }), "intrecciati");
  assert.equal(paintHeadOf({ paintHead: "calvo" }), "calvo");
  assert.ok(PAINT_TUNICS.some((t) => t.id === AVATAR_DEFAULT.paintTunic));
  assert.ok((PAINT_HUES as readonly string[]).includes(AVATAR_DEFAULT.paintHue));
  // colore di partenza: nessun filtro; valori strani o salvati male: nessun filtro (mai una figura rotta)
  for (const h of ["0", "", undefined, "abc", "360", "-20"] as unknown as string[]) assert.equal(paintFilter(h), "none");
  assert.equal(paintFilter("200"), "hue-rotate(200deg)");
  assert.match(paintFilter("grigio"), /saturate/);
});

test("dipinto, colori: il primo di ogni lista è il colore del pezzo (nessun filtro) e un valore strano non rompe la figura", async () => {
  const { PAINT_HAIR_COLORS, PAINT_PANTS_COLORS, PAINT_BOW_COLORS, paintTint } = await import("./avatar");
  for (const list of [PAINT_HAIR_COLORS, PAINT_PANTS_COLORS, PAINT_BOW_COLORS]) {
    assert.equal(list[0].id, "");
    assert.equal(paintTint(list, ""), "none");
    assert.equal(paintTint(list, undefined), "none");
    assert.equal(paintTint(list, "boh"), "none");
    assert.equal(new Set(list.map((c) => c.id)).size, list.length, "niente doppioni");
    // solo filtri che il browser capisce e che non possono contenere altro
    for (const c of list.slice(1)) assert.match(c.filter, /^((brightness|saturate|hue-rotate)\(-?[\d.]+(deg)?\) ?)+$/);
  }
  assert.equal(AVATAR_DEFAULT.paintHair, "");
  assert.equal(AVATAR_DEFAULT.paintPants, "");
  assert.equal(AVATAR_DEFAULT.paintBow, "");
});
