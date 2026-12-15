import { test } from "node:test";
import assert from "node:assert/strict";
import { armBonesOf, armBonesSeen } from "./arm-bones.ts";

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

// ---- le ossa del braccio da come si VEDONO nel video (per decidere le profondità) ----
// un braccio visto con l'omero lungo `seen` (nel piano del video) e fuori piano di quanto serve a farlo lungo L
const seenFrame = (uaL: number, faL: number, uaR: number, faR: number): Record<number, V3> => ({
  11: [0.2, 1.4, 0], 13: [0.2 + uaL, 1.4, 0.07], 15: [0.2 + uaL + faL, 1.4, -0.05],
  12: [-0.2, 1.4, 0], 14: [-0.2 - uaR, 1.4, 0.2], 16: [-0.2 - uaR, 1.4 - faR, 0.3],
});
const prior = { ua: 0.3, fa: 0.27 };

test("un osso è lungo quanto il più lungo che si vede: di scorcio sembra più corto, mai più lungo", () => {
  // quasi sempre di scorcio (20 cm), per un tratto nel piano del video (28 cm): l'omero è 28, non la mediana
  const frames = [...Array.from({ length: 70 }, () => seenFrame(0.2, 0.2, 0.19, 0.21)), ...Array.from({ length: 30 }, () => seenFrame(0.28, 0.26, 0.2, 0.2))];
  const b = armBonesSeen(frames, prior);
  assert.ok(Math.abs(b.ua - 0.28) < 0.003, String(b.ua));
  assert.ok(Math.abs(b.fa - 0.26) < 0.003, String(b.fa));
});
test("conta il braccio che si vede meglio: l'altro può restare di scorcio per tutto il video", () => {
  const frames = [...Array.from({ length: 60 }, () => seenFrame(0.18, 0.2, 0.2, 0.19)), ...Array.from({ length: 40 }, () => seenFrame(0.18, 0.2, 0.29, 0.27))];
  const b = armBonesSeen(frames, prior);
  assert.ok(Math.abs(b.ua - 0.29) < 0.003, String(b.ua));
  assert.ok(Math.abs(b.fa - 0.27) < 0.003, String(b.fa));
});
test("un punto saltato per un paio di fotogrammi non allunga l'osso", () => {
  const frames = [...Array.from({ length: 98 }, () => seenFrame(0.27, 0.25, 0.27, 0.25)), seenFrame(0.5, 0.45, 0.27, 0.25), seenFrame(0.27, 0.25, 0.52, 0.47)];
  const b = armBonesSeen(frames, prior);
  assert.ok(Math.abs(b.ua - 0.27) < 0.003, String(b.ua));
  assert.ok(Math.abs(b.fa - 0.25) < 0.003, String(b.fa));
});
test("resta vicino alle proporzioni del corpo: mai sotto l'85% né sopra il 110%", () => {
  // sempre di scorcio (video ripreso lungo la linea di tiro): non si può credere che l'omero sia 15 cm
  const short = armBonesSeen(Array.from({ length: 60 }, () => seenFrame(0.15, 0.14, 0.15, 0.14)), prior);
  assert.ok(Math.abs(short.ua - 0.3 * 0.85) < 1e-9 && Math.abs(short.fa - 0.27 * 0.85) < 1e-9, JSON.stringify(short));
  const long = armBonesSeen(Array.from({ length: 60 }, () => seenFrame(0.4, 0.36, 0.4, 0.36)), prior);
  assert.ok(Math.abs(long.ua - 0.3 * 1.1) < 1e-9 && Math.abs(long.fa - 0.27 * 1.1) < 1e-9, JSON.stringify(long));
});
test("con pochi fotogrammi valgono le proporzioni del corpo", () => {
  assert.deepEqual(armBonesSeen(Array.from({ length: 5 }, () => seenFrame(0.26, 0.25, 0.26, 0.25)), prior), prior);
  assert.deepEqual(armBonesSeen([null, undefined, {}], prior), prior);
});
