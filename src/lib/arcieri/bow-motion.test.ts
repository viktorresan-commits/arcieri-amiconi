// Lo scatto del rilascio visto nei pixel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bowMotion, motionSnaps } from "./bow-motion.ts";

const W = 60;
const H = 100;
const lm = () => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.3, y: 0.3 }));
  p[0] = { x: 0.3, y: 0.25 };
  p[11] = { x: 0.36, y: 0.32 };
  p[12] = { x: 0.24, y: 0.32 };
  p[15] = { x: 0.7, y: 0.32 }; // mano dell'arco, lontana dal viso
  p[16] = { x: 0.32, y: 0.28 }; // mano della corda, al viso
  return p;
};

test("cambia solo la zona dell'arco: conta; cambia tutto il fotogramma (camera mossa): non conta", () => {
  const a = new Uint8Array(W * H).fill(100);
  const b = a.slice();
  for (let y = 20; y < 45; y++) for (let x = 40; x < 44; x++) b[y * W + x] = 200;
  const v = bowMotion(a, b, W, H, lm())!;
  assert.ok(v > 0.02, String(v));
  assert.equal(bowMotion(a, a.slice().fill(160), W, H, lm()), 0);
  assert.equal(bowMotion(a, a, W, H, lm()), 0);
  assert.equal(bowMotion(a, b, W, H, null), null);
});

test("scatto: zona ferma che cambia di colpo e resta mossa; un movimento lento non lo è", () => {
  const mk = (v: number[]) => v.map((mv, i) => ({ t: i / 30, mv }));
  const quiet = Array.from({ length: 20 }, () => 0.001);
  const snap = motionSnaps(mk([...quiet, 0.007, 0.02, 0.025, 0.02, 0.015, 0.01]));
  assert.equal(snap.length, 1);
  assert.ok(Math.abs(snap[0].t - 20 / 30) < 1e-9);
  assert.ok(snap[0].z >= 6 && snap[0].z <= 20);
  // trazione lenta: sale piano
  assert.equal(motionSnaps(mk([...quiet, 0.002, 0.003, 0.004, 0.005, 0.006, 0.007, 0.008])).length, 0);
  // zona già mossa prima (l'arciere si sta muovendo): niente scatto
  assert.equal(motionSnaps(mk([...quiet.map(() => 0.02), 0.05, 0.06, 0.06, 0.05])).length, 0);
  // senza misura (video non leggibile) non inventa
  assert.equal(motionSnaps(quiet.map((_, i) => ({ t: i / 30 }))).length, 0);
});

test("dopo il rilascio la freccia vista sull'arco si toglie, fino al prossimo incocco", async () => {
  const { clearFlownArrows } = await import("./pose-analysis.ts");
  const arrow = { x1: 0, y1: 0, x2: 1, y2: 0, tilt: 0 };
  const bow = { x1: 0, y1: 0, x2: 0, y2: 1, cant: 0 };
  const mk = (t: number, spread: number) => ({ t, lm: null, m: { spread } as never, g: { arrow, bow } });
  const s = [mk(0, 2), mk(1, 2), mk(1.2, 2.2), mk(2, 2), mk(3, 0.4), mk(4, 2)];
  const out = clearFlownArrows(s, [{ release: 1 }]);
  assert.ok(out[0].g?.arrow, "prima del rilascio resta");
  assert.equal(out[1].g?.arrow, null);
  assert.equal(out[2].g?.arrow, null);
  assert.ok(out[2].g?.bow, "l'arco resta");
  assert.equal(out[3].g?.arrow, null);
  assert.ok(out[4].g?.arrow, "mani di nuovo vicine: nuova freccia");
  assert.ok(out[5].g?.arrow);
  // senza rilascio non tocca niente
  assert.equal(clearFlownArrows(s, [{ release: null }])[2].g?.arrow, arrow);
});
