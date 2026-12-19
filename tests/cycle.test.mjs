import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../cycle.js";
import { PHASES } from "../phases.js";

test("localISO uses local date not UTC", () => {
  assert.equal(c.localISO(new Date(2026, 11, 19, 23, 59)), "2026-12-19");
  assert.equal(c.localISO(new Date(2026, 11, 20, 0, 1)), "2026-12-20");
});
test("diffDays across DST and year end", () => {
  assert.equal(c.diffDays("2026-03-28", "2026-03-30"), 2);
  assert.equal(c.diffDays("2026-12-30", "2027-01-02"), 3);
  assert.equal(c.addDays("2026-12-30", 3), "2027-01-02");
});
test("starts and runs", () => {
  const d = ["2026-11-08", "2026-11-09", "2026-12-06", "2026-12-07", "2026-12-08"];
  assert.deepEqual(c.starts(d), ["2026-11-08", "2026-12-06"]);
  assert.deepEqual(c.runs(d)[1], { start: "2026-12-06", end: "2026-12-08" });
});
test("cycleLength defaults to 28 with fewer than 2 starts", () => {
  assert.equal(c.cycleLength([]), 28);
  assert.equal(c.cycleLength(["2026-12-06"]), 28);
});
test("cycleLength averages last up to 6 gaps, ignoring outliers outside 15-60", () => {
  const d = ["2026-01-01", "2026-01-28", "2026-02-26", "2026-05-27", "2026-06-26"];
  assert.equal(c.cycleLength(d), 29);
});
test("periodLength averages runs, default 5", () => {
  assert.equal(c.periodLength([]), 5);
  assert.equal(c.periodLength(["2026-11-08", "2026-11-09", "2026-11-10", "2026-12-06", "2026-12-07"]), 3);
});

test("predict with default length", () => {
  const p = c.predict(["2026-12-06", "2026-12-07"], "2026-12-19");
  assert.deepEqual(p, { day: 14, length: 28, nextStart: "2027-01-03", daysUntil: 15,
    late: false, fertileFrom: "2026-12-15", fertileTo: "2026-12-20" });
});
test("predict late", () => {
  const p = c.predict(["2026-11-01"], "2026-12-02");
  assert.equal(p.late, true);
  assert.equal(p.daysUntil, -3);
});
test("predict null when empty", () => assert.equal(c.predict([], "2026-12-19"), null));
test("greeting by hour", () => {
  assert.equal(c.greeting(4), "Good evening");
  assert.equal(c.greeting(5), "Good morning");
  assert.equal(c.greeting(12), "Good afternoon");
  assert.equal(c.greeting(18), "Good evening");
});

const T = "2026-12-19";
test("start then end fills the run", () => {
  let s = c.startPeriod(c.emptyState(), "2026-12-15");
  s = c.endPeriod(s, T);
  assert.deepEqual(s.days, ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]);
  assert.equal(s.open, null);
});
test("settle fills open period up to today", () => {
  const s = c.settle(c.startPeriod(c.emptyState(), "2026-12-17"), T);
  assert.deepEqual(s.days, ["2026-12-17", "2026-12-18", "2026-12-19"]);
  assert.equal(s.open, "2026-12-17");
});
test("settle auto-closes a forgotten period after 10 days", () => {
  const s = c.settle(c.startPeriod(c.emptyState(), "2026-12-01"), T);
  assert.equal(s.open, null);
  assert.equal(s.days.length, 5);
  assert.equal(s.days.at(-1), "2026-12-05");
});
test("auto-close uses closed periods only for the length", () => {
  let s = c.endPeriod(c.startPeriod(c.emptyState(), "2026-11-01"), "2026-11-03"); // 3 days
  s = c.settle(c.startPeriod(s, "2026-12-01"), T);
  assert.equal(s.days.at(-1), "2026-12-03");
});
test("toggleDay ignores future days and does not mutate", () => {
  const s = c.emptyState();
  assert.equal(c.toggleDay(s, "2026-12-20", T), s);
  const s2 = c.toggleDay(s, "2026-12-10", T);
  assert.deepEqual(s2.days, ["2026-12-10"]);
  assert.deepEqual(s.days, []);
  assert.deepEqual(c.toggleDay(s2, "2026-12-10", T).days, []);
});
test("removing a day inside the open period ends it there", () => {
  const s = c.settle(c.startPeriod(c.emptyState(), "2026-12-16"), T);
  const s2 = c.toggleDay(s, "2026-12-18", T);
  assert.equal(s2.open, null);
  assert.deepEqual(s2.days, ["2026-12-16", "2026-12-17"]);
});
test("empty note is removed", () => {
  const s = c.setNote(c.setNote(c.emptyState(), T, { moods: ["Happy"], text: "" }), T, { moods: [], text: "  " });
  assert.deepEqual(s.notes, {});
});
test("parseBackup rejects junk and accepts a real backup", () => {
  assert.throws(() => c.parseBackup("hello"), /Not a backup/);
  assert.throws(() => c.parseBackup('{"v":1,"days":["yesterday"],"notes":{},"open":null}'), /Not a backup/);
  assert.throws(() => c.parseBackup("null"), /Not a backup/);
  const good = { v: 1, days: ["2026-12-06"], notes: {}, open: null, hintSeen: true };
  assert.deepEqual(c.parseBackup(JSON.stringify(good)), { ...good, recipes: [] });
});

