// Si lancia impacchettata: esbuild src/lib/arcieri/head-contact.test.ts --bundle --platform=node --format=esm --outfile=/tmp/head-contact.mjs && node --test /tmp/head-contact.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepArmsOut } from "./anatomy-model";
type V3 = [number, number, number];
/** testa girata verso il bersaglio (+x), centro del cranio nell'origine; mano destra (punti da 54) */
function scene(wrist: V3, mcp: V3, tip: V3) {
  const J: Record<number, V3> = { 7: [0, -0.025, 0.07], 8: [0, -0.025, -0.07], 11: [0.18, -0.25, 0], 12: [-0.18, -0.25, 0], 23: [0.12, -0.78, 0], 24: [-0.12, -0.78, 0], 13: [0.45, -0.24, 0], 15: [0.7, -0.22, 0], 14: [-0.3, -0.1, 0.12], 16: wrist };
  for (let k = 0; k < 21; k++) J[54 + k] = [mcp[0], mcp[1], mcp[2]];
  J[54] = wrist;
  J[54 + 8] = tip;
  return J;
}
test("all'ancoraggio la mano appoggiata alla guancia non viene allontanata dal viso", () => {
  // polso sotto l'orecchio, nocche sulla guancia a 7,6 cm dal centro, indice all'angolo della bocca
  const J = scene([-0.07, -0.065, 0.074], [0.02, -0.065, 0.076], [0.09, -0.085, 0.04]);
  keepArmsOut(J, null);
  assert.ok(J[63][2] < 0.082, `nocche a ${(J[63][2] * 100).toFixed(1)} cm`);
  assert.ok(J[62][2] < 0.046, `punta dell'indice a ${(J[62][2] * 100).toFixed(1)} cm`);
});
test("una mano dentro il cranio viene sempre portata fuori", () => {
  const J = scene([0, 0.02, 0.02], [0.03, 0.02, 0.02], [0.06, 0.02, 0.02]);
  keepArmsOut(J, null);
  assert.ok(J[16][2] > 0.1, `polso a ${(J[16][2] * 100).toFixed(1)} cm`);
});
