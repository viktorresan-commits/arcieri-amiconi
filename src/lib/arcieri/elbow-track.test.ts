import { test } from "node:test";
import assert from "node:assert/strict";
import { trackElbow } from "./elbow-track.ts";

type V3 = [number, number, number];
const dist = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const A = 0.25;
const B = 0.25;
const S: V3 = [0, 0, 0];
const W: V3 = [0.3, 0, 0];
/** gomito sul cerchio (raggio 0,2 attorno all'asse spalla-polso) all'angolo dato */
const on = (th: number): V3 => [0.15, 0.2 * Math.cos(th), 0.2 * Math.sin(th)];

test("quando i punti tornano con le ossa, il gomito resta quello dato", () => {
  const frames = Array.from({ length: 40 }, (_, i) => ({ S, W, E: on(0.3 + i * 0.02) }));
  const out = trackElbow(frames, A, B);
  for (const [i, e] of out.entries()) assert.ok(e && dist(e, frames[i].E) < 0.004, `fotogramma ${i}: ${e && dist(e, frames[i].E)}`);
});
test("omero e avambraccio hanno sempre la loro lunghezza", () => {
  const frames = Array.from({ length: 30 }, (_, i) => ({ S, W: [0.3 + 0.002 * i, 0.005 * i, 0] as V3, E: [0.2, 0.15, 0.05 * Math.sin(i)] as V3 }));
  for (const [i, e] of trackElbow(frames, A, B).entries()) {
    assert.ok(e, `fotogramma ${i}`);
    assert.ok(Math.abs(dist(e, frames[i].S) - A) < 1e-6 && Math.abs(dist(e, frames[i].W) - B) < 1e-6, `fotogramma ${i}`);
  }
});
test("fra due posizioni che sullo schermo sono uguali (davanti o dietro) non salta da un fotogramma all'altro", () => {
  // sullo schermo il gomito è sempre lì; la profondità letta cambia segno a ogni fotogramma
  const frames = Array.from({ length: 40 }, (_, i) => ({ S, W, E: [0.15, 0.1, i % 2 ? -0.02 : 0.02] as V3 }));
  const out = trackElbow(frames, A, B);
  for (let i = 1; i < out.length; i++) assert.ok(dist(out[i]!, out[i - 1]!) < 0.02, `salto di ${dist(out[i]!, out[i - 1]!)} a ${i}`);
});
test("un movimento vero lo segue: se il gomito passa dall'altra parte e ci resta, ci va", () => {
  const frames = Array.from({ length: 60 }, (_, i) => ({ S, W, E: on(i < 30 ? 1.0 : -1.0) }));
  const out = trackElbow(frames, A, B);
  assert.ok(dist(out[10]!, on(1.0)) < 0.01);
  assert.ok(dist(out[50]!, on(-1.0)) < 0.01);
});
test("braccio teso oltre le ossa, o fotogramma senza punti: resta com'è (null)", () => {
  const out = trackElbow([null, { S, W: [0.6, 0, 0], E: [0.3, 0.01, 0] }, { S, W, E: on(0.5) }], A, B);
  assert.equal(out[0], null);
  assert.equal(out[1], null);
  assert.ok(out[2]);
});
test("una posa impossibile si evita: fra le due posizioni uguali sullo schermo va in quella che il corpo può fare", () => {
  const frames = Array.from({ length: 20 }, () => ({ S, W, E: [0.15, 0.1, 0.03] as V3 }));
  // il corpo non può avere il gomito davanti (da 5 cm dietro in poi va bene)
  const out = trackElbow(frames, A, B, (_i, e) => (e[2] > -0.05 ? 10 : 0));
  for (const e of out) assert.ok(e && e[2] < 0, String(e));
  // senza il limite sta dove lo legge il video
  for (const e of trackElbow(frames, A, B)) assert.ok(e && e[2] > 0, String(e));
});
