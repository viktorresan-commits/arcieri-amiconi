import { test } from "node:test";
import assert from "node:assert/strict";
import { definitive, readWhole, savedBefore } from "./fitast-whole.ts";

const combos = ["MESSERE · STORICO", "MESSERE · TRADIZIONALE", "MADONNE · STORICO", "MADONNE · TRADIZIONALE"];

test("tutte le categorie lette: il giro è intero, nell'ordine in cui sono state chieste", async () => {
  const r = await readWhole(combos, async (c) => `pagina ${c}`, () => false);
  assert.equal(r.whole, true);
  assert.deepEqual(r.pages.map((x) => x.combo), combos);
  assert.equal(r.pages[2].page, "pagina MADONNE · STORICO");
});

test("fermata a metà: il giro non è intero e non si leggono altre categorie", async () => {
  const asked: string[] = [];
  const r = await readWhole(
    combos,
    async (c) => {
      asked.push(c);
      return c;
    },
    () => asked.length >= 2,
  );
  assert.equal(r.whole, false);
  assert.deepEqual(asked, combos.slice(0, 2));
});

test("una risposta mancata si riprova una volta: se arriva, il giro resta intero", async () => {
  let failed = false;
  const asked: string[] = [];
  const r = await readWhole(
    combos,
    async (c) => {
      asked.push(c);
      if (c === combos[1] && !failed) {
        failed = true;
        return null;
      }
      return c;
    },
    () => false,
  );
  assert.equal(r.whole, true);
  assert.equal(r.pages.length, 4);
  assert.deepEqual(asked, [combos[0], combos[1], combos[1], combos[2], combos[3]]);
});

test("una categoria che non risponde nemmeno la seconda volta: giro non intero, ci si ferma lì", async () => {
  const asked: string[] = [];
  const r = await readWhole(
    combos,
    async (c) => {
      asked.push(c);
      return c === combos[2] ? null : c;
    },
    () => false,
  );
  assert.equal(r.whole, false);
  assert.deepEqual(asked, [combos[0], combos[1], combos[2], combos[2]]);
});

test("pagine finite proprio durante una lettura: non si riprova e il giro non è intero", async () => {
  let halted = false;
  const asked: string[] = [];
  const r = await readWhole(
    combos,
    async (c) => {
      asked.push(c);
      if (c === combos[1]) {
        halted = true;
        return null;
      }
      return c;
    },
    () => halted,
  );
  assert.equal(r.whole, false);
  assert.deepEqual(asked, [combos[0], combos[1]]);
});

test("nessuna categoria oltre a quella mostrata: il giro è intero", async () => {
  const r = await readWhole([], async () => "x", () => false);
  assert.deepEqual(r, { pages: [], whole: true });
});

const SINCE = "2026-12-15T19:00:00.000Z";
test("classifica letta più di due giorni dopo la gara e dopo la soglia: definitiva", () => {
  assert.equal(definitive("2026-12-16T09:00:00.000Z", "2026-12-13", SINCE), true);
});
test("letta entro due giorni dalla gara: i risultati possono ancora cambiare", () => {
  assert.equal(definitive("2026-12-15T20:00:00.000Z", "2026-12-14", SINCE), false);
});
test("letta prima della soglia (quando una lettura a metà si salvava come buona): si rilegge una volta", () => {
  assert.equal(definitive("2026-12-10T09:00:00.000Z", "2026-11-15", SINCE), false);
  assert.equal(definitive("2026-12-15T18:59:59.000Z", "2026-11-15", SINCE), false);
});
test("senza data di lettura o senza giorno della gara: non è definitiva", () => {
  assert.equal(definitive("", "2026-11-15", SINCE), false);
  assert.equal(definitive("2026-12-16T09:00:00.000Z", "", SINCE), false);
  assert.equal(definitive("boh", "2026-11-15", SINCE), false);
});

test("classifiche di gara salvate prima della soglia: vanno rilette una volta, per intero", () => {
  const items = [
    { kind: "gara-arcieri", updatedAt: "2026-12-10T09:00:00.000Z" },
    { kind: "gara-arcieri", updatedAt: "2026-12-16T09:00:00.000Z" },
  ];
  assert.equal(savedBefore(items, SINCE), true);
});
test("tutte le classifiche di gara salvate dopo la soglia: niente da rileggere", () => {
  assert.equal(savedBefore([{ kind: "gara-arcieri", updatedAt: "2026-12-16T09:00:00.000Z" }], SINCE), false);
  assert.equal(savedBefore([], SINCE), false);
});
test("piazzole, squadre e generali vecchie non contano: si salvano già una tabella alla volta", () => {
  const items = [
    { kind: "gara-piazzole", updatedAt: "2026-12-01T09:00:00.000Z" },
    { kind: "gara-squadre", updatedAt: "2026-12-01T09:00:00.000Z" },
    { kind: "generale-arcieri", updatedAt: "2026-12-01T09:00:00.000Z" },
  ];
  assert.equal(savedBefore(items, SINCE), false);
});
