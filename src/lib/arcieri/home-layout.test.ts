import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME_GROUPS, moveGroup, normalizeOpen, normalizeOrder, nowItems } from "./home-layout.ts";

test("l'ordine salvato tiene solo i gruppi veri e aggiunge quelli che mancano", () => {
  assert.deepEqual(normalizeOrder(null), [...HOME_GROUPS]);
  assert.deepEqual(normalizeOrder(["progressi", "boh", "oggi", "progressi"]), ["progressi", "oggi", "tiro", "compagnia"]);
});
test("un gruppo si sposta di un posto e non esce dai bordi", () => {
  assert.deepEqual(moveGroup(["oggi", "tiro", "progressi", "compagnia"], "tiro", -1), ["tiro", "oggi", "progressi", "compagnia"]);
  assert.deepEqual(moveGroup(["oggi", "tiro", "progressi", "compagnia"], "oggi", -1), ["oggi", "tiro", "progressi", "compagnia"]);
  assert.deepEqual(moveGroup(["oggi", "tiro", "progressi", "compagnia"], "compagnia", 1), ["oggi", "tiro", "progressi", "compagnia"]);
});
test("la prima volta è aperto solo Oggi; poi vale quello che hai lasciato", () => {
  assert.deepEqual(normalizeOpen(null), { oggi: true, tiro: false, progressi: false, compagnia: false });
  assert.deepEqual(normalizeOpen({ tiro: true, oggi: false, x: true }), { oggi: false, tiro: true, progressi: false, compagnia: false });
});
test("«Adesso» mette prima gli inviti, poi le note, poi l'attrezzatura; niente se non c'è niente", () => {
  assert.deepEqual(nowItems({ invites: 0, notes: 0, gearMissing: false }), []);
  const all = nowItems({ invites: 2, notes: 1, gearMissing: true });
  assert.deepEqual(all.map((x) => x.id), ["inviti", "note", "attrezzatura"]);
  assert.match(all[0].title, /2 inviti/);
  assert.match(nowItems({ invites: 1, notes: 0, gearMissing: false })[0].title, /1 invito/);
});

test("la serie di settimane a rischio viene prima di tutto; se è già salva non compare", () => {
  const a = nowItems({ invites: 1, notes: 0, gearMissing: false, streak: { weeks: 5, missing: 1 } });
  assert.deepEqual(a.map((x) => x.id), ["serie", "inviti"]);
  assert.match(a[0].title, /5 settimane/);
  assert.deepEqual(nowItems({ invites: 0, notes: 0, gearMissing: false, streak: { weeks: 5, missing: 0 } }), []);
  assert.deepEqual(nowItems({ invites: 0, notes: 0, gearMissing: false, streak: { weeks: 0, missing: 2 } }), []);
});
