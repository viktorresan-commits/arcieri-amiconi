import { test } from "node:test";
import assert from "node:assert/strict";
import { AURAS, auraColor } from "./avatar-aura.ts";

test("senza alone non c'è colore", () => {
  assert.equal(auraColor("nessuna"), null);
  assert.equal(auraColor("mai-visto"), null);
  assert.equal(AURAS[0][0], "nessuna");
});
test("ogni alone ha il suo colore e un nome che il salvataggio accetta", () => {
  for (const [id] of AURAS) {
    assert.match(id, /^[a-z-]{1,24}$/);
    if (id !== "nessuna") assert.match(auraColor(id) ?? "", /^#[0-9a-f]{6}$/);
  }
});
