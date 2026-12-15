import { test } from "node:test";
import assert from "node:assert/strict";
import { askAgain, leagueStale, nextEveryMs, resultsAt } from "./fitast-fresh.ts";

const H = 3_600_000;
const now = Date.parse("2026-12-15T18:00:00.000Z");

test("le piazzole rilette non fanno sembrare fresche le classifiche", () => {
  const items = [
    { kind: "gara-arcieri", updatedAt: "2026-12-11T09:00:00.000Z" },
    { kind: "generale-squadre", updatedAt: "2026-12-10T09:00:00.000Z" },
    { kind: "gara-piazzole", updatedAt: "2026-12-15T17:00:00.000Z" },
  ];
  assert.equal(resultsAt(items), "2026-12-11T09:00:00.000Z");
  assert.equal(leagueStale(items, now, 12 * H), true);
});
test("classifiche lette da poco: non si rileggono", () => {
  assert.equal(leagueStale([{ kind: "gara-arcieri", updatedAt: "2026-12-15T10:00:00.000Z" }], now, 12 * H), false);
});
test("nessuna classifica salvata (niente, o solo piazzole): da leggere", () => {
  assert.equal(resultsAt([]), "");
  assert.equal(leagueStale([], now, 12 * H), true);
  assert.equal(leagueStale([{ kind: "gara-piazzole", updatedAt: "2026-12-15T17:59:00.000Z" }], now, 12 * H), true);
});
test("si riprova: mai provato, provato da tanto, valore rovinato o orologio tornato indietro", () => {
  assert.equal(askAgain(null, now, 3 * H), true);
  assert.equal(askAgain("", now, 3 * H), true);
  assert.equal(askAgain(String(now - 4 * H), now, 3 * H), true);
  assert.equal(askAgain("boh", now, 3 * H), true);
  assert.equal(askAgain(now + 5 * H, now, 3 * H), true);
  // il vecchio segno «1» (una volta per apertura dell'app) non blocca più
  assert.equal(askAgain("1", now, 3 * H), true);
});
test("provato da poco: non si riprova", () => {
  assert.equal(askAgain(String(now - 1 * H), now, 3 * H), false);
  assert.equal(askAgain(now - 60_000, now, 10 * 60_000), false);
});

const MIN = 60_000;
test("piazzole delle prossime gare: se di una gara l'elenco non è ancora salvato si rilegge spesso (sta per uscire)", () => {
  assert.equal(nextEveryMs(["2510", "2511"], ["2510"]), 2 * MIN);
  assert.equal(nextEveryMs(["2510"], []), 2 * MIN);
});
test("piazzole delle prossime gare: se gli elenchi ci sono già tutti si rilegge di rado", () => {
  assert.equal(nextEveryMs(["2510", "2511"], ["2511", "2510"]), 10 * MIN);
  // nessuna prossima gara con il numero nel calendario: non c'è un elenco che si sta aspettando
  assert.equal(nextEveryMs([], []), 10 * MIN);
});
