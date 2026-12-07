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

import { slowNote } from "./app-report.ts";
test("una richiesta veloce non si segnala", () => {
  assert.equal(slowNote("squad-board-0", 2500, 900), null);
});
test("una richiesta lenta dice quanto ha aspettato il telefono e quanto ha lavorato il server", () => {
  assert.equal(slowNote("squad-board-0", 9400, 1800, "4g", 150), "squad-board-0: telefono 9.4s, server 1.8s | rete 4g rtt 150");
});
test("senza il tempo del server lo dice", () => {
  assert.equal(slowNote("companies-0", 7000, null), "companies-0: telefono 7.0s, server ? | rete ? rtt ?");
});
