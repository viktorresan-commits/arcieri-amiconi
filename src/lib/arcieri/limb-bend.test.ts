// La corda non si allunga: in trazione sono i flettenti a piegarsi.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bendLimb, limbBend } from "./anatomy-model.ts";

type V3 = [number, number, number];
const tips = (a: number): [V3, V3] => {
  const up = bendLimb(0.776, -0.128, a, 0.25, 0.526);
  const dn = bendLimb(-0.776, -0.128, a, 0.25, 0.526);
  return [[0, up[0], up[1]], [0, dn[0], dn[1]]];
};
const rope = 2 * 0.776;
const used = (a: number, nock: V3) => tips(a).reduce((t, p) => t + Math.hypot(p[0] - nock[0], p[1] - nock[1], p[2] - nock[2]), 0);

test("flettenti fermi ad arco armato, piegati in trazione: la corda resta della sua lunghezza", () => {
  assert.equal(limbBend(tips, [0, 0, -0.128], rope), 0);
  for (const draw of [0.3, 0.5, 0.7]) {
    const nock: V3 = [0, 0.03, -draw];
    const a = limbBend(tips, nock, rope);
    assert.ok(a > 0.05 && a < 1.1, `piega ${a}`);
    assert.ok(Math.abs(used(a, nock) - rope) < 0.002, `corda ${used(a, nock)}`);
    // con l'arco rigido la corda si allungava
    assert.ok(used(0, nock) > rope + 0.03);
  }
  // più si tira, più si piegano
  assert.ok(limbBend(tips, [0, 0, -0.7], rope) > limbBend(tips, [0, 0, -0.4], rope));
});

test("il flettente piegato non cambia lunghezza e il riser resta fermo", () => {
  assert.deepEqual(bendLimb(0.2, 0.01, 0.6, 0.25, 0.526), [0.2, 0.01]);
  let L = 0;
  let prev = bendLimb(0.25, 0, 0.6, 0.25, 0.526);
  for (let i = 1; i <= 50; i++) {
    const q = bendLimb(0.25 + (0.526 * i) / 50, 0, 0.6, 0.25, 0.526);
    L += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
  }
  assert.ok(Math.abs(L - 0.526) < 0.001);
  // la punta viene indietro (verso l'arciere) e verso il centro
  assert.ok(prev[1] < -0.1 && prev[0] < 0.776);
});
