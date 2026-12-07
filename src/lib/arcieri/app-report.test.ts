import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanReport } from "./app-report.ts";

test("tiene tipo, pagina, attese ed errori, accorciati", () => {
  const r = cleanReport(JSON.stringify({ kind: "in-attesa", url: "/squadra?x=1#mercatino", ua: "Android", errs: ["a", "b"], extra: "squad-0:12.4s | rete 4g rtt 150 | sw si", me: true, tok: true }));
  assert.deepEqual(r, { kind: "in-attesa", url: "/squadra", extra: "squad-0:12.4s | rete 4g rtt 150 | sw si", errs: "a | b", ua: "Android" });
});
test("scarta quello che non è una segnalazione", () => {
  assert.equal(cleanReport("ciao"), null);
  assert.equal(cleanReport(JSON.stringify({ kind: "DROP TABLE" })), null);
  assert.equal(cleanReport(JSON.stringify([1])), null);
});
test("taglia i testi lunghi", () => {
  const r = cleanReport(JSON.stringify({ kind: "non-partita", url: "/", extra: "x".repeat(5000), errs: Array(20).fill("e".repeat(1000)) }));
  assert.equal(r?.extra.length, 400);
  assert.ok((r?.errs.length ?? 0) <= 1200);
});
