import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionRecap, sessionShareText, RECAP_MIN_ARROWS } from "./session-recap.ts";

const now = { arrows: 30, volume: 30, avg: 8.4, points: 252, distanceM: 18, faceLabel: "40 cm", startedAt: "2026-12-07T17:00:00.000Z" };

test("confronta la media con l'ultima sessione uguale", () => {
  const r = sessionRecap(now, [{ startedAt: "2026-12-01T17:00:00.000Z", arrows: 30, avg: 8.1 }, { startedAt: "2026-11-20T17:00:00.000Z", arrows: 30, avg: 8.6 }]);
  assert.equal(r.record, false);
  assert.equal(r.delta?.toFixed(2), "0.30");
  assert.match(r.lines[0], /8,40 contro 8,10/);
  assert.match(r.lines[0], /1 dicembre/);
  assert.match(r.lines.join(" "), /migliore.*8,60/i);
});

test("segna il record quando supera tutte le sessioni uguali precedenti", () => {
  const r = sessionRecap(now, [{ startedAt: "2026-12-01T17:00:00.000Z", arrows: 30, avg: 8.1 }, { startedAt: "2026-11-20T17:00:00.000Z", arrows: 24, avg: 8.3 }]);
  assert.equal(r.record, true);
  assert.match(r.lines.join(" "), /record/i);
});

test("la prima sessione di quel tipo non è un record", () => {
  const r = sessionRecap(now, []);
  assert.equal(r.record, false);
  assert.equal(r.delta, null);
  assert.match(r.lines[0], /prima/i);
});

test("poche frecce segnate: nessun confronto e nessun record", () => {
  const r = sessionRecap({ ...now, arrows: RECAP_MIN_ARROWS - 1 }, [{ startedAt: "2026-12-01T17:00:00.000Z", arrows: 30, avg: 2 }]);
  assert.equal(r.record, false);
  assert.equal(r.lines.length, 0);
});

test("una media uguale al migliore non è un record", () => {
  const r = sessionRecap(now, [{ startedAt: "2026-12-01T17:00:00.000Z", arrows: 30, avg: 8.4 }]);
  assert.equal(r.record, false);
  assert.match(r.lines[0], /stessa media/i);
});

test("il messaggio per WhatsApp dice giorno, distanza, frecce e media", () => {
  const t = sessionShareText(now, { record: true }, "Mario");
  assert.match(t, /Mario/);
  assert.match(t, /18 m/);
  assert.match(t, /30 frecce/);
  assert.match(t, /8,40/);
  assert.match(t, /252 punti/);
  assert.match(t, /record personale/i);
  assert.match(t, /arcieri-amiconi\.vercel\.app/);
});

test("senza frecce segnate il messaggio dice solo il volume", () => {
  const t = sessionShareText({ ...now, arrows: 0, volume: 120, avg: 0, points: 0 }, { record: false }, "");
  assert.match(t, /120 frecce/);
  assert.doesNotMatch(t, /media/i);
  assert.doesNotMatch(t, /record/i);
});
