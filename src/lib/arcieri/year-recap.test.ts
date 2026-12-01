import assert from "node:assert/strict";
import test from "node:test";
import { avgRise, busiestMonth, recapYearFor, showYearCard } from "./year-recap.ts";

test("in January the recap is the year just closed", () => {
  assert.equal(recapYearFor(new Date(2027, 0, 15)), 2026);
  assert.equal(recapYearFor(new Date(2026, 11, 1)), 2026);
  assert.equal(recapYearFor(new Date(2026, 5, 10)), 2026);
});

test("the Home card shows in December and January only", () => {
  assert.equal(showYearCard(new Date(2026, 11, 1)), true);
  assert.equal(showYearCard(new Date(2027, 0, 31)), true);
  assert.equal(showYearCard(new Date(2026, 10, 30)), false);
  assert.equal(showYearCard(new Date(2027, 1, 1)), false);
});

test("the rise needs at least two months with enough arrows", () => {
  assert.equal(avgRise([{ month: "2026-03", arrows: 120, tenths: 840 }]), null);
  assert.equal(avgRise([{ month: "2026-03", arrows: 120, tenths: 840 }, { month: "2026-04", arrows: 10, tenths: 90 }]), null);
});

test("the rise compares the first and the last months, without overlap", () => {
  const months = [
    { month: "2026-04", arrows: 100, tenths: 700 }, // 7,0
    { month: "2026-02", arrows: 100, tenths: 600 }, // 6,0 (fuori ordine apposta)
    { month: "2026-05", arrows: 20, tenths: 190 }, // troppo poche: ignorato
    { month: "2026-06", arrows: 100, tenths: 800 }, // 8,0
    { month: "2026-09", arrows: 300, tenths: 2700 }, // 9,0
  ];
  const r = avgRise(months);
  if (!r) return assert.fail("serve una salita");
  // quattro mesi validi: i primi due (6,0 e 7,0) contro gli ultimi due (8,0 e 9,0, pesati per frecce)
  assert.ok(Math.abs(r.from - 6.5) < 1e-9);
  assert.ok(Math.abs(r.to - 8.75) < 1e-9);
});

test("the busiest month, the latest on a tie", () => {
  assert.equal(busiestMonth({}), null);
  assert.equal(busiestMonth({ "2026-03": 200, "2026-07": 450, "2026-09": 120 }), "2026-07");
  assert.equal(busiestMonth({ "2026-03": 300, "2026-08": 300 }), "2026-08");
});
