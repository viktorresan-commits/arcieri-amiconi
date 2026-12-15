import { test } from "node:test";
import assert from "node:assert/strict";
import { MEDALS, goldArrow, keyGoal, keyStation, medalOf, milestoneLabel, nextMedal, paceVs, projected, streakAfter } from "./game-round.ts";

test("medaglie: bronzo, argento, oro e platino a quote crescenti del massimo; sotto il bronzo niente", () => {
  assert.equal(medalOf(0, 600), null);
  assert.equal(medalOf(329, 600), null);
  assert.equal(medalOf(330, 600), "bronzo");
  assert.equal(medalOf(420, 600), "argento");
  assert.equal(medalOf(512, 600), "oro");
  assert.equal(medalOf(552, 600), "platino");
  assert.equal(medalOf(600, 600), "platino");
  // valgono in proporzione anche per Field (360) e Sagome (480)
  assert.equal(medalOf(198, 360), "bronzo");
  assert.equal(medalOf(442, 480), "platino");
  assert.deepEqual(MEDALS.map((m) => m.id), ["bronzo", "argento", "oro", "platino"]);
});

test("medaglia successiva: dice quale e quanti punti mancano; dopo il platino non c'è altro", () => {
  assert.deepEqual(nextMedal(300, 600), { medal: "bronzo", missing: 30 });
  assert.deepEqual(nextMedal(512, 600), { medal: "platino", missing: 40 });
  assert.equal(nextMedal(560, 600), null);
});

test("passo sul record: confronto alla stessa piazzola con il giro migliore", () => {
  const record = [25, 24, 26, 27, 20];
  assert.equal(paceVs([], record), null);
  assert.equal(paceVs([27], record), 2);
  assert.equal(paceVs([27, 20], record), -2);
  assert.equal(paceVs([25, 24, 26, 27, 20], record), 0);
  // senza un giro migliore con cui confrontare non c'è passo
  assert.equal(paceVs([27], null), null);
  assert.equal(paceVs([27], []), null);
  // più piazzole del record salvato (dati vecchi o rovinati): niente confronto, non un numero sbagliato
  assert.equal(paceVs([1, 2, 3, 4, 5, 6], record), null);
  assert.equal(paceVs([27], [Number.NaN, 3]), null);
});

test("proiezione: il totale a fine giro alla media tenuta finora", () => {
  assert.equal(projected([], 20), null);
  assert.equal(projected([25], 20), 500);
  assert.equal(projected([25, 27, 23, 26, 24], 20), 500);
  assert.equal(projected(Array(20).fill(26), 20), 520);
});

test("freccia d'oro: nel giallo del bersaglio, 6 o 5 nel Field, vitale nelle sagome", () => {
  assert.ok(goldArrow(10, "fita") && goldArrow(9, "fita") && !goldArrow(8, "fita"));
  assert.ok(goldArrow(6, "field") && goldArrow(5, "field") && !goldArrow(4, "field"));
  assert.ok(goldArrow(8, "sagome") && !goldArrow(5, "sagome"));
});

test("serie d'oro: cresce di una a ogni freccia nel giallo e riparte da zero alla prima fuori", () => {
  let s = 0;
  for (const score of [9, 10, 9]) s = streakAfter(s, score, "fita");
  assert.equal(s, 3);
  assert.equal(streakAfter(s, 8, "fita"), 0);
  assert.equal(streakAfter(0, 0, "sagome"), 0);
});

test("piazzole chiave: 5, 10, 15 e 20, ognuna con la sua prova; le altre no", () => {
  const moving = { motion: 1 };
  assert.equal(keyStation(1, moving), null);
  assert.equal(keyStation(7, moving), null);
  assert.equal(keyStation(21, moving), null);
  const k5 = keyStation(5, moving);
  assert.ok(k5 && k5.wind && !k5.far && !k5.fast);
  const k10 = keyStation(10, moving);
  assert.ok(k10 && k10.far && !k10.wind && !k10.fast);
  const k15 = keyStation(15, moving);
  assert.ok(k15 && k15.fast && !k15.wind);
  const k20 = keyStation(20, moving);
  assert.ok(k20 && k20.wind && k20.far && k20.fast);
  for (const k of [k5, k10, k15, k20]) assert.ok(k && k.title.length > 3 && k.hint.length > 3);
});

test("piazzole chiave nel livello con il bersaglio fermo: nessuna chiede un bersaglio che corre", () => {
  const still = { motion: 0 };
  for (const n of [5, 10, 15, 20]) {
    const k = keyStation(n, still);
    assert.ok(k && !k.fast, `piazzola ${n}`);
    assert.ok(k.wind || k.far);
  }
  // ognuna ha un nome diverso
  assert.equal(new Set([5, 10, 15, 20].map((n) => keyStation(n, still)?.title)).size, 4);
});

test("premio della piazzola chiave: sette decimi dei punti della piazzola, arrotondati in su", () => {
  assert.equal(keyGoal(30), 21);
  assert.equal(keyGoal(18), 13);
  assert.equal(keyGoal(24), 17);
});

test("traguardi del giro: un quarto, metà, tre quarti", () => {
  assert.equal(milestoneLabel(5), "Un quarto di giro");
  assert.equal(milestoneLabel(10), "Metà giro");
  assert.equal(milestoneLabel(15), "Tre quarti di giro");
  assert.equal(milestoneLabel(4), null);
  assert.equal(milestoneLabel(20), null);
});
