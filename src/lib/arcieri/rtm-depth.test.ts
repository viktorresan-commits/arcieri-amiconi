import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSimcc } from "./rtm-pose.ts";
import { fillRtm, fuseRtm, type RtmRead } from "./rtm-fuse.ts";
import { packLm, unpackLm } from "./gesture-record.ts";
import type { Landmark } from "./pose-analysis.ts";

const read = (z: number): RtmRead => ({ x: new Float32Array(133).fill(0.5), y: new Float32Array(133).fill(0.5), s: new Float32Array(133).fill(0.9), z: new Float32Array(133).fill(z) });
const body = (): Landmark[] => Array.from({ length: 133 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));

test("profondità del modello 3D: più vicino alla camera = positivo, in metri", () => {
  const K = 2;
  const nx = 576;
  const ny = 768;
  const sx = new Float32Array(K * nx);
  const sy = new Float32Array(K * ny);
  const sz = new Float32Array(K * nx);
  sx[100] = sy[100] = sx[nx + 100] = sy[ny + 100] = 1;
  // il modello conta la profondità crescente allontanandosi: 144 (su 576) = un quarto, cioè mezzo intervallo più vicino
  sz[144] = 1;
  sz[nx + 288] = 1;
  const r = decodeSimcc(sx, sy, nx, ny, { cx: 100, cy: 100, bw: 288, bh: 384, W: 200, H: 200 }, sz, nx);
  assert.ok(r.z);
  assert.ok(Math.abs(r.z![0] - 2.1744869 / 2) < 1e-4);
  assert.ok(Math.abs(r.z![1]) < 1e-6);
  // senza la terza uscita (modello di prima) niente profondità
  assert.equal(decodeSimcc(sx, sy, nx, ny, { cx: 100, cy: 100, bw: 288, bh: 384, W: 200, H: 200 }).z, undefined);
});

test("la profondità del modello 3D arriva sui punti del corpo e si salva con il gesto", () => {
  const lm = fuseRtm(body(), read(0.25), 1)!;
  assert.equal(lm[13].zd, 0.25);
  assert.equal(lm[33].zd, undefined);
  const back = unpackLm(packLm(lm))!;
  assert.equal(back.length, 133);
  assert.equal(back[13].zd, 0.25);
  assert.equal(back[13].x, 0.5);
  // i salvataggi di prima (senza profondità) si leggono come prima
  const old = unpackLm(packLm(body()))!;
  assert.equal(old[13].zd, undefined);
  // una lettura senza profondità toglie quella vecchia rimasta sul punto
  const r = read(0);
  delete r.z;
  assert.equal(fuseRtm(lm, r, 1)![13].zd, undefined);
});

test("tra due letture la profondità del modello 3D va in linea retta", () => {
  const mp = [body(), body(), body()];
  const f = fillRtm(mp, [read(0), null, read(0.4)]);
  assert.ok(Math.abs(f[1]!.z![7] - 0.2) < 1e-6);
});

test("seconda lettura sulle mani: riquadro del busto e mani sostituite solo se viste", async () => {
  const { upperBox, mergeHands } = await import("./rtm-pose.ts");
  const r = read(0);
  // testa e braccia in alto, mani ai lati
  for (let k = 0; k <= 10; k++) {
    r.x[k] = 0.4 + 0.02 * k;
    r.y[k] = 0.2 + 0.01 * k;
  }
  for (let k = 91; k < 133; k++) {
    r.x[k] = k < 112 ? 0.3 : 0.7;
    r.y[k] = 0.3;
  }
  const person = { x: 0.25, y: 0.15, w: 0.5, h: 0.8 };
  const ub = upperBox(r, person)!;
  assert.ok(Math.abs(ub.x - 0.3) < 1e-6 && Math.abs(ub.x + ub.w - 0.7) < 1e-6);
  assert.ok(ub.h < person.h * 0.75);
  // mani lungo i fianchi: il riquadro non stringe, niente seconda lettura
  for (let k = 91; k < 133; k++) r.y[k] = 0.85;
  assert.equal(upperBox(r, person), null);
  // unione: la mano vista nella seconda lettura sostituisce, quella non vista resta
  const fine = read(0);
  fine.x.fill(0.9);
  for (let k = 112; k < 133; k++) fine.s[k] = 0.1;
  mergeHands(r, fine);
  assert.ok(Math.abs(r.x[95] - 0.9) < 1e-6);
  assert.ok(Math.abs(r.x[120] - 0.7) < 1e-6);
  assert.ok(Math.abs(r.x[5] - 0.5) < 1e-6, "il corpo non si tocca");
});

test("gambe fuori inquadratura: i punti sul bordo non valgono come visti", async () => {
  const { edgePoints } = await import("./rtm-fuse.ts");
  const r = read(0.1);
  // ginocchio sinistro (COCO 13) sul bordo in basso, gomito destro (COCO 8) sul bordo a sinistra
  r.y[13] = 0.995;
  r.x[8] = 0.002;
  const off = edgePoints(r);
  assert.deepEqual([...off].sort((a, b) => a - b), [25, 27, 29, 31]);
  const mp = body();
  mp[25] = { x: 0.5, y: 1.05, z: 0, visibility: 0.4 };
  const lm = fuseRtm(mp, r, 1)!;
  assert.equal(lm[25].y, 1.05, "resta la stima di MediaPipe, fuori dal fotogramma");
  assert.ok((lm[25].visibility ?? 1) <= 0.1);
  assert.equal(lm[25].zd, undefined);
  assert.ok(Math.abs(lm[14].x - 0.002) < 1e-6, "il gomito sul bordo resta letto");
  assert.ok(Math.abs(lm[26].y - 0.5) < 1e-6, "l'altra gamba non si tocca");
});
