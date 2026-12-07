import assert from "node:assert/strict";
import { test } from "node:test";
import { combineWithHeat } from "./arrow-combine.ts";

const hit = (nx: number, ny: number) => ({ nx, ny, kind: "asta" as const });

test("un'asta letta resta solo se il riconoscitore la conferma", () => {
  const heat = (nx: number) => (nx < 0 ? 0.6 : 0.05);
  const out = combineWithHeat([hit(-0.3, 0), hit(0.4, 0.1)], heat, [], { keep: 0.2, add: 0.5 });
  assert.deepEqual(out.map((h) => h.nx), [-0.3]);
});

test("un punto sicuro del riconoscitore lontano dalle aste lette si aggiunge", () => {
  const out = combineWithHeat([hit(-0.3, 0)], () => 0.6, [{ nx: 0.2, ny: 0.2, conf: 0.7 }, { nx: 0.5, ny: -0.5, conf: 0.3 }], { keep: 0.2, add: 0.5 });
  assert.deepEqual(out.map((h) => [h.nx, h.ny]), [[-0.3, 0], [0.2, 0.2]]);
  assert.equal(out[1].kind, "modello");
});

test("un punto del riconoscitore sopra un'asta già letta non la raddoppia", () => {
  const out = combineWithHeat([hit(-0.3, 0)], () => 0.6, [{ nx: -0.27, ny: 0.03, conf: 0.9 }], { keep: 0.2, add: 0.5 });
  assert.equal(out.length, 1);
});

test("i punti messi a mano o i fori restano anche senza conferma", () => {
  const out = combineWithHeat([{ nx: 0.1, ny: 0.1, kind: "foro" as const }], () => 0, [], { keep: 0.2, add: 0.5 });
  assert.equal(out.length, 1);
});

test("al massimo 12 frecce", () => {
  const peaks = Array.from({ length: 20 }, (_, i) => ({ nx: -0.95 + i * 0.1, ny: 0, conf: 0.9 }));
  assert.equal(combineWithHeat([], () => 0, peaks, { keep: 0.2, add: 0.5 }).length, 12);
});
