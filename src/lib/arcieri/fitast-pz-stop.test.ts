import { test } from "node:test";
import assert from "node:assert/strict";
import { pzStop } from "./fitast-pz-stop.ts";

const base = { future: false, found: 0, empty: 0, turn: 0, manual: false, got: 0 };

test("gara da fare con le prime piazzole vuote: l'elenco non è ancora uscito, ci si ferma alla quarta", () => {
  assert.equal(pzStop({ ...base, future: true, empty: 3 }), false);
  assert.equal(pzStop({ ...base, future: true, empty: 4 }), true);
});
test("gara già fatta: le piazzole vuote all'inizio non fermano (l'elenco c'è, magari parte più avanti)", () => {
  assert.equal(pzStop({ ...base, empty: 12 }), false);
});
test("gara da fare con dei nomi già letti nella prima pagina: le vuote all'inizio del giro non bastano", () => {
  assert.equal(pzStop({ ...base, future: true, got: 5, empty: 4 }), false);
});
test("trovati dei nomi nel giro: quattro piazzole vuote di fila lo chiudono (le tendine arrivano oltre le piazzole usate)", () => {
  assert.equal(pzStop({ ...base, found: 8, got: 8, empty: 3 }), false);
  assert.equal(pzStop({ ...base, found: 8, got: 8, empty: 4 }), true);
  assert.equal(pzStop({ ...base, future: true, found: 8, got: 8, empty: 4 }), true);
});
test("secondo turno senza nessuno: tre vuote bastano, il primo si gira tutto", () => {
  assert.equal(pzStop({ ...base, turn: 1, got: 40, empty: 3 }), true);
  assert.equal(pzStop({ ...base, turn: 0, got: 40, empty: 3 }), false);
});
test("numero scritto a mano: tre vuote di fila dopo i primi nomi", () => {
  assert.equal(pzStop({ ...base, manual: true, got: 6, found: 6, empty: 3 }), true);
  assert.equal(pzStop({ ...base, manual: true, got: 0, empty: 3 }), false);
});
