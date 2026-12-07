import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyHist, record, redo, undo, WIZARD_STEPS, wizardMove } from "./look-history.ts";

test("annulla riporta al valore di prima, ripeti a quello dopo", () => {
  let h = emptyHist<string>();
  h = record(h, "a", 0);
  h = record(h, "b", 2000);
  const u = undo(h, "c")!;
  assert.equal(u.value, "b");
  const u2 = undo(u.hist, u.value)!;
  assert.equal(u2.value, "a");
  assert.equal(undo(u2.hist, u2.value), null);
  const r = redo(u2.hist, u2.value)!;
  assert.equal(r.value, "b");
  assert.equal(redo(redo(r.hist, r.value)!.hist, "c"), null);
});
test("una scelta nuova dopo un annulla cancella il ripeti", () => {
  let h = record(emptyHist<string>(), "a", 0);
  const u = undo(h, "b")!;
  h = record(u.hist, u.value, 5000);
  assert.equal(redo(h, "z"), null);
});
test("cambi a raffica (un cursore trascinato) contano come uno solo", () => {
  let h = record(emptyHist<number>(), 1, 1000);
  h = record(h, 2, 1100);
  h = record(h, 3, 1200);
  assert.deepEqual(h.past, [1]);
});
test("tiene al massimo 30 passi", () => {
  let h = emptyHist<number>();
  for (let i = 0; i < 50; i++) h = record(h, i, i * 2000);
  assert.equal(h.past.length, 30);
  assert.equal(h.past[29], 49);
});
test("la creazione guidata va avanti e indietro sui cinque passi e poi finisce", () => {
  assert.equal(WIZARD_STEPS.length, 5);
  assert.equal(wizardMove(0, 1), 1);
  assert.equal(wizardMove(0, -1), 0);
  assert.equal(wizardMove(4, 1), null);
});
