import test from "node:test";
import assert from "node:assert/strict";
import { flatToString } from "./hook-flat.ts";

const norm = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: [number, number, number], b: [number, number, number]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** verso perpendicolare al piano della corda: verso chi guarda */
const out: [number, number, number] = [0, 0, 1];

test("a zero le dita seguono l'avambraccio come prima", () => {
  const F = norm([1, 0.1, -0.5]);
  const r = flatToString(F, out, 0);
  assert.ok(Math.abs(dot(r, F) - 1) < 1e-9, `${r}`);
});

test("a uno le dita stanno nel piano della corda", () => {
  const r = flatToString(norm([1, 0.1, -0.5]), out, 1);
  assert.ok(Math.abs(dot(r, out)) < 1e-9, `fuori dal piano di ${dot(r, out)}`);
});

test("a metà strada le dita escono dal piano meno di prima, ma non del tutto", () => {
  const F = norm([1, 0.1, -0.5]);
  const r = flatToString(F, out, 0.5);
  const prima = Math.abs(dot(F, out));
  const dopo = Math.abs(dot(r, out));
  assert.ok(dopo < prima && dopo > 0, `prima ${prima}, dopo ${dopo}`);
});

test("un verso già nel piano non si muove", () => {
  const F = norm([1, 0.2, 0]);
  const r = flatToString(F, out, 1);
  assert.ok(Math.abs(dot(r, F) - 1) < 1e-9, `${r}`);
});
