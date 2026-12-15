import { test } from "node:test";
import assert from "node:assert/strict";
import { absenceSure, comboKey, comboPlan, idsByDay, knownDay, listStuck, newestFirst, nearestId, sameDayIds, sameGara } from "./fitast-scan-plan.ts";

test("le gare del calendario dell'app danno il numero FITAST di ogni giorno", () => {
  const m = idsByDay([
    { startsOn: "2026-12-13", fitast: { garaId: "2475" } },
    { startsOn: "2026-12-13T00:00:00.000Z", fitast: { garaId: "2476" } },
    { startsOn: "2026-12-13", fitast: { garaId: "2475" } },
    { startsOn: "2026-12-20", fitast: null },
    { startsOn: "2026-11-22", fitast: { garaId: "abc" } },
    { startsOn: "", fitast: { garaId: "2480" } },
  ]);
  assert.deepEqual(m.get("2026-12-13"), ["2475", "2476"]);
  assert.equal(m.has("2026-12-20"), false);
  assert.equal(m.has("2026-11-22"), false);
  assert.equal(m.size, 1);
});

test("data già nota di una gara: quella vista sul portale; dal calendario solo se la gara è ancora da fare", () => {
  const cal = new Map([["2480", "2027-01-10"], ["2475", "2026-12-13"]]);
  assert.equal(knownDay("2472", { "2472": "2026-11-15" }, cal, "2026-12-15"), "2026-11-15");
  assert.equal(knownDay("2480", {}, cal, "2026-12-15"), "2027-01-10", "gara futura del calendario: non serve aprirla");
  assert.equal(knownDay("2475", {}, cal, "2026-12-15"), "", "gara fatta: va letta dal portale");
  assert.equal(knownDay("2999", {}, cal, "2026-12-15"), "");
});

test("le gare nuove si leggono dalla più recente, a pari data dal numero più alto, senza data per ultime", () => {
  const list = [{ id: "2473", date: "2026-11-22" }, { id: "2490", date: null }, { id: "2475", date: "2026-12-13" }, { id: "2476", date: "2026-12-13" }];
  assert.deepEqual(newestFirst(list).map((x) => x.id), ["2476", "2475", "2473", "2490"]);
  assert.equal(list[0].id, "2473", "la lista di partenza non cambia");
});

test("elenco delle gare che non apre le classifiche: dopo due gare a vuoto si passa ai numeri", () => {
  assert.equal(listStuck(1, 0, false), false);
  assert.equal(listStuck(2, 0, false), true);
  assert.equal(listStuck(5, 1, false), false, "se una classifica si è aperta l'elenco funziona");
  assert.equal(listStuck(9, 0, true), false, "campionato scelto: si cerca il numero di ogni gara");
});

const C = (...texts: string[]) => ({ texts });
const all = [C("ARCIERI GIOVANI", "STORICO"), C("ARCIERI GIOVANI", "TRADIZIONALE"), C("MESSERE", "STORICO"), C("MADONNE", "STORICO"), C("MADONNE", "TRADIZIONALE"), C("SCUDIERI", "STORICO"), C("SCUDIERI", "TRADIZIONALE")];
const key = comboKey;

test("gara scelta o campionato scelto: tutte le categorie", () => {
  assert.equal(comboPlan(all, { scanning: false, known: [], shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }).length, 7);
});
test("scansione per numero, categoria del nome già nota: solo quella (e nessuna se è quella mostrata)", () => {
  const known = [key(["Scudieri", "Tradizionale"])];
  assert.deepEqual(comboPlan(all, { scanning: true, known, shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }).map((c) => c.texts.join(" ")), ["SCUDIERI TRADIZIONALE"]);
  assert.deepEqual(comboPlan(all, { scanning: true, known: [key(["MESSERE", "TRADIZIONALE"])], shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }), []);
});
test("nome in due categorie note: se quella mostrata è una, si prova anche l'altra", () => {
  const known = [key(["MESSERE", "TRADIZIONALE"]), key(["MESSERE", "STORICO"])];
  assert.deepEqual(comboPlan(all, { scanning: true, known, shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }).map((c) => c.texts.join(" ")), ["MESSERE STORICO"]);
});
test("categoria nota che in questa gara non esiste (nomi cambiati): le prime quattro, come senza indizi", () => {
  assert.equal(comboPlan(all, { scanning: true, known: [key(["MESSERI", "ARCO NUDO"])], shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }).length, 4);
});
test("scansione senza sapere dove gareggia: all'inizio tutte le categorie, poi le prime quattro", () => {
  assert.equal(comboPlan(all, { scanning: true, known: [], shown: key(["MESSERE", "TRADIZIONALE"]), cold: true }).length, 7);
  assert.equal(comboPlan(all, { scanning: true, known: [], shown: key(["MESSERE", "TRADIZIONALE"]), cold: false }).length, 4);
});
test("la chiave di una categoria non bada a maiuscole, accenti e spazi", () => {
  assert.equal(key([" Messere ", "TRADIZIONALE"]), key(["MESSERE", "tradizionale"]));
  assert.equal(key(["Nobiltà"]), key(["NOBILTA"]));
  assert.notEqual(key(["MESSERE", "STORICO"]), key(["MESSERE", "TRADIZIONALE"]));
});

