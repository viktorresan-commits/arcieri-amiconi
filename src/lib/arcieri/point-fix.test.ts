import { test } from "node:test";
import assert from "node:assert/strict";
import { pointHandles, moveHandle } from "./point-fix.ts";

const lm = Array.from({ length: 33 }, () => ({ x: 0.4, y: 0.5, z: 0, visibility: 0.9 }));
lm[15] = { x: 0.72, y: 0.43, z: 0, visibility: 0.95 }; // polso dell'arco (destro: sinistra della persona)
lm[16] = { x: 0.51, y: 0.4, z: 0, visibility: 0.3 }; // polso della corda, incerto
lm[14] = { x: 0.36, y: 0.395, z: 0, visibility: 0.9 }; // gomito della corda
const gear = { arrow: { x1: 0.51, y1: 0.4, x2: 0.9, y2: 0.41, tilt: -2, measured: true }, bow: { x1: 0.75, y1: 0.13, x2: 0.75, y2: 0.69, cant: 0, measured: false } };

test("propone cocca, punta, punte dell'arco, impugnatura, mano e gomito della corda", () => {
  const h = pointHandles(lm, gear, "destro");
  assert.deepEqual(h.map((x) => x.id), ["nock", "tip", "bowTop", "bowBottom", "grip", "drawHand", "drawElbow"]);
  const nock = h.find((x) => x.id === "nock")!;
  assert.deepEqual([nock.x, nock.y], [0.51, 0.4]);
});
test("segna incerti i punti letti male e l'arco non misurato", () => {
  const h = pointHandles(lm, gear, "destro");
  const sure = Object.fromEntries(h.map((x) => [x.id, x.sure]));
  assert.equal(sure.tip, true);
  assert.equal(sure.bowTop, false);
  assert.equal(sure.drawHand, false);
  assert.equal(sure.grip, true);
});
test("senza freccia o arco letti propone solo i punti del corpo", () => {
  assert.deepEqual(pointHandles(lm, { arrow: null, bow: null }, "destro").map((x) => x.id), ["grip", "drawHand", "drawElbow"]);
});
test("spostare la punta della freccia ricalcola l'inclinazione e la dà per misurata", () => {
  const r = moveHandle(lm, gear, "destro", "tip", 0.9, 0.4, 16 / 9);
  assert.equal(r.gear.arrow?.x2, 0.9);
  assert.equal(r.gear.arrow?.y2, 0.4);
  assert.ok(Math.abs(r.gear.arrow!.tilt) < 0.01);
  assert.equal(r.gear.arrow?.measured, true);
  assert.equal(gear.arrow.y2, 0.41, "l'originale non cambia");
});
test("spostare una punta dell'arco ricalcola l'inclinazione dell'arco", () => {
  const r = moveHandle(lm, gear, "destro", "bowTop", 0.7, 0.13, 1);
  // la cima va verso la mano della corda (che sta a sinistra): inclinazione positiva
  assert.ok(r.gear.bow!.cant > 4 && r.gear.bow!.cant < 6);
  assert.equal(r.gear.bow?.measured, true);
});
test("spostare un punto del corpo cambia solo quel punto e lo dà per sicuro", () => {
  const r = moveHandle(lm, gear, "destro", "drawElbow", 0.3, 0.38, 1);
  assert.deepEqual([r.lm[14].x, r.lm[14].y, r.lm[14].visibility], [0.3, 0.38, 1]);
  assert.equal(r.lm[16].x, 0.51);
  assert.equal(lm[14].x, 0.36, "l'originale non cambia");
});
test("il mancino usa i punti dell'altro lato", () => {
  const h = pointHandles(lm, gear, "mancino");
  assert.deepEqual([h.find((x) => x.id === "grip")!.x, h.find((x) => x.id === "drawHand")!.x], [0.51, 0.72]);
});
