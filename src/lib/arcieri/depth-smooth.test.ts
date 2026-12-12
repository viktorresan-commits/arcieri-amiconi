// La profondità del gomito lisciata nel tempo: un movimento veloce non deve diventare uno scalino.
import assert from "node:assert/strict";
import { test } from "node:test";
import { smoothDepth } from "./depth-smooth.ts";

const maxStep = (v: (number | null)[]) => {
  let m = 0;
  for (let i = 1; i < v.length; i++) if (v[i] != null && v[i - 1] != null) m = Math.max(m, Math.abs((v[i] as number) - (v[i - 1] as number)));
  return m;
};
// il gomito della corda che scende dopo il tiro, come esce dal risolutore (metri, un valore per fotogramma)
const DISCESA = [0.25, 0.25, 0.24, 0.22, 0.17, 0.12, 0.06, -0.03, -0.1, -0.16, -0.21, -0.24, -0.24, -0.24];

test("una discesa veloce lontana dal rilascio si ammorbidisce, non diventa uno scalino", () => {
  const out = smoothDepth(DISCESA, 2.4, []);
  assert.ok(maxStep(out) < maxStep(DISCESA), `scalino ${maxStep(out).toFixed(3)} contro ${maxStep(DISCESA).toFixed(3)} di partenza`);
  assert.ok(maxStep(out) < 0.08);
});

test("senza sapere dove sono i rilasci resta la regola di prima (che quello scalino lo accentuava)", () => {
  const out = smoothDepth(DISCESA, 2.4, null);
  assert.ok(maxStep(out) > maxStep(DISCESA));
});

test("al rilascio il salto è vero e resta", () => {
  const z = [...new Array(10).fill(0.2), ...new Array(10).fill(-0.05)];
  const out = smoothDepth(z, 2.4, [9]);
  assert.ok(Math.abs((out[10] as number) - (out[9] as number)) > 0.22);
});

test("lo stesso salto lontano dal rilascio si distende su più fotogrammi", () => {
  const z = [...new Array(10).fill(0.2), ...new Array(10).fill(-0.05)];
  const out = smoothDepth(z, 2.4, [2]);
  assert.ok(Math.abs((out[10] as number) - (out[9] as number)) < 0.1);
});

test("i fotogrammi senza gomito restano vuoti e un valore fermo resta fermo", () => {
  const out = smoothDepth([0.1, null, 0.1, 0.1, null], 2.4, []);
  assert.deepEqual(out.map((v) => (v == null ? null : Math.round(v * 1000) / 1000)), [0.1, null, 0.1, 0.1, null]);
});
