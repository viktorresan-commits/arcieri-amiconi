import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarSyncStep, sameLook } from "./avatar-sync.ts";

test("telefono appena installato: riprende l'aspetto del profilo, non lo copre mai con quello di partenza", () => {
  assert.equal(avatarSyncStep({ localKnown: false, localIsDefault: true, serverCustom: true, changed: true }), "adotta");
  assert.equal(avatarSyncStep({ localKnown: false, localIsDefault: true, serverCustom: false, changed: true }), "niente");
});
test("aspetto di partenza sul telefono e personalizzato nel profilo: vince il profilo", () => {
  assert.equal(avatarSyncStep({ localKnown: true, localIsDefault: true, serverCustom: true, changed: true }), "adotta");
});
test("aspetto personalizzato sul telefono: si manda solo quando cambia", () => {
  assert.equal(avatarSyncStep({ localKnown: true, localIsDefault: false, serverCustom: true, changed: true }), "manda");
  assert.equal(avatarSyncStep({ localKnown: true, localIsDefault: false, serverCustom: true, changed: false }), "niente");
  assert.equal(avatarSyncStep({ localKnown: true, localIsDefault: false, serverCustom: false, changed: true }), "manda");
});
test("aspetti uguali voce per voce", () => {
  assert.equal(sameLook({ a: "1", b: true }, { b: true, a: "1" }), true);
  assert.equal(sameLook({ a: "1" }, { a: "1", b: false }), false);
});
