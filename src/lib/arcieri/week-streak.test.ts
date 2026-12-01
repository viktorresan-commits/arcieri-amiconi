import assert from "node:assert/strict";
import test from "node:test";
import { WEEK_DAYS_NEEDED, mondayOf, weekStreak } from "./week-streak.ts";

test("mondayOf gives the Monday of the week", () => {
  assert.equal(mondayOf("2026-12-01"), "2026-11-30"); // martedì
  assert.equal(mondayOf("2026-11-29"), "2026-11-23"); // domenica: settimana prima
  assert.equal(mondayOf("2026-11-30"), "2026-11-30"); // lunedì
  assert.equal(mondayOf("2027-01-01"), "2026-12-28"); // a cavallo dell'anno
});

test("no days, no series", () => {
  assert.deepEqual(weekStreak([], "2026-12-01"), { weeks: 0, thisWeekDays: 0, best: 0, need: WEEK_DAYS_NEEDED });
  assert.equal(WEEK_DAYS_NEEDED, 2);
});

test("the week in progress does not break the series", () => {
  // tre settimane complete prima di quella del 30 novembre, nessun tiro nella settimana in corso
  const days = ["2026-11-09", "2026-11-12", "2026-11-16", "2026-11-21", "2026-11-23", "2026-11-29"];
  assert.deepEqual(weekStreak(days, "2026-12-01"), { weeks: 3, thisWeekDays: 0, best: 3, need: 2 });
});

test("the week in progress counts once it has two days", () => {
  const days = ["2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25", "2026-11-30", "2026-12-01"];
  const s = weekStreak(days, "2026-12-02");
  assert.equal(s.weeks, 3);
  assert.equal(s.thisWeekDays, 2);
});

test("a week with a single day breaks the series", () => {
  // 9-15 nov: due giorni; 16-22 nov: un giorno solo; 23-29 nov: due giorni
  const days = ["2026-11-09", "2026-11-10", "2026-11-17", "2026-11-23", "2026-11-24"];
  const s = weekStreak(days, "2026-12-01");
  assert.equal(s.weeks, 1);
  assert.equal(s.best, 1);
});

test("the same day twice counts once", () => {
  const s = weekStreak(["2026-11-23", "2026-11-23", "2026-11-23"], "2026-11-29");
  assert.equal(s.thisWeekDays, 1);
  assert.equal(s.weeks, 0);
});

test("best remembers the longest past series", () => {
  const past = ["2026-09-07", "2026-09-08", "2026-09-14", "2026-09-15", "2026-09-21", "2026-09-22", "2026-09-28", "2026-09-29", "2026-10-05", "2026-10-06"];
  const now = ["2026-11-23", "2026-11-24"];
  const s = weekStreak([...past, ...now], "2026-12-01");
  assert.equal(s.best, 5);
  assert.equal(s.weeks, 1);
});

test("days after today are ignored", () => {
  const s = weekStreak(["2026-12-01", "2026-12-03"], "2026-12-01");
  assert.equal(s.thisWeekDays, 1);
});
