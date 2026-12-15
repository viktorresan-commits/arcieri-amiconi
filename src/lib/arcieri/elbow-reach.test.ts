import { test } from "node:test";
import assert from "node:assert/strict";
import { minReach, reachPushes, seatKeepsReach, spreadPush } from "./elbow-reach.ts";

type V3 = [number, number, number];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const elbowDeg = (a: number, b: number, d: number) => (Math.acos((a * a + b * b - d * d) / (2 * a * b)) * 180) / Math.PI;
const S: V3 = [-0.18, 1.34, 0];

test("la distanza minima spalla-polso è quella del gomito piegato al massimo", () => {
  const d = minReach(0.28, 0.27, 30);
  assert.ok(Math.abs(elbowDeg(0.28, 0.27, d) - 30) < 1e-6, String(d));
  assert.ok(d > 0.14 && d < 0.15, String(d));
});
test("polso troppo vicino alla spalla: si allontana in profondità, dalla parte dove sta già, fino al limite", () => {
  const dMin = minReach(0.28, 0.27, 30);
  // sullo schermo a 9 cm dalla spalla, 2 cm verso la camera: col gomito a 19°
  const W: V3 = [-0.14, 1.42, 0.02];
  const [p] = reachPushes([{ S, W }], dMin, () => -1);
  assert.ok(p > 0, String(p));
  const W2: V3 = [W[0], W[1], W[2] + p];
  assert.ok(Math.abs(dist(S, W2) - dMin) < 1e-9, String(dist(S, W2)));
  // dall'altra parte, se è lì che sta
  const [q] = reachPushes([{ S, W: [W[0], W[1], -0.02] }], dMin, () => 1);
  assert.ok(q < 0 && Math.abs(q + p) < 1e-9, String(q));
});
test("polso abbastanza lontano (sullo schermo o in profondità): niente da spostare", () => {
  const dMin = minReach(0.28, 0.27, 30);
  assert.deepEqual(reachPushes([{ S, W: [0.02, 1.45, 0] }, { S, W: [-0.14, 1.42, 0.14] }, null], dMin, () => 1), [0, 0, 0]);
});
test("un tratto intero va dalla stessa parte: quella dove il polso sta di più, o il davanti del petto se non si capisce", () => {
  const dMin = minReach(0.28, 0.27, 30);
  // il polso oscilla attorno al piano della spalla: più spesso davanti
  const zs = [0.03, 0.02, -0.005, 0.01, 0.02];
  const pushes = reachPushes(zs.map((z) => ({ S, W: [-0.14, 1.42, z] as V3 })), dMin, () => -1);
  for (const [i, p] of pushes.entries()) assert.ok(zs[i] + p > 0.1, `fotogramma ${i}: ${zs[i] + p}`);
  // esattamente nel piano della spalla: decide il davanti del petto
  const flat = reachPushes([0, 0, 0].map(() => ({ S, W: [-0.14, 1.42, 0] as V3 })), dMin, () => -1);
  for (const p of flat) assert.ok(p < -0.1, String(p));
});
test("la spinta arriva piano: mai meno di quella che serve, e senza scalini", () => {
  const need = [0, 0, 0, 0, 0, 0, 0.06, 0.06, 0.04, 0, 0, 0, 0, 0, 0];
  const out = spreadPush(need, 3);
  for (const [i, v] of need.entries()) assert.ok(out[i] >= v - 1e-12, `fotogramma ${i}: ${out[i]} < ${v}`);
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i] - out[i - 1]) <= 0.06 / 3 + 1e-9, `scalino a ${i}: ${out[i] - out[i - 1]}`);
  assert.equal(out[0], 0);
  assert.equal(out[out.length - 1], 0);
});
test("spinte dalle due parti nello stesso filmato restano ognuna dalla sua", () => {
  const need = [0.05, 0.05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -0.04, -0.04];
  const out = spreadPush(need, 2);
  assert.ok(out[0] >= 0.05 - 1e-12 && out[1] >= 0.05 - 1e-12);
  assert.ok(out[12] <= -0.04 + 1e-12 && out[13] <= -0.04 + 1e-12);
  assert.equal(out[7], 0);
});
test("la mano non si mette sulla corda se per arrivarci il polso finirebbe troppo vicino alla spalla", () => {
  const dMin = minReach(0.28, 0.27, 30);
  // prima a 16 cm dalla spalla, sulla corda a 10: il gomito si chiuderebbe a 20°
  assert.equal(seatKeepsReach(S, [-0.06, 1.46, 0.02], [-0.11, 1.42, 0.02], dMin), false);
  // sulla corda resta lontano abbastanza
  assert.equal(seatKeepsReach(S, [0.1, 1.5, 0], [0.12, 1.5, 0.02], dMin), true);
  // era già troppo vicino e la corda lo allontana: va bene
  assert.equal(seatKeepsReach(S, [-0.14, 1.42, 0], [-0.12, 1.44, 0.03], dMin), true);
});
