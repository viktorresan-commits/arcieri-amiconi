import { test } from "node:test";
import assert from "node:assert/strict";
import { garaHeld } from "./gara-held.ts";

test("una gara con zero punti, zero campionato e nessuno spot non è stata tirata (rimandata o annullata)", () => {
  assert.equal(garaHeld({ score: 0, championshipPoints: 0, spot: null }), false);
  assert.equal(garaHeld({ score: 0, championshipPoints: null, spot: 0 }), false);
});
test("una gara con punti conta", () => {
  assert.equal(garaHeld({ score: 192, championshipPoints: 49, spot: 3 }), true);
});
test("una gara senza punteggio ma con piazzole o punti campionato resta (risultato non ancora scritto)", () => {
  assert.equal(garaHeld({ score: null, championshipPoints: null, spot: null }), true);
  assert.equal(garaHeld({ score: 0, championshipPoints: 12, spot: null }), true);
  assert.equal(garaHeld({ score: 0, championshipPoints: 0, spot: 2 }), true);
});

test("una riga del portale senza punti, posto né campionato non è una gara tirata", () => {
  assert.equal(garaHeld({ score: null, championshipPoints: null, spot: null, rank: null, fromPortal: true }), false);
  assert.equal(garaHeld({ score: null, championshipPoints: null, spot: null, rank: 4, fromPortal: true }), true);
});
test("una gara segnata nell'app senza punteggio resta: il risultato può arrivare dopo", () => {
  assert.equal(garaHeld({ score: null, championshipPoints: null, spot: null, rank: null, fromPortal: false }), true);
});
