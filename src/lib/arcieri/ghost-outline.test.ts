import { test } from "node:test";
import assert from "node:assert/strict";
import { maskEdges } from "./ghost-outline.ts";

test("di un quadrato pieno restano solo le celle di bordo", () => {
  const W = 6, H = 6;
  const m = new Uint8Array(W * H);
  for (let y = 1; y <= 4; y++) for (let x = 1; x <= 4; x++) m[y * W + x] = 1;
  const e = maskEdges(m, W, H);
  assert.equal(e.length / 2, 12);
  const has = (x: number, y: number) => { for (let i = 0; i < e.length; i += 2) if (e[i] === x && e[i + 1] === y) return true; return false; };
  assert.equal(has(1, 1), true);
  assert.equal(has(2, 2), false);
});
test("una maschera vuota non dà contorno", () => {
  assert.equal(maskEdges(new Uint8Array(16), 4, 4).length, 0);
});
test("il corpo che tocca il margine ha il bordo anche lì", () => {
  const m = new Uint8Array(9).fill(1);
  assert.equal(maskEdges(m, 3, 3).length / 2, 8);
});

import { diffEdges } from "./ghost-outline.ts";
const box = (W: number, H: number, x0: number, y0: number, x1: number, y1: number) => {
  const m = new Uint8Array(W * H);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * W + x] = 1;
  return m;
};
test("dove le due sagome coincidono non resta contorno", () => {
  const a = box(20, 20, 4, 4, 12, 12);
  assert.equal(diffEdges(a, a, 20, 20, 2).length, 0);
});
test("resta solo il contorno della parte che si sposta", () => {
  const own = box(30, 20, 4, 4, 12, 12);
  const fixed = box(30, 20, 4, 4, 22, 12); // la sagoma corretta arriva più a destra
  const e = diffEdges(own, fixed, 30, 20, 2);
  assert.ok(e.length > 0);
  for (let i = 0; i < e.length; i += 2) assert.ok(e[i] > 12, `x=${e[i]}`);
});
