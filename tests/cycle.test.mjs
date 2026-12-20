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

test("predict with default length", () => {
  const p = c.predict(["2026-12-06", "2026-12-07"], "2026-12-19");
  assert.deepEqual(p, { day: 14, length: 28, nextStart: "2027-01-03", daysUntil: 15,
    late: false, fertileFrom: "2026-12-15", fertileTo: "2026-12-20", nextFrom: "2027-01-01", nextTo: "2027-01-05" });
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
  assert.deepEqual(c.parseBackup(JSON.stringify(good)), { ...good, chips: [] });
});

test("makeLock hashes with a salt and checkCode verifies", async () => {
  const a = await c.makeLock("1357"), b = await c.makeLock("1357");
  assert.notEqual(a.salt, b.salt); assert.notEqual(a.hash, b.hash);
  assert.ok(!JSON.stringify(a).includes("1357"));
  assert.equal(await c.checkCode(a, "1357"), true);
  assert.equal(await c.checkCode(a, "1358"), false);
});
test("parseLock rejects junk", async () => {
  assert.equal(c.parseLock(null), null);
  assert.equal(c.parseLock("nope"), null);
  assert.equal(c.parseLock('{"v":1}'), null);
  const l = await c.makeLock("0000");
  assert.deepEqual(c.parseLock(JSON.stringify(l)), l);
});
test("five wrong tries start a 30 second wait", () => {
  let l = { v: 1, salt: "s", hash: "h", fails: 0, until: 0 };
  for (let i = 0; i < 4; i++) l = c.afterWrong(l, 1000);
  assert.equal(l.fails, 4); assert.equal(c.waitLeft(l, 1000), 0);
  l = c.afterWrong(l, 1000);
  assert.equal(l.fails, 0); assert.equal(c.waitLeft(l, 1000), 30000);
  assert.equal(c.waitLeft(l, 31000), 0);
});

const hist = ["2026-10-14", "2026-10-15", "2026-11-11", "2026-11-12", "2026-11-13", "2026-12-06", "2026-12-07"];
test("history lists cycles newest first with lengths", () => {
  const h = c.history(hist);
  assert.deepEqual(h.cycles, [
    { start: "2026-12-06", length: null, period: 2 },
    { start: "2026-11-11", length: 25, period: 3 },
    { start: "2026-10-14", length: 28, period: 2 },
  ]);
  assert.deepEqual([h.average, h.shortest, h.longest], [27, 25, 28]);
});
test("history is empty with no periods, and has no stats with one", () => {
  assert.deepEqual(c.history([]), { cycles: [], average: null, shortest: null, longest: null });
  assert.equal(c.history(["2026-12-06"]).average, null);
});
test("history shows an outlier gap but leaves it out of the stats", () => {
  const h = c.history(["2026-06-01", "2026-08-30", "2026-09-27"]); // 90 days (missed logging), then 28
  assert.equal(h.cycles[2].length, 90);
  assert.deepEqual([h.average, h.shortest, h.longest], [28, 28, 28]);
});

test("prediction range widens with how much her cycles vary", () => {
  const p = c.predict(["2026-08-01", "2026-08-26", "2026-09-23", "2026-10-23"], "2026-10-30"); // gaps 25, 28, 30
  assert.equal(p.nextStart, "2026-11-20");
  assert.deepEqual([p.nextFrom, p.nextTo], ["2026-11-17", "2026-11-23"]); // ±3
  const steady = c.predict(["2026-08-01", "2026-08-29", "2026-09-26"], "2026-10-01"); // 28, 28
  assert.deepEqual([steady.nextFrom, steady.nextTo], ["2026-10-23", "2026-10-25"]); // ±1 at least
});
test("not late until past the end of the range", () => {
  assert.equal(c.predict(["2026-11-01"], "2026-11-30").late, false); // expected 11-29, range to 12-01
  assert.equal(c.predict(["2026-11-01"], "2026-12-01").late, false);
  assert.equal(c.predict(["2026-11-01"], "2026-12-02").late, true);
});

