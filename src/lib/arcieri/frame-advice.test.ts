import { test } from "node:test";
import assert from "node:assert/strict";
import { frameAdvice } from "./frame-advice.ts";

/** 33 punti: testa a yTop, caviglie a yBot, corpo largo `w` attorno a cx */
const body = (yTop: number, yBot: number, cx = 0.5, w = 0.2, vis = 0.9) =>
  Array.from({ length: 33 }, (_, i) => {
    const y = i <= 10 ? yTop : i >= 27 ? yBot : yTop + (yBot - yTop) * 0.5;
    const x = cx + (i % 2 ? w / 2 : -w / 2);
    return { x, y, visibility: vis };
  });

test("senza persona chiede di inquadrare l'arciere", () => {
  const a = frameAdvice(null);
  assert.equal(a.ok, false);
  assert.match(a.text, /Non vedo/);
});
test("corpo intero e centrato: va bene", () => {
  const a = frameAdvice(body(0.15, 0.88));
  assert.equal(a.ok, true);
});
test("troppo vicino: testa o piedi tagliati", () => {
  assert.match(frameAdvice(body(0.01, 0.9)).text, /indietro|Allontana/i);
  assert.match(frameAdvice(body(0.2, 0.995)).text, /indietro|Allontana/i);
});
test("troppo lontano: corpo piccolo", () => {
  const a = frameAdvice(body(0.4, 0.62));
  assert.equal(a.ok, false);
  assert.match(a.text, /avvicina/i);
});
test("spostato su un lato: chiede di centrare", () => {
  assert.match(frameAdvice(body(0.15, 0.88, 0.12)).text, /centro/);
  assert.match(frameAdvice(body(0.15, 0.88, 0.88)).text, /centro/);
});
test("piedi non visibili ma busto buono: si può registrare lo stesso, con l'avviso", () => {
  const lm = body(0.15, 0.88).map((p, i) => (i >= 25 ? { ...p, visibility: 0.1 } : p));
  const a = frameAdvice(lm);
  assert.equal(a.ok, true);
  assert.match(a.text, /piedi/);
});
