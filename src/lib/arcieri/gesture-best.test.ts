import { test } from "node:test";
import assert from "node:assert/strict";
import { bestToCompare } from "./gesture-best.ts";

const rows = [
  { id: 5, score: 61 },
  { id: 4, score: 82 },
  { id: 3, score: null },
  { id: 2, score: 82 },
  { id: 1, score: 70 },
];

test("propone l'analisi col punteggio più alto, la più recente a parità", () => {
  assert.deepEqual(bestToCompare(rows, 5), { id: 4, score: 82, openIsBest: false });
});
test("se quella aperta è la migliore propone la seconda", () => {
  assert.deepEqual(bestToCompare(rows, 4), { id: 2, score: 82, openIsBest: true });
  assert.deepEqual(bestToCompare([{ id: 9, score: 90 }, { id: 8, score: 60 }], 9), { id: 8, score: 60, openIsBest: true });
});
test("un'analisi senza punteggio si confronta comunque con la migliore", () => {
  assert.deepEqual(bestToCompare(rows, 3), { id: 4, score: 82, openIsBest: false });
});
test("senza un'altra analisi col punteggio non propone niente", () => {
  assert.equal(bestToCompare([{ id: 1, score: 70 }], 1), null);
  assert.equal(bestToCompare([{ id: 1, score: 70 }, { id: 2, score: null }], 1), null);
});
