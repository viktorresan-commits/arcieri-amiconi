// Riconoscere dal video se l'arco è «a bastone» o ha il riser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { KIND_SIDE, bowKindFrom, gripThickness } from "./bow-kind.ts";

/** ritaglio con un arco verticale scuro spesso `cm` su fondo chiaro; il braccio arriva da sinistra */
const crop = (n: number, cm: number) => {
  const im = new Uint8Array(n * n).fill(220);
  const half = ((cm / 100) * (n / KIND_SIDE)) / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.abs(x - (n - 1) / 2) <= half) im[y * n + x] = 60;
  return im;
};

test("spessore dell'arco sopra e sotto la mano, in centimetri", () => {
  for (const cm of [2.5, 6]) {
    const t = gripThickness(crop(184, cm), 184, 1, 0);
    assert.equal(t.length, 6);
    for (const v of t) assert.ok(Math.abs(v - cm) < 0.9, `${cm} cm letto ${v}`);
  }
  // fondo uniforme: niente arco, niente misura
  assert.equal(gripThickness(new Uint8Array(184 * 184).fill(200), 184, 1, 0).length, 0);
});

test("bastone sotto 3,8 cm, ricurvo sopra 4,8, in mezzo o con poche misure non si decide", () => {
  const many = (v: number) => Array.from({ length: 30 }, (_, i) => v + (i % 3) * 0.1);
  assert.equal(bowKindFrom(many(2.4)), "bastone");
  assert.equal(bowKindFrom(many(6)), "ricurvo");
  assert.equal(bowKindFrom(many(4.2)), null);
  assert.equal(bowKindFrom([2, 2, 2]), null);
});
