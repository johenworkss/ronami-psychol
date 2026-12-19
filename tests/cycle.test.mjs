import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../cycle.js";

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