test("gara letta senza il nome: non si rilegge più solo se l'assenza è sicura", () => {
  assert.equal(absenceSure({ tried: 7, total: 7, knownChecked: false }), true, "provate tutte le categorie");
  assert.equal(absenceSure({ tried: 0, total: 0, knownChecked: false }), true, "classifica senza categorie");
  assert.equal(absenceSure({ tried: 1, total: 7, knownChecked: true }), true, "guardato dove il nome gareggia");
  assert.equal(absenceSure({ tried: 4, total: 7, knownChecked: false }), false, "solo le prime quattro: non si sa");
});

// il numero di una gara dell'elenco (il portale spesso non lo scrive): con il telefono appena reinstallato la
// memoria delle gare viste è vuota, ma il calendario dell'app i numeri li sa
const learnedIds = { "2472": "2026-11-15", "2480": "2026-11-22" };
const calIds = new Map([["2501", "2026-12-13"], ["2472", "2026-11-15"], ["2510", "2026-12-20"], ["x", "2026-12-13"], ["2502", "2026-12-13"]]);
test("numeri candidati per la gara di un giorno: prima quelli visti sul portale, poi quelli del calendario, senza doppi", () => {
  assert.deepEqual(sameDayIds("2026-11-15", learnedIds, calIds), ["2472"]);
  assert.deepEqual(sameDayIds("2026-12-13", learnedIds, calIds), ["2501", "2502"]);
  assert.deepEqual(sameDayIds("2026-12-13", { ...learnedIds, "2502": "2026-12-13" }, calIds), ["2502", "2501"]);
  assert.deepEqual(sameDayIds("2026-10-04", learnedIds, calIds), []);
  assert.deepEqual(sameDayIds("", learnedIds, calIds), []);
});
test("da dove partire a cercare il numero: dalla gara nota con la data più vicina, anche se nota solo dal calendario", () => {
  assert.equal(nearestId("2026-12-06", learnedIds, calIds, 2472), 2501);
  assert.equal(nearestId("2026-11-20", learnedIds, calIds, 2472), 2480);
  // telefono reinstallato: nessuna gara vista sul portale, il calendario basta
  assert.equal(nearestId("2026-12-06", {}, calIds, 2472), 2501);
});
test("nessuna gara nota: si parte dal numero di riserva", () => {
  assert.equal(nearestId("2026-12-06", {}, new Map(), 2472), 2472);
  assert.equal(nearestId("", learnedIds, calIds, 2472), 2472);
});

test("un numero preso dal calendario o dalle gare già viste vale solo se la pagina aperta porta la data della riga dell'elenco", () => {
  assert.equal(sameGara({ fromList: false, pageDay: "2026-12-13", listDay: "2026-12-13" }), true);
  // due gare vicine, o una gara spostata: il numero del calendario apre un'altra gara
  assert.equal(sameGara({ fromList: false, pageDay: "2026-11-17", listDay: "2026-11-22" }), false);
  // pagina senza data: non si può confermare
  assert.equal(sameGara({ fromList: false, pageDay: null, listDay: "2026-11-22" }), false);
  assert.equal(sameGara({ fromList: false, pageDay: "2026-11-22", listDay: null }), false);
});
test("il numero scritto nell'elenco del portale vale da solo", () => {
  assert.equal(sameGara({ fromList: true, pageDay: null, listDay: "2026-11-22" }), true);
  assert.equal(sameGara({ fromList: true, pageDay: "2026-11-23", listDay: "2026-11-22" }), true);
});
