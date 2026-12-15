import { test } from "node:test";
import assert from "node:assert/strict";
import { romeToday } from "./time.ts";

test("oggi è il giorno in Italia, non quello di Greenwich: dopo mezzanotte è già il giorno nuovo", () => {
  // 00:30 del 16 dicembre in Italia (23:30 del 15 a Greenwich): prima usciva ancora il 15
  assert.equal(romeToday(new Date("2026-12-15T23:30:00Z")), "2026-12-16");
  // d'estate la differenza è di due ore: 00:30 del 2 luglio
  assert.equal(romeToday(new Date("2026-07-01T22:30:00Z")), "2026-07-02");
});
test("prima di mezzanotte è ancora il giorno stesso", () => {
  assert.equal(romeToday(new Date("2026-07-01T21:59:00Z")), "2026-07-01");
  assert.equal(romeToday(new Date("2026-12-15T12:00:00Z")), "2026-12-15");
});
