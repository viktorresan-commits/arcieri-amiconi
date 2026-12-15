import { test } from "node:test";
import assert from "node:assert/strict";
import { indexWords, pastHits } from "./fitast-name-hits.ts";

const row = (place: number, name: string, team = "ARCIERI FABRIANO", score = 300 - place, camp = 100 - place) => ({ place, name, team, score, camp });
const tables = [
  { gara_id: "2472", gara_title: "GARA DI CAMPIONATO INVERNALE 3D", held_on: "2026-11-15", category: "MESSERE · TRADIZIONALE", rows: [row(1, "MARIO ROSSI", "ARCIERI DI GROTTAZZOLINA"), row(9, "VICTOR TORRESAN"), row(33, "SIMONE SALIMBENI")] },
  { gara_id: "2472", gara_title: "GARA DI CAMPIONATO INVERNALE 3D", held_on: "2026-11-15", category: "MESSERE", rows: [row(20, "VICTOR TORRESAN"), row(61, "SIMONE SALIMBENI")] },
  { gara_id: "2475", gara_title: "GARA DI CAMPIONATO INVERNALE 3D", held_on: "2026-12-13", category: "MESSERE · TRADIZIONALE", rows: [row(12, "VICTOR TORRESAN"), row(40, "VITTORIO TORRE", "ARCARIUS HELVINIUM")] },
  { gara_id: "2473", gara_title: "GARA INVERNALE LA FENICE", held_on: "2026-11-22", category: "MADONNE · STORICO", rows: [row(2, "VICTORIA BIANCHI", "CASTRUM FOSSATI")] },
];

test("gare fatte: il nome si trova nelle classifiche salvate, dalla gara più recente", () => {
  const { hits } = pastHits(tables, "Victor Torresan");
  assert.deepEqual(hits.map((h) => [h.garaId, h.day, h.place]), [["2475", "2026-12-13", 12], ["2472", "2026-11-15", 9]]);
  assert.equal(hits[0].name, "VICTOR TORRESAN");
  assert.equal(hits[0].team, "ARCIERI FABRIANO");
  assert.equal(hits[0].score, 288);
  assert.equal(hits[0].camp, 88);
  assert.equal(hits[0].total, 2, "quanti arcieri ha quella classifica");
});

test("lo stesso arciere in due tabelle della stessa gara conta una volta, nella categoria più precisa", () => {
  const { hits } = pastHits(tables, "torresan");
  const g = hits.filter((h) => h.garaId === "2472");
  assert.equal(g.length, 1);
  assert.equal(g[0].category, "MESSERE · TRADIZIONALE");
  assert.equal(g[0].place, 9);
});

test("solo il nome: tornano tutti quelli che lo contengono, in ogni gara", () => {
  const { hits } = pastHits(tables, "Victor");
  assert.deepEqual(hits.map((h) => `${h.garaId} ${h.name}`), ["2475 VICTOR TORRESAN", "2473 VICTORIA BIANCHI", "2472 VICTOR TORRESAN"]);
});

test("tutte le parole devono stare nello stesso nome, in qualunque ordine e senza badare ad accenti e maiuscole", () => {
  assert.equal(pastHits(tables, "TORRESAN victor").hits.length, 2);
  assert.equal(pastHits(tables, "Victor Rossi").hits.length, 0);
  assert.equal(pastHits([{ ...tables[0], rows: [row(3, "NICOLÒ D'ANGELO")] }], "nicolo dangelo").hits.length, 1);
});

test("niente da cercare, nessuno con quel nome o righe rovinate: nessun risultato", () => {
  assert.deepEqual(pastHits(tables, " ").hits, []);
  assert.deepEqual(pastHits(tables, "Zorro").hits, []);
  assert.deepEqual(pastHits([{ ...tables[0], rows: null as unknown as [] }], "victor").hits, []);
});

test("le categorie dove il nome compare: prima quella vista più volte (servono a cercarlo sul portale)", () => {
  const { combos } = pastHits(tables, "Victor Torresan");
  assert.deepEqual(combos, ["MESSERE · TRADIZIONALE", "MESSERE"]);
});

test("al massimo le righe chieste, le più recenti", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ gara_id: String(2400 + i), gara_title: `GARA ${i}`, held_on: `2026-${String(1 + (i % 9)).padStart(2, "0")}-10`, category: "MESSERE", rows: [row(5, "VICTOR TORRESAN")] }));
  const { hits } = pastHits(many, "victor", 10);
  assert.equal(hits.length, 10);
  assert.ok(hits.every((h, i) => i === 0 || hits[i - 1].day >= h.day));
});

test("parole per l'indice dell'archivio: maiuscole, senza accenti, solo lettere, almeno due", () => {
  assert.deepEqual(indexWords("  Nicolò d'Angelo-Rossi 2 "), ["NICOLO", "ANGELO", "ROSSI"]);
  assert.deepEqual(indexWords("V."), []);
});
