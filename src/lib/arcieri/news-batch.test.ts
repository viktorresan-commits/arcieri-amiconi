// Le notizie di una persona si scrivono tutte insieme, non una richiesta al database per ognuna.
import assert from "node:assert/strict";
import { test } from "node:test";
import { noteColumns, type NewsNote } from "./news-batch.ts";

const note = (userId: string, n: number, dedupe = `news-${n}-${userId}`): NewsNote => ({ userId, title: `titolo ${n}`, body: n % 2 ? "" : `testo ${n}`, href: `/pagina-${n}`, dedupe });

test("solo le notizie della persona, nell'ordine in cui sono nate, una colonna per campo", () => {
  const cols = noteColumns([note("a", 1), note("b", 2), note("a", 3), note("a", 4)], "a");
  assert.deepEqual(cols, {
    titles: ["titolo 1", "titolo 3", "titolo 4"],
    bodies: ["", "", "testo 4"],
    hrefs: ["/pagina-1", "/pagina-3", "/pagina-4"],
    dedupes: ["news-1-a", "news-3-a", "news-4-a"],
  });
});

test("nessuna notizia per la persona: niente da scrivere", () => {
  assert.equal(noteColumns([note("b", 1)], "a"), null);
  assert.equal(noteColumns([], "a"), null);
});

test("la stessa notizia due volte: resta la prima, come quando si scrivevano una alla volta", () => {
  const cols = noteColumns([note("a", 1, "uguale"), note("a", 2, "uguale"), note("a", 3)], "a");
  assert.deepEqual(cols?.titles, ["titolo 1", "titolo 3"]);
  assert.deepEqual(cols?.dedupes, ["uguale", "news-3-a"]);
});
