import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseAt, phaseMarks } from "./phase-at.ts";

const shots = [
  { release: 3.6, phases: [{ name: "alzata", from: 0.4, to: 1.2 }, { name: "trazione", from: 1.2, to: 2.2 }, { name: "ancoraggio", from: 2.2, to: 3.6 }] },
  { release: 9, phases: [{ name: "alzata", from: 6, to: 7 }, { name: "ancoraggio", from: 7, to: 9 }] },
];

test("la fase è quella che contiene il tempo, con il numero del tiro", () => {
  assert.deepEqual(phaseAt(shots, 2.6), { name: "ancoraggio", shot: 1 });
  assert.deepEqual(phaseAt(shots, 6.5), { name: "alzata", shot: 2 });
});
test("fuori dai tiri non c'è fase", () => {
  assert.equal(phaseAt(shots, 0.1), null);
  assert.equal(phaseAt(shots, 4.5), null);
  assert.equal(phaseAt([], 1), null);
});
test("le tacche sono l'inizio di ogni fase, in frazioni della durata, dentro 0..1", () => {
  assert.deepEqual(phaseMarks(shots, 10), [0.04, 0.12, 0.22, 0.6, 0.7]);
  assert.deepEqual(phaseMarks(shots, 0), []);
});
