import { test } from "node:test";
import assert from "node:assert/strict";
import { rigidShoulders, shoulderWidthOf } from "./shoulder-rigid.ts";

type V3 = [number, number, number];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const frame = (w: number, tilt = 0, z = 0): Record<number, V3> => ({ 11: [w / 2, 1.4 + tilt / 2, z / 2], 12: [-w / 2, 1.4 - tilt / 2, -z / 2], 13: [0.5, 1.4, 0], 23: [0.1, 0.8, 0] });

test("la larghezza delle spalle dell'arciere è la mediana di tutto il video", () => {
  const frames = [...Array.from({ length: 30 }, () => frame(0.36)), ...Array.from({ length: 9 }, () => frame(0.42)), ...Array.from({ length: 9 }, () => frame(0.31))];
  assert.ok(Math.abs(shoulderWidthOf(frames)! - 0.36) < 1e-9);
});
test("con pochi fotogrammi non decide", () => {
  assert.equal(shoulderWidthOf([frame(0.36), frame(0.36), null, {}]), null);
});
test("le spalle tengono la stessa larghezza in ogni fotogramma: si avvicinano o si allontanano dal loro centro", () => {
  for (const w of [0.31, 0.36, 0.42]) {
    const f = frame(w, 0.03, 0.04);
    const mid = [(f[11][0] + f[12][0]) / 2, (f[11][1] + f[12][1]) / 2, (f[11][2] + f[12][2]) / 2];
    const r = rigidShoulders(f, 0.36)!;
    assert.ok(Math.abs(dist(r[11], r[12]) - 0.36) < 1e-9, `larghezza ${dist(r[11], r[12])}`);
    // il centro delle spalle resta dov'era
    for (let k = 0; k < 3; k++) assert.ok(Math.abs((r[11][k] + r[12][k]) / 2 - mid[k]) < 1e-9);
  }
});
test("la linea delle spalle resta inclinata e girata com'era (una spalla alta resta alta)", () => {
  const f = frame(0.42, 0.06, 0.1);
  const r = rigidShoulders(f, 0.36)!;
  const before = [f[11][0] - f[12][0], f[11][1] - f[12][1], f[11][2] - f[12][2]];
  const after = [r[11][0] - r[12][0], r[11][1] - r[12][1], r[11][2] - r[12][2]];
  const k = after[0] / before[0];
  assert.ok(k > 0 && Math.abs(after[1] / before[1] - k) < 1e-9 && Math.abs(after[2] / before[2] - k) < 1e-9);
  assert.ok(r[11][1] > r[12][1], "la spalla più alta resta la più alta");
});
test("senza una delle spalle, o con le spalle sovrapposte, il fotogramma resta com'è", () => {
  assert.equal(rigidShoulders({ 11: [0.2, 1.4, 0] }, 0.36), null);
  assert.equal(rigidShoulders({ 11: [0, 1.4, 0], 12: [0, 1.4, 0] }, 0.36), null);
});
