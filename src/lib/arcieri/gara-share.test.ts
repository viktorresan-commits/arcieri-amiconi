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

test("gara fatta: la squadra, poi i nostri con posto, categoria e punti; niente «tra N giorni»", () => {
  const t = garaShareText(
    {
      ...base,
      company: "Arcieri Fabriano",
      team: { place: 2, score: 1840 },
      results: [
        { name: "Marco R.", score: 412, place: 1, category: "Messeri · Tradizionale" },
        { name: "Lucia B.", score: 388, place: 4, category: "Madonne · Storico" },
        { name: "Anna T.", score: 300 },
      ],
      lanes: [{ name: "Marco R.", piazzola: 4 }],
    },
    "2026-12-14",
  );
  assert.equal(
    t,
    [
      "*Gara invernale · Ripa Cerreto*",
      "Domenica 13 dicembre 2026",
      "Dove: Ripa Cerreto",
      "",
      "Arcieri Fabriano: 2° posto a squadre (1840 punti)",
      "",
      "I nostri risultati:",
      "• Marco R.: 1° Messeri · Tradizionale, 412 punti",
      "• Lucia B.: 4° Madonne · Storico, 388 punti",
      "• Anna T.: 300 punti",
      "",
      "Dall'app Arcieri Amiconi: https://arcieri-amiconi.vercel.app",
    ].join("\n"),
  );
});
