import { test } from "node:test";
import assert from "node:assert/strict";
import { causale, cleanIban, epcPayload, euro, ibanOk, ibanPretty, parseEuro } from "./bonifico.ts";

test("IBAN: spazi e minuscole tolti, cifre di controllo verificate", () => {
  assert.equal(cleanIban(" it60 x054 2811 1010 0000 0123 456 "), "IT60X0542811101000000123456");
  assert.equal(ibanOk("IT60X0542811101000000123456"), true);
  assert.equal(ibanOk("IT60X0542811101000000123457"), false, "una cifra sbagliata");
  assert.equal(ibanOk("IT60X05428111010000001234"), false, "troppo corto per l'Italia");
  assert.equal(ibanOk("DE89370400440532013000"), true);
  assert.equal(ibanOk(""), false);
  assert.equal(ibanOk("IT60X05428111010000001234!6"), false);
});
test("IBAN a gruppi di quattro per leggerlo", () => {
  assert.equal(ibanPretty("IT60X0542811101000000123456"), "IT60 X054 2811 1010 0000 0123 456");
});
test("causale: titolo e nome, senza caratteri che le banche rifiutano, al più 140", () => {
  assert.equal(causale("Iscrizione Torneo di primavera 15/03", "Mario Rossi"), "Iscrizione Torneo di primavera 15/03 - Mario Rossi");
  assert.equal(causale("Cena «sociale» è qui!\n", "Nicolò D'Amico"), "Cena sociale e qui - Nicolo D'Amico");
  const long = causale("x".repeat(200), "Mario Rossi");
  assert.ok(long.length <= 140 && long.endsWith(" - Mario Rossi"), long);
});
test("euro: centesimi in cifre italiane e ritorno", () => {
  assert.equal(euro(1500), "15,00");
  assert.equal(euro(2550), "25,50");
  assert.equal(parseEuro("15"), 1500);
  assert.equal(parseEuro("€ 25,50"), 2550);
  assert.equal(parseEuro("12.5"), 1250);
  assert.equal(parseEuro("abc"), null);
  assert.equal(parseEuro("0"), null);
  assert.equal(parseEuro("100000"), null, "oltre il tetto");
});
test("codice QR dei bonifici (EPC): le righe dello standard", () => {
  const p = epcPayload({ holder: "A.S.D. COMPAGNIA DI PROVA", iban: "IT60X0542811101000000123456", cents: 1500, text: "Iscrizione - Mario Rossi" });
  assert.deepEqual(p.split("\n"), ["BCD", "002", "1", "SCT", "", "A.S.D. COMPAGNIA DI PROVA", "IT60X0542811101000000123456", "EUR15.00", "", "", "Iscrizione - Mario Rossi"]);
});

import { feeState } from "./bonifico.ts";
test("stato di un importo: pagata solo se confermata, in attesa se l'arciere dice di aver pagato", () => {
  assert.equal(feeState(null), "da-pagare");
  assert.equal(feeState({ declaredAt: null, confirmedAt: null }), "da-pagare");
  assert.equal(feeState({ declaredAt: "2027-03-02T10:00:00Z", confirmedAt: null }), "in-attesa");
  assert.equal(feeState({ declaredAt: null, confirmedAt: "2027-03-03T10:00:00Z" }), "pagata");
  assert.equal(feeState({ declaredAt: "2027-03-02T10:00:00Z", confirmedAt: "2027-03-03T10:00:00Z" }), "pagata");
});

import { feeOfGara, garaFeeTitle } from "./bonifico.ts";
test("iscrizione a una gara: il titolo porta nome e giorno, e sta negli 80 caratteri", () => {
  assert.equal(garaFeeTitle("A.s.d. Arcus Tuder", "2026-12-27"), "Iscrizione A.s.d. Arcus Tuder 27/12");
  const long = garaFeeTitle("x".repeat(120), "2026-03-15");
  assert.ok(long.length <= 80 && long.endsWith(" 15/03") && long.startsWith("Iscrizione "), long);
});
test("l'importo di una gara: quello collegato a quella gara, non gli altri", () => {
  const fees = [{ id: 1, competitionId: null }, { id: 2, competitionId: 44 }, { id: 3, competitionId: 45 }];
  assert.equal(feeOfGara(fees, 44)?.id, 2);
  assert.equal(feeOfGara(fees, 99), null);
  assert.equal(feeOfGara(fees, 0), null, "le gare senza numero non hanno importi");
});

import { GARA_BASE_CENTS, garaSpend } from "./bonifico.ts";
test("spese delle gare: quelle pagate col loro importo, quelle fatte senza segno alla quota base, le altre no", () => {
  const comps = [
    { id: 1, name: "Fatta e pagata", startsOn: "2026-11-01", took: true },
    { id: 2, name: "Fatta, mai segnata", startsOn: "2026-11-15", took: true },
    { id: 3, name: "In arrivo, non pagata", startsOn: "2026-12-27", took: true },
    { id: 4, name: "Passata, non ci sono andato", startsOn: "2026-10-01", took: false },
    { id: -7, name: "Dal portale, in arrivo e pagata", startsOn: "2026-12-13", took: false },
  ];
  const pays = [
    { competitionId: 1, cents: 1500, title: "Fatta e pagata", day: "2026-11-01" },
    { competitionId: -7, cents: 1000, title: "Dal portale, in arrivo e pagata", day: "2026-12-13" },
    { competitionId: 99, cents: 1200, title: "Gara poi tolta dal calendario", day: "2026-09-01" },
  ];
  const rows = garaSpend(comps, pays, "2026-12-10");
  assert.deepEqual(rows.map((r) => [r.competitionId, r.cents, r.marked]), [[-7, 1000, true], [2, GARA_BASE_CENTS, false], [1, 1500, true], [99, 1200, true]]);
  assert.equal(rows.find((r) => r.competitionId === 99)?.name, "Gara poi tolta dal calendario");
  assert.equal(GARA_BASE_CENTS, 1000);
});

import { payPalLink, payPalUser, revolutLink, revolutUser } from "./bonifico.ts";
test("PayPal.Me: dal link o dal nome si tiene solo il nome, e il link porta la cifra", () => {
  assert.equal(payPalUser("https://www.paypal.me/ArcieriFabriano"), "ArcieriFabriano");
  assert.equal(payPalUser("paypal.me/ArcieriFabriano/10EUR"), "ArcieriFabriano");
  assert.equal(payPalUser(" @ArcieriFabriano "), "ArcieriFabriano");
  assert.equal(payPalUser("https://paypal.com/paypalme/ArcieriFabriano"), "ArcieriFabriano");
  assert.equal(payPalUser("https://sito-finto.it/ArcieriFabriano"), "", "solo indirizzi di PayPal");
  assert.equal(payPalUser("nome con spazi"), "");
  assert.equal(payPalUser(""), "");
  assert.equal(payPalLink("ArcieriFabriano", 1000), "https://paypal.me/ArcieriFabriano/10EUR");
  assert.equal(payPalLink("ArcieriFabriano", 1250), "https://paypal.me/ArcieriFabriano/12.50EUR");
});
test("Revolut.me: dal link o dal nome si tiene solo il nome", () => {
  assert.equal(revolutUser("https://revolut.me/arcierifab"), "arcierifab");
  assert.equal(revolutUser("revolut.me/arcierifab?x=1"), "arcierifab");
  assert.equal(revolutUser("@arcierifab"), "arcierifab");
  assert.equal(revolutUser("https://altro.me/arcierifab"), "");
  assert.equal(revolutUser("a b"), "");
  assert.equal(revolutLink("arcierifab"), "https://revolut.me/arcierifab");
});
