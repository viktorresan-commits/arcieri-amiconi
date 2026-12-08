import { test } from "node:test";
import assert from "node:assert/strict";
import { qrMatrix } from "./qr.ts";

const finder = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
const cut = (m: boolean[][], x0: number, y0: number) => Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (m[y0 + y][x0 + x] ? "1" : "0")).join(""));

test("codice QR: quadrato della misura giusta, con i tre occhi agli angoli", () => {
  const m = qrMatrix("CIAO")!;
  assert.equal(m.length, 21);
  assert.ok(m.every((row) => row.length === 21));
  assert.deepEqual(cut(m, 0, 0), finder);
  assert.deepEqual(cut(m, 14, 0), finder);
  assert.deepEqual(cut(m, 0, 14), finder);
  assert.equal(m[13][8], true, "il modulo sempre nero");
});
test("un testo lungo come un bonifico sta in un codice più grande; lo stesso testo dà lo stesso codice", () => {
  const text = "BCD\n002\n1\nSCT\n\nA.S.D. COMPAGNIA DI PROVA\nIT60X0542811101000000123456\nEUR15.00\n\n\nIscrizione Torneo di primavera 15/03 - Mario Rossi";
  const a = qrMatrix(text)!;
  assert.ok(a.length >= 37 && a.length <= 57, String(a.length));
  assert.deepEqual(a, qrMatrix(text));
});
test("troppo lungo: nessun codice", () => {
  assert.equal(qrMatrix("x".repeat(2000)), null);
});
