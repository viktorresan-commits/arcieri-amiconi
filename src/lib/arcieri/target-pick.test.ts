import { test } from "node:test";
import assert from "node:assert/strict";
import { MARK_R, nearestMark } from "./target-pick.ts";

const marks = [{ x: 0, y: 0 }, { x: 0.4, y: 0.1 }, null];

test("un tocco sul segno di una freccia (o che lo sfiora) sceglie quella freccia", () => {
  assert.equal(nearestMark(marks, 0.01, 0.02, 1), 0);
  assert.equal(nearestMark(marks, MARK_R + 0.03, 0, 1), 0);
  assert.equal(nearestMark(marks, 0.42, 0.12, 1), 1);
});
test("un tocco accanto al segno, a più di un segno di distanza, è una freccia nuova: una rosata stretta si può segnare", () => {
  // sul bersaglio da 40 cm sono 2,6 cm dal centro della freccia già messa: prima fino a 3,2 cm il tocco apriva
  // «quale freccia era?» e la seconda freccia nel giallo non si riusciva a mettere
  assert.equal(nearestMark(marks, 0.13, 0, 1), -1);
  assert.equal(nearestMark(marks, 0, -0.12, 1), -1);
});
test("fra due segni vicini vince il più vicino", () => {
  assert.equal(nearestMark([{ x: 0, y: 0 }, { x: 0.12, y: 0 }], 0.08, 0, 1), 1);
});
test("ingrandendo, il margine per il dito si stringe ma il segno resta tutto scelta (sullo schermo cresce anche lui)", () => {
  assert.equal(nearestMark(marks, 0.08, 0, 1), 0);
  assert.equal(nearestMark(marks, 0.08, 0, 3), -1);
  // dentro il segno sceglie sempre, a qualsiasi ingrandimento
  assert.equal(nearestMark(marks, MARK_R - 0.005, 0, 6), 0);
});
test("sulla sagoma il segno è più piccolo: stesse regole con le sue misure", () => {
  // segno di raggio 0,024 (larghezza della sagoma = 1): prima entro 0,08 il tocco SPOSTAVA la freccia già messa,
  // e due frecce nella zona da 8 punti non si riuscivano a segnare
  const dots = [{ x: 0.5, y: 0.4 }];
  assert.equal(nearestMark(dots, 0.56, 0.4, 1, 0.024, 0.022), -1);
  assert.equal(nearestMark(dots, 0.53, 0.41, 1, 0.024, 0.022), 0);
});
