import { test } from "node:test";
import assert from "node:assert/strict";
import { compareWithLast } from "./pro-compare.ts";

const now = { total: 72, areas: [{ id: "gomito", label: "Gomito corda", score: 60 }, { id: "spalle", label: "Spalle", score: 80 }, { id: "busto", label: "Busto", score: 70 }, { id: "testa", label: "Testa", score: null }], issues: ["Gomito della corda basso"] };
const last = { total: 66, areas: { gomito: 52, spalle: 81, busto: 78, testa: 90 }, issues: ["Gomito della corda basso", "Rilascio in avanti"] };

test("dice di quanto è cambiato il totale", () => {
  assert.equal(compareWithLast(now, last)?.total, 6);
});
test("elenca le zone migliorate e peggiorate oltre la soglia, le più cambiate prima", () => {
  const c = compareWithLast(now, last)!;
  assert.deepEqual(c.better, [{ label: "Gomito corda", d: 8 }]);
  assert.deepEqual(c.worse, [{ label: "Busto", d: -8 }]);
});
test("le cose segnalate l'altra volta e non più adesso sono sistemate", () => {
  assert.deepEqual(compareWithLast(now, last)!.fixed, ["Rilascio in avanti"]);
});
test("senza un'analisi precedente con i punteggi non c'è confronto", () => {
  assert.equal(compareWithLast(now, null), null);
  assert.equal(compareWithLast(now, { total: 0, areas: {}, issues: [] }), null);
});
