import assert from "node:assert/strict";
import test from "node:test";
import { challengeScores } from "./challenge.ts";

const base = { distanceM: 18, bowType: "olimpico", face: "wa10", discipline: "indoor" };
const shot = (score: number, arrow: number) => ({ score, isX: false, miss: false, block: 0, end: 0, arrow });
const from = "2026-11-01T00:00:00.000Z";
const to = "2026-11-30T00:00:00.000Z";

test("un allenamento con le sole frecce dichiarate conta come uscita", () => {
  const rule = { metric: "sessions" as const, arrows: null, ...base };
  const rows = challengeScores(rule, [
    { userId: "a", startedAt: "2026-11-03T10:00:00.000Z", ...base, shots: [], declared: 130 },
    { userId: "a", startedAt: "2026-11-04T10:00:00.000Z", ...base, shots: [shot(9, 0)] },
    { userId: "b", startedAt: "2026-11-04T10:00:00.000Z", ...base, shots: [] },
  ], from, to);
  assert.deepEqual(rows, [{ userId: "a", value: 2 }]);
});

test("le frecce dichiarate non entrano nei punti né nella media", () => {
  const rule = { metric: "avg" as const, arrows: null, ...base };
  const rows = challengeScores(rule, [
    { userId: "a", startedAt: "2026-11-03T10:00:00.000Z", ...base, shots: [], declared: 130 },
    { userId: "a", startedAt: "2026-11-04T10:00:00.000Z", ...base, shots: [shot(9, 0), shot(7, 1)] },
    { userId: "b", startedAt: "2026-11-04T10:00:00.000Z", ...base, shots: [], declared: 60 },
  ], from, to);
  assert.deepEqual(rows, [{ userId: "a", value: 8 }]);
});
