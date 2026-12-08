import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAN_CAP, STRING_AIR, leanWeight } from "./string-lean.ts";

test("la testa e le mani non seguono il busto che si scosta dalla corda", () => {
  // all'ancoraggio la mano della corda tocca il viso: se la testa andava via con il busto la mano restava a 5 cm
  for (const i of [0, 7, 8, 9, 10, 75, 100, 132]) assert.equal(leanWeight(i), 0, `punto ${i}`);
  for (const i of [15, 16, 33, 54, 74]) assert.equal(leanWeight(i), 0, `punto ${i}`);
});
test("busto tutto, gomiti metà, bacino poco più di metà, ginocchia un quarto", () => {
  assert.equal(leanWeight(11), 1);
  assert.equal(leanWeight(12), 1);
  assert.equal(leanWeight(13), 0.5);
  assert.equal(leanWeight(24), 0.6);
  assert.equal(leanWeight(25), 0.25);
  assert.equal(leanWeight(27), 0);
});
test("lo scostamento è piccolo: la testa resta ferma, le spalle non le scivolano sotto", () => {
  assert.ok(LEAN_CAP <= 0.025);
  assert.ok(STRING_AIR <= 0.015 && STRING_AIR > 0);
});
