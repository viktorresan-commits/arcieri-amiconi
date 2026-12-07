import { test } from "node:test";
import assert from "node:assert/strict";
import { animHeld, holdAnimations } from "./anim-pace.ts";

test("senza tocchi l'arciere si muove", () => {
  assert.equal(animHeld(1000), false);
});
test("dopo un tocco resta fermo per il tempo chiesto, poi riparte", () => {
  holdAnimations(700, 2000);
  assert.equal(animHeld(2100), true);
  assert.equal(animHeld(2699), true);
  assert.equal(animHeld(2701), false);
});
test("un tocco più vecchio non accorcia la pausa in corso", () => {
  holdAnimations(700, 5000);
  holdAnimations(100, 5050);
  assert.equal(animHeld(5600), true);
});
