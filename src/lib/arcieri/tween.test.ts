import { test } from "node:test";
import assert from "node:assert/strict";
import { tween01 } from "./tween.ts";

test("il fotogramma può portare un'ora di poco precedente alla partenza: l'avanzamento resta 0, mai negativo", () => {
  // requestAnimationFrame dà l'ora d'inizio del fotogramma, che può venire prima di performance.now() letto subito prima
  assert.equal(tween01(999.2, 1000, 900), 0);
});
test("a metà strada è la frazione, alla fine e oltre è 1", () => {
  assert.ok(Math.abs(tween01(1450, 1000, 900) - 0.5) < 1e-12);
  assert.equal(tween01(1900, 1000, 900), 1);
  assert.equal(tween01(5000, 1000, 900), 1);
});
test("senza durata, o con numeri non validi, è già finita", () => {
  assert.equal(tween01(1000, 1000, 0), 1);
  assert.equal(tween01(Number.NaN, 1000, 900), 1);
});
