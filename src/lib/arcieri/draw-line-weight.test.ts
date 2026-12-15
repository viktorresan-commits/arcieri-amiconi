import { test } from "node:test";
import assert from "node:assert/strict";
import { drawLineWeight } from "./draw-line-weight.ts";

test("a corda ferma (cocca a meno di 20 cm dall'impugnatura) o senza presa il gomito non è tirato sulla linea della freccia", () => {
  assert.equal(drawLineWeight(1, 0.19), 0);
  assert.equal(drawLineWeight(1, 0.2), 0);
  assert.equal(drawLineWeight(0.3, 0.6), 0);
});
test("in trazione piena con la presa chiusa il peso è intero", () => {
  assert.ok(Math.abs(drawLineWeight(0.7, 0.3) - 1) < 1e-9);
  assert.equal(drawLineWeight(1, 0.7), 1);
});
test("fra corda ferma e trazione il peso cresce senza scalini (prima passava da 0 a pieno in un fotogramma)", () => {
  let prev = drawLineWeight(1, 0.2);
  for (let d = 0.2; d <= 0.3001; d += 0.002) {
    const w = drawLineWeight(1, d);
    assert.ok(w >= prev - 1e-12 && w - prev < 0.05, `scalino a ${d}: ${prev} -> ${w}`);
    prev = w;
  }
  assert.ok(Math.abs(drawLineWeight(0.5, 0.7) - 0.5) < 1e-9);
});
