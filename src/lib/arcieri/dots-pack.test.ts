import assert from "node:assert/strict";
import test from "node:test";
import { packDots, packSagoma, unpackDots, unpackSagoma } from "./dots-pack.ts";

test("i tiri viaggiano come coppie con tre decimali e tornano punti", () => {
  const packed = packDots([{ nx: 0.123456789, ny: -0.98765 }, { nx: 1.15, ny: 0 }]);
  assert.deepEqual(packed, [[0.123, -0.988], [1.15, 0]]);
  assert.deepEqual(unpackDots(packed), [{ nx: 0.123, ny: -0.988 }, { nx: 1.15, ny: 0 }]);
});

test("i tiri sulla sagoma tengono punteggio, angolo e distanza", () => {
  const packed = packSagoma([{ score: 10, nx: 0.33333, ny: null, angle: "frontale", distance: 18 }, { score: 0, nx: -0.5, ny: 0.25, angle: "", distance: null }]);
  assert.deepEqual(packed, [[10, 0.333, null, "frontale", 18], [0, -0.5, 0.25, "", null]]);
  assert.deepEqual(unpackSagoma(packed), [
    { score: 10, nx: 0.333, ny: null, angle: "frontale", distance: 18 },
    { score: 0, nx: -0.5, ny: 0.25, angle: "", distance: null },
  ]);
});

test("così occupano meno della metà", () => {
  const dots = Array.from({ length: 1000 }, (_, i) => ({ nx: Math.sin(i) * 0.987654321, ny: Math.cos(i) * 0.123456789 }));
  assert.ok(JSON.stringify(packDots(dots)).length < JSON.stringify(dots).length / 2);
});