const two = { ...c.emptyState(), days: ["2026-12-06", "2026-12-07"] }; // ovulation 2026-12-20
test("phase is null with no periods", () => {
  assert.equal(c.phase(c.emptyState(), "2026-12-19"), null);
});
test("phase names across a cycle", () => {
  assert.equal(c.phase(two, "2026-12-07").name, "period");
  assert.equal(c.phase(two, "2026-12-10").name, "follicular");
  for (const d of ["2026-12-19", "2026-12-20", "2026-12-21"]) assert.equal(c.phase(two, d).name, "ovulation");
  assert.equal(c.phase(two, "2026-12-22").name, "luteal");
  assert.equal(c.phase(two, "2027-01-02").name, "luteal");
});
test("phase is period when a period is open or today is marked by hand", () => {
  assert.equal(c.phase({ ...two, open: "2026-12-06" }, "2026-12-10").name, "period");
  assert.equal(c.phase({ ...two, days: [...two.days, "2026-12-15"] }, "2026-12-15").name, "period");
});
test("phase late", () => {
  assert.equal(c.phase({ ...c.emptyState(), days: ["2026-11-01"] }, "2026-12-02").name, "late");
});
test("phase reports the basis of the estimate", () => {
  assert.deepEqual(c.phase(two, "2026-12-10"), { name: "follicular", day: 5, cycles: 0, length: 28 });
  const d = ["2026-01-01", "2026-01-28", "2026-02-26", "2026-05-27", "2026-06-26"];
  const p = c.phase({ ...c.emptyState(), days: d }, "2026-07-01");
  assert.equal(p.cycles, 3); assert.equal(p.length, 29);
});
test("pickFor is stable within a day and moves the next day", () => {
  const list = ["a", "b", "c"];
  assert.equal(c.pickFor(list, "2026-12-19"), c.pickFor(list, "2026-12-19"));
  assert.notEqual(c.pickFor(list, "2026-12-19"), c.pickFor(list, "2026-12-20"));
  assert.equal(c.pickFor(list, "2026-01-01"), "a");
  assert.ok(list.includes(c.pickFor(list, "2025-12-30"))); // before the epoch
});
test("every phase has full content", () => {
  for (const k of ["period", "follicular", "ovulation", "luteal", "late"]) {
    const p = PHASES[k];
    assert.ok(p.label, k);
    assert.ok(p.songs.length >= 6 && p.dishes.length >= 6 && p.notes.length >= 4, k);
    for (const s of [...p.songs, ...p.dishes, ...p.notes]) assert.ok(typeof s === "string" && s.trim(), k);
  }
  assert.ok(PHASES.ovulation.songs.some((s) => s.startsWith("Making Love Out of Nothing at All")));
});
test("recipes add, trim, ignore blank, remove", () => {
  let s = c.addRecipe(c.emptyState(), "  Lola's adobo  ");
  assert.deepEqual(s.recipes, ["Lola's adobo"]);
  assert.equal(c.addRecipe(s, "   "), s);
  assert.deepEqual(c.removeRecipe(s, 0).recipes, []);
});
test("parseBackup keeps old backups and checks recipes", () => {
  const old = JSON.stringify({ v: 1, days: [], open: null, notes: {} });
  assert.deepEqual(c.parseBackup(old).recipes, []);
  const withR = JSON.stringify({ v: 1, days: [], open: null, notes: {}, recipes: ["Pancit"] });
  assert.deepEqual(c.parseBackup(withR).recipes, ["Pancit"]);
  const bad = JSON.stringify({ v: 1, days: [], open: null, notes: {}, recipes: [3] });
  assert.throws(() => c.parseBackup(bad), /Not a backup from this app/);
});
