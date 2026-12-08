import { test } from "node:test";
import assert from "node:assert/strict";
import { armBonesOf } from "./arm-bones.ts";

type V3 = [number, number, number];
const frame = (ua: number, fa: number): Record<number, V3> => ({ 11: [0.2, 1.4, 0], 13: [0.2 + ua, 1.4, 0], 15: [0.2 + ua + fa, 1.4, 0], 12: [-0.2, 1.4, 0], 14: [-0.2 - ua, 1.4, 0], 16: [-0.2 - ua, 1.4 - fa, 0] });

test("omero e avambraccio dell'arciere: la mediana dell'intero video, non il fotogramma sbagliato", () => {
  const frames = Array.from({ length: 40 }, () => frame(0.28, 0.26));
  // qualche fotogramma con l'omero «visto» lungo 12 cm o l'avambraccio 33 (profondità sbagliata)
  frames.push(frame(0.12, 0.33), frame(0.13, 0.33), frame(0.36, 0.2));
  const b = armBonesOf(frames)!;
  assert.ok(Math.abs(b.ua - 0.28) < 0.002, String(b.ua));
  assert.ok(Math.abs(b.fa - 0.26) < 0.002, String(b.fa));
});
test("con pochi fotogrammi o punti mancanti non decide", () => {
  assert.equal(armBonesOf([frame(0.28, 0.26), frame(0.28, 0.26)]), undefined);
  assert.equal(armBonesOf(Array.from({ length: 30 }, () => ({}))), undefined);
});
test("misure fuori dal corpo umano restano nei limiti", () => {
  const b = armBonesOf(Array.from({ length: 20 }, () => frame(0.6, 0.05)))!;
  assert.ok(b.ua <= 0.38 && b.fa >= 0.2);
});