const pat = {
  days: ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-26", "2026-11-27"],
  notes: {
    "2026-10-01": { moods: ["Cramps"], text: "" }, "2026-10-02": { moods: ["Cramps"], text: "" },
    "2026-10-29": { moods: ["Cramps"], text: "" }, "2026-10-30": { moods: ["Cramps"], text: "" },
    "2026-11-26": { moods: ["Cramps", "Tired"], text: "" },
    "2026-10-26": { moods: ["Headache"], text: "" }, "2026-10-27": { moods: ["Headache"], text: "" },
    "2026-11-23": { moods: ["Headache"], text: "" }, "2026-11-24": { moods: ["Headache"], text: "" },
  },
};
test("patterns name the usual cycle days, or days before her period", () => {
  assert.deepEqual(c.patterns(pat), ["Cramps usually on days 1–2", "Headache usually 2–3 days before your period"]);
});
test("patterns need 3 times across 2 cycles", () => {
  const once = { ...pat, notes: { "2026-10-01": { moods: ["Tired"], text: "" }, "2026-10-02": { moods: ["Tired"], text: "" },
    "2026-10-03": { moods: ["Tired"], text: "" } } }; // 3 times, one cycle
  assert.deepEqual(c.patterns(once), []);
  assert.deepEqual(c.patterns({ days: [], notes: pat.notes }), []);
});
test("patterns say 'on day 1' when it's always the same day", () => {
  const s = { days: pat.days, notes: { "2026-10-01": { moods: ["Cramps"], text: "" }, "2026-10-29": { moods: ["Cramps"], text: "" },
    "2026-11-26": { moods: ["Cramps"], text: "" } } };
  assert.deepEqual(c.patterns(s), ["Cramps usually on day 1"]);
});
test("vague patterns are left out, and don't push out clear ones", () => {
  const n = (m) => ({ moods: m, text: "" });
  const s = { days: pat.days, notes: {
    // Tired on scattered days (3, 12, 20, 25) in two cycles: too spread out to say anything
    "2026-10-03": n(["Tired", "Cramps"]), "2026-10-12": n(["Tired"]), "2026-11-17": n(["Tired"]), "2026-11-22": n(["Tired"]),
    "2026-10-01": n(["Cramps"]), "2026-10-29": n(["Cramps"]),
  } };
  assert.deepEqual(c.patterns(s), ["Cramps usually on days 1–3"]);
});
test("notesList: written notes only, newest first", () => {
  const notes = {
    "2026-11-02": { moods: ["Tired"], text: "Long day" },
    "2026-12-01": { moods: ["Calm"], text: "  " },          // chips only: not listed
    "2026-12-10": { moods: [], text: "Felt great\nafter the walk" },
  };
  assert.deepEqual(c.notesList(notes), [
    { date: "2026-12-10", moods: [], text: "Felt great\nafter the walk" },
    { date: "2026-11-02", moods: ["Tired"], text: "Long day" },
  ]);
});

test("a forgotten day or two inside a period doesn't split it", () => {
  const d = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05", "2026-12-06"]; // Dec 4 not marked
  assert.deepEqual(c.runs(d), [{ start: "2026-12-01", end: "2026-12-06" }]);
  assert.deepEqual(c.starts([...d, "2026-12-29"]), ["2026-12-01", "2026-12-29"]);
  assert.deepEqual(c.runs(["2026-12-01", "2026-12-05"]).length, 2); // 3 days apart: separate
});
test("a phone clock set backward never makes the wait longer than 30 seconds", () => {
  const l = { v: 1, salt: "s", hash: "h", fails: 0, until: 10_000_000 };
  assert.equal(c.waitLeft(l, 10_000_000 - 3_600_000), 30000);
});

test("her own chips: trimmed, no duplicates of any chip, at most 10, 20 characters", () => {
  let s = c.addChip(c.emptyState(), "  Bloated ");
  assert.deepEqual(s.chips, ["Bloated"]);
  assert.equal(c.addChip(s, "bloated"), s);       // already there
  assert.equal(c.addChip(s, "cramps"), s);        // same as a built-in chip
  assert.equal(c.addChip(s, "   "), s);
  assert.equal(c.addChip(s, "x".repeat(21)).chips.at(-1), "x".repeat(20));
  for (let i = 0; i < 12; i++) s = c.addChip(s, `w${i}`);
  assert.equal(s.chips.length, 10);
  assert.deepEqual(c.removeChip(c.addChip(c.emptyState(), "Bloated"), "Bloated").chips, []);
});
test("flow is kept with the note and cleared on its own", () => {
  let s = c.setNote(c.emptyState(), "2026-12-06", { flow: "heavy" });
  assert.deepEqual(s.notes["2026-12-06"], { moods: [], text: "", flow: "heavy" });
  s = c.setNote(s, "2026-12-06", { moods: [], text: "hi" });       // typing keeps flow
  assert.equal(s.notes["2026-12-06"].flow, "heavy");
  s = c.setNote(s, "2026-12-06", { text: "" });
  s = c.setNote(s, "2026-12-06", { flow: null });
  assert.equal(s.notes["2026-12-06"], undefined);                   // nothing left: removed
});
test("saved data with odd chips or flow still loads, dropping only the odd parts", () => {
  const raw = JSON.stringify({ v: 1, days: ["2026-12-06"], open: null, chips: ["Ok", 5, "Ok"],
    notes: { "2026-12-06": { moods: [], text: "", flow: "gushing" }, "2026-12-07": { moods: [], text: "x", flow: "light" } } });
  const s = c.parseBackup(raw);
  assert.deepEqual(s.chips, ["Ok"]);
  assert.equal(s.notes["2026-12-06"].flow, undefined);
  assert.equal(s.notes["2026-12-07"].flow, "light");
  assert.deepEqual(c.parseBackup(JSON.stringify({ v: 1, days: [], open: null, notes: {}, chips: "nope" })).chips, []);
});
