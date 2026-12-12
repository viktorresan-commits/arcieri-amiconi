// Quanto un fotogramma è «dentro un tiro»: lì valgono le regole dell'ancoraggio, fuori no.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shotGate } from "./shot-gate.ts";

/** un filmato a 10 fotogrammi al secondo, con il tiro fra i secondi from e to */
const film = (seconds: number, from: number, to: number) => Array.from({ length: seconds * 10 + 1 }, (_, i) => ({ t: i / 10, armed: i / 10 >= from && i / 10 < to }));

test("senza tiri riconosciuti non c'è cancello: valgono le regole di sempre", () => {
  assert.equal(shotGate([{ t: 0 }, { t: 0.1 }, { t: 0.2, armed: false }]), null);
});

test("dentro il tiro vale 1, lontano dal tiro 0", () => {
  const g = shotGate(film(6, 2, 4))!;
  assert.equal(g[25], 1);
  assert.equal(g[39], 1);
  assert.equal(g[0], 0);
  assert.equal(g[60], 0);
});

test("dopo il rilascio (e prima dell'alzata) si spegne piano in tre decimi di secondo", () => {
  const g = shotGate(film(6, 2, 4))!;
  // ultimo fotogramma del tiro a 3,9 s: a 4,0 mancano due terzi, a 4,1 un terzo, a 4,2 niente
  assert.ok(Math.abs(g[40] - 2 / 3) < 1e-9);
  assert.ok(Math.abs(g[41] - 1 / 3) < 1e-9);
  assert.equal(g[42], 0);
  assert.ok(Math.abs(g[19] - 2 / 3) < 1e-9);
  assert.equal(g[17], 0);
});

test("la mano che passa davanti al collo otto decimi dopo il rilascio non è un ancoraggio", () => {
  const g = shotGate(film(6, 2, 4))!;
  assert.equal(g[48], 0);
});
