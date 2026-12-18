import { test } from "node:test";
import assert from "node:assert/strict";
import { faceBehindArm } from "./motion-solve";

const lm = (o: Record<number, [number, number]>) => { const a: any[] = []; for (let i = 0; i < 33; i++) a.push({ x: 0.5, y: 0.9, z: 0, visibility: 1 }); for (const k in o) a[+k] = { x: o[k][0], y: o[k][1], z: 0, visibility: 1 }; return a; };
const base = { 7: [0.5, 0.3], 8: [0.52, 0.3], 11: [0.6, 0.4], 12: [0.4, 0.4] } as Record<number, [number, number]>;

test("avambraccio davanti al viso: il viso è coperto", () => {
  // gomito a sinistra della testa, polso a destra, alla stessa altezza del viso
  assert.equal(faceBehindArm(lm({ ...base, 14: [0.3, 0.29], 16: [0.62, 0.31] }), 1), true);
});
test("mano all'ancoraggio (il viso sta oltre il polso): il viso si vede", () => {
  assert.equal(faceBehindArm(lm({ ...base, 14: [0.2, 0.31], 16: [0.47, 0.32] }), 1), false);
});
test("braccio lungo il fianco: il viso si vede", () => {
  assert.equal(faceBehindArm(lm({ ...base, 14: [0.38, 0.55], 16: [0.38, 0.7] }), 1), false);
});
