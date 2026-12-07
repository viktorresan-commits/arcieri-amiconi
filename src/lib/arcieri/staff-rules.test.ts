import { test } from "node:test";
import assert from "node:assert/strict";
import { canInvite, canSetCoach, canSetCompanyAdmin, canSetPresident, removeBlock, seesCompany, type Actor, type Target } from "./staff-rules.ts";

const none = { founder: false, president: false, coach: false, companyAdmin: false };
const founder: Actor = { ...none, founder: true, companyId: 1 };
const admin2: Actor = { ...none, companyAdmin: true, companyId: 2 };
const pres2: Actor = { ...none, president: true, companyId: 2 };
const coach2: Actor = { ...none, coach: true, companyId: 2 };
const archer2: Actor = { ...none, companyId: 2 };
const t = (o: Partial<Target>): Target => ({ founder: false, president: false, companyAdmin: false, self: false, companyId: 2, ...o });

test("l'admin di compagnia lo nomina solo il fondatore", () => {
  assert.equal(canSetCompanyAdmin(founder, t({})), true);
  for (const a of [admin2, pres2, coach2, archer2]) assert.equal(canSetCompanyAdmin(a, t({})), false);
  assert.equal(canSetCompanyAdmin(founder, t({ founder: true })), false);
});
test("l'admin di compagnia nomina presidenti e allenatori, ma solo nella sua compagnia", () => {
  assert.equal(canSetPresident(admin2, t({})), true);
  assert.equal(canSetCoach(admin2, t({})), true);
  assert.equal(canSetPresident(admin2, t({ companyId: 3 })), false);
  assert.equal(canSetCoach(admin2, t({ companyId: 3 })), false);
});
test("il presidente nomina allenatori ma non presidenti; allenatori e arcieri niente", () => {
  assert.equal(canSetCoach(pres2, t({})), true);
  assert.equal(canSetPresident(pres2, t({})), false);
  for (const a of [coach2, archer2]) {
    assert.equal(canSetCoach(a, t({})), false);
    assert.equal(canSetPresident(a, t({})), false);
  }
});
test("nessuno tranne il fondatore tocca il fondatore", () => {
  for (const a of [admin2, pres2, coach2]) {
    assert.equal(canSetPresident(a, t({ founder: true })), false);
    assert.equal(canSetCoach(a, t({ founder: true })), false);
    assert.ok(removeBlock(a, t({ founder: true })));
  }
  assert.ok(removeBlock(founder, t({ founder: true })));
});
test("inviti: fondatore ovunque, gli altri incarichi solo nella propria compagnia", () => {
  assert.equal(canInvite(founder, 5), true);
  for (const a of [admin2, pres2, coach2]) {
    assert.equal(canInvite(a, 2), true);
    assert.equal(canInvite(a, 3), false);
  }
  assert.equal(canInvite(archer2, 2), false);
});
test("togliere dalla compagnia: l'admin toglie anche il presidente, nessuno toglie l'admin tranne il fondatore", () => {
  assert.equal(removeBlock(admin2, t({ president: true })), null);
  assert.equal(removeBlock(pres2, t({})), null);
  assert.ok(removeBlock(coach2, t({ president: true })));
  assert.ok(removeBlock(pres2, t({ companyAdmin: true })));
  assert.ok(removeBlock(coach2, t({ companyAdmin: true })));
  assert.equal(removeBlock(founder, t({ companyAdmin: true })), null);
  assert.ok(removeBlock(admin2, t({ companyId: 3 })));
  assert.ok(removeBlock(archer2, t({})));
  assert.ok(removeBlock(admin2, t({ self: true })));
});
test("chi vede cosa: l'admin vede solo la sua compagnia, il fondatore tutte", () => {
  assert.equal(seesCompany(founder, 9), true);
  assert.equal(seesCompany(admin2, 2), true);
  assert.equal(seesCompany(admin2, 1), false);
  assert.equal(seesCompany(archer2, 2), false);
});
