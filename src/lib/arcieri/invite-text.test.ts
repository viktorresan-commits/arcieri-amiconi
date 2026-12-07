import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteText, SITE_URL, APK_URL } from "./invite-text.ts";

test("l'invito libero dice cosa fare con Samsung/Android e con iPhone, e di scegliere la propria compagnia", () => {
  const t = inviteText();
  assert.match(t, /Samsung|Android/);
  assert.ok(t.includes(APK_URL));
  assert.match(t, /iPhone/);
  assert.ok(t.includes(SITE_URL));
  assert.match(t, /scegli la tua compagnia/i);
  assert.doesNotMatch(t, /codice/i);
});
test("con il nome saluta la persona", () => {
  assert.match(inviteText("Luca"), /^Ciao Luca!/);
});
test("con un codice della squadra resta l'invito a prendere il proprio posto", () => {
  const t = inviteText("Anna", "ABCD-1234");
  assert.match(t, /\*ABCD-1234\*/);
  assert.doesNotMatch(t, /scegli la tua compagnia/i);
});
