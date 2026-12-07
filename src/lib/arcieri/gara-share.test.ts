import assert from "node:assert/strict";
import test from "node:test";
import { garaShareText } from "./gara-share.ts";

const base = { name: "Gara invernale · Ripa Cerreto", startsOn: "2026-12-13", place: "Ripa Cerreto" };

test("giorno per esteso, quanto manca, luogo e link dell'app", () => {
  const t = garaShareText({ ...base }, "2026-12-07");
  assert.equal(
    t,
    ["*Gara invernale · Ripa Cerreto*", "Domenica 13 dicembre 2026 (tra 6 giorni)", "Dove: Ripa Cerreto", "", "Dall'app Arcieri Amiconi: https://arcieri-amiconi.vercel.app"].join("\n"),
  );
});

test("con tappa e campionato, e chi ci va quando le piazzole non sono uscite", () => {
  const t = garaShareText({ ...base, step: 3, champ: "Campionato Italiano", going: ["Marco", "Lucia"] }, "2026-12-12");
  assert.ok(t.includes("Domenica 13 dicembre 2026 (domani)"));
  assert.ok(t.includes("3ª tappa · Campionato Italiano"));
  assert.ok(t.includes("Ci vanno: Marco, Lucia"));
});

test("con le piazzole uscite: una riga per piazzola, in ordine", () => {
  const t = garaShareText({ ...base, company: "Arcieri Fabriano", lanes: [{ name: "Lucia B.", piazzola: 12 }, { name: "Marco R.", piazzola: 4 }, { name: "Anna T.", piazzola: 12 }], going: ["Marco"] }, "2026-12-13");
  assert.ok(t.includes("(oggi)"));
  assert.ok(t.includes("Piazzole Arcieri Fabriano:\n• Piazzola 4: Marco R.\n• Piazzola 12: Lucia B., Anna T."));
  assert.ok(!t.includes("Ci vanno"));
});

test("senza luogo, o con il luogo già nel nome ripetuto uguale, niente riga vuota", () => {
  assert.ok(!garaShareText({ ...base, place: "" }, "2026-12-07").includes("Dove:"));
  assert.ok(garaShareText({ ...base, going: ["Marco"] }, "2026-12-07").includes("Ci va: Marco"));
});
