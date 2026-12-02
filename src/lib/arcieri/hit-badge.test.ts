import assert from "node:assert/strict";
import { test } from "node:test";
import { BADGE_DX, BADGE_DY, tapTarget } from "./hit-badge.ts";

const pts = [{ x: 100, y: 100 }, { x: 200, y: 160 }];

test("un tocco sulla × toglie quella freccia", () => {
  assert.deepEqual(tapTarget(pts, 200 + BADGE_DX, 160 + BADGE_DY), { kind: "togli", index: 1 });
  assert.deepEqual(tapTarget(pts, 100 + BADGE_DX + 5, 100 + BADGE_DY - 4), { kind: "togli", index: 0 });
});

test("un tocco sul punto apre la freccia, non la toglie", () => {
  assert.deepEqual(tapTarget(pts, 102, 98), { kind: "freccia", index: 0 });
});

test("se la × di una freccia cade sopra un'altra freccia vince quella più vicina al dito", () => {
  const close = [{ x: 100, y: 100 }, { x: 100 - BADGE_DX + 2, y: 100 - BADGE_DY + 2 }];
  // la × della seconda freccia cade a 2 pixel dalla prima: il dito sulla prima apre la prima
  assert.deepEqual(tapTarget(close, 100, 100), { kind: "freccia", index: 0 });
  assert.deepEqual(tapTarget(close, 102 + 0.4, 102 + 0.4), { kind: "togli", index: 1 });
});

test("un tocco lontano da tutto è un punto vuoto", () => {
  assert.deepEqual(tapTarget(pts, 400, 400), { kind: "vuoto", index: -1 });
});
