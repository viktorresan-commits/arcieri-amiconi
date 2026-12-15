import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionTime } from "./session-time.ts";

test("col cronometro usato, il tempo è quello del cronometro", () => {
  assert.equal(sessionTime({ durationMs: 25 * 60_000, startedAt: "2026-12-12T17:00:00Z", endedAt: "2026-12-12T18:10:00Z" }), 25 * 60_000);
});
test("senza cronometro (restava 00:00) il tempo è dall'inizio alla fine dell'allenamento", () => {
  assert.equal(sessionTime({ durationMs: 0, startedAt: "2026-12-12T17:00:00Z", endedAt: "2026-12-12T18:10:00Z" }), 70 * 60_000);
});
test("un allenamento lasciato aperto e chiuso giorni dopo, o senza fine, non inventa un tempo", () => {
  assert.equal(sessionTime({ durationMs: 0, startedAt: "2026-12-10T17:00:00Z", endedAt: "2026-12-12T18:10:00Z" }), 0);
  assert.equal(sessionTime({ durationMs: 0, startedAt: "2026-12-12T17:00:00Z", endedAt: null }), 0);
  assert.equal(sessionTime({ durationMs: 0, startedAt: "2026-12-12T18:00:00Z", endedAt: "2026-12-12T17:00:00Z" }), 0);
});
