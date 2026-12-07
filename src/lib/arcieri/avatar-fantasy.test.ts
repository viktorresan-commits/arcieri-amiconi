import { test } from "node:test";
import assert from "node:assert/strict";
import { FX_SLOTS, fxValue } from "./avatar-fantasy.ts";

test("sono 100 accessori: 25 per ognuno dei quattro posti, più «niente»", () => {
  assert.equal(FX_SLOTS.length, 4);
  let n = 0;
  for (const s of FX_SLOTS) {
    assert.equal(s.items[0][0], "nessuno");
    assert.equal(s.items.length, 26, s.key);
    n += s.items.length - 1;
  }
  assert.equal(n, 100);
});
test("in ogni posto nomi e sigle non si ripetono", () => {
  for (const s of FX_SLOTS) {
    assert.equal(new Set(s.items.map((i) => i[0])).size, s.items.length, s.key);
    assert.equal(new Set(s.items.map((i) => i[1])).size, s.items.length, s.key);
  }
});
test("una scelta sconosciuta vale niente", () => {
  assert.equal(fxValue("fxBack", "ali-oro"), "ali-oro");
  assert.equal(fxValue("fxBack", "boh"), "nessuno");
  assert.equal(fxValue("fxHead", undefined), "nessuno");
});
