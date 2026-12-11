import { test } from "node:test";
import assert from "node:assert/strict";
import { nextPiazzolaHits } from "./fitast-next.ts";

const rows = [
  { place: 15, name: "LETIZIA MITI", team: "ARCIERI DI GROTTAZZOLINA" },
  { place: 15, name: "ALESSANDRO VERDOLINI - ISTRUTTORE - CAPOGRUPPO", team: "ARCIERI FABRIANO" },
  { place: 15, name: "VICTOR TORRESAN", team: "ARCIERI FABRIANO" },
  { place: 16, name: "VITTORIO ROSSI", team: "ARCARIUS HELVINIUM" },
  { place: null, name: "MARIO SENZA PIAZZOLA", team: "X" },
];

test("prossime gare: il nome si trova nelle piazzole, con i compagni della stessa piazzola", () => {
  const hits = nextPiazzolaHits(rows, "Victor");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].piazzola, 15);
  assert.deepEqual(hits[0].mates.map((m) => m.name), ["LETIZIA MITI", "ALESSANDRO VERDOLINI - ISTRUTTORE - CAPOGRUPPO"]);
});
test("nome e cognome in qualunque ordine, senza badare a maiuscole e accenti", () => {
  assert.equal(nextPiazzolaHits(rows, "torresan victor").length, 1);
  assert.equal(nextPiazzolaHits(rows, "  VERDOLINI ").length, 1);
  assert.equal(nextPiazzolaHits(rows, "Victor Rossi").length, 0, "tutte le parole devono stare nella stessa riga");
});
test("niente da cercare o nessuno con quel nome: nessuna riga; senza numero di piazzola nessun compagno", () => {
  assert.deepEqual(nextPiazzolaHits(rows, ""), []);
  assert.deepEqual(nextPiazzolaHits(rows, "Zorro"), []);
  assert.deepEqual(nextPiazzolaHits(rows, "senza piazzola")[0].mates, []);
});
