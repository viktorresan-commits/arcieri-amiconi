import { test } from "node:test";
import assert from "node:assert/strict";
import { torsoLengthOf, torsoShift } from "./torso-rigid.ts";

type V3 = [number, number, number];
const frame = (len: number, lean = 0): Record<number, V3> => ({ 11: [0.18 + lean, 0.7 + len, 0], 12: [-0.18 + lean, 0.7 + len, 0], 23: [0.1, 0.7, 0], 24: [-0.1, 0.7, 0] });
const lenOf = (J: Record<number, V3>, s: V3) => Math.hypot((J[11][0] + J[12][0]) / 2 + s[0] - (J[23][0] + J[24][0]) / 2, (J[11][1] + J[12][1]) / 2 + s[1] - (J[23][1] + J[24][1]) / 2, s[2]);

test("la lunghezza del busto dell'arciere è la mediana di tutto il video; con pochi fotogrammi non decide", () => {
  const frames = [...Array.from({ length: 30 }, () => frame(0.61)), ...Array.from({ length: 8 }, () => frame(0.51))];
  assert.ok(Math.abs(torsoLengthOf(frames)! - 0.61) < 1e-9);
  assert.equal(torsoLengthOf([frame(0.61), null]), null);
});
test("busto schiacciato (una mano davanti all'obiettivo): la parte alta del corpo torna su, lungo il busto, fino al minimo ammesso", () => {
  const J = frame(0.51);
  const s = torsoShift(J, 0.61)!;
  assert.ok(s && s[1] > 0.05 && Math.abs(s[0]) < 1e-9);
  assert.ok(Math.abs(lenOf(J, s) - 0.61 * 0.94) < 1e-9, String(lenOf(J, s)));
});
test("busto allungato: torna giù fino al massimo ammesso", () => {
  const J = frame(0.7);
  assert.ok(Math.abs(lenOf(J, torsoShift(J, 0.61)!) - 0.61 * 1.03) < 1e-9);
});
test("chi si piega un poco resta com'è: dentro i limiti non si tocca niente", () => {
  assert.equal(torsoShift(frame(0.59), 0.61), null);
  assert.equal(torsoShift(frame(0.62), 0.61), null);
});
test("lo spostamento segue il busto inclinato, non la verticale", () => {
  const J = frame(0.5, 0.2);
  const s = torsoShift(J, 0.61)!;
  assert.ok(s[0] > 0.01 && s[1] > 0.01 && Math.abs(s[0] / s[1] - 0.2 / 0.5) < 1e-9);
});
test("senza spalle o anche: niente", () => {
  assert.equal(torsoShift({ 11: [0, 1, 0], 12: [0, 1, 0] }, 0.61), null);
});
