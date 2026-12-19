# Rona's Cycle Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private, offline, ivory-and-violet cycle tracker for Rona, served as a static site from Vercel.

**Architecture:** Pure cycle logic lives in one ES module (`cycle.js`) tested with `node --test`. `index.html` holds markup, styles and UI wiring, imports `cycle.js`, and saves state to `localStorage`. A web manifest and a small service worker make it installable and offline.

**Tech Stack:** Plain HTML/CSS/JS (ES modules), Node's built-in test runner, the preinstalled Playwright for UI smoke tests. No dependencies, no build step.

**Spec:** `docs/superpowers/specs/2026-12-19-cycle-tracker-design.md`
**Approved look:** mockup at `/tmp/claude-0/s/757166582342/scratchpad/mockup/index.html` (copy its CSS and markup structure).

## Global Constraints

- Palette: paper `#FBF7EE`, card `#F2EBDD`, ink `#2E1F3D`, violet `#6B3FA0`, violet-deep `#4B2A75`, lavender `#C9B5E6`.
- Fonts: system serif stack `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`; system sans for the rest. No web fonts.
- Greeting: `Good morning|afternoon|evening, Rona`; message under it: `How are you, babes?`
- No network requests except the app's own files. No analytics. No dependencies.
- Data stays in `localStorage` key `rona-cycle-v1`.
- Fertile days always labelled as an estimate; footer text: `Fertile days are a rough estimate. Not for birth control.`
- Calendar marks: period = filled violet, fertile = lavender ring, today = underline, note = small dot. Never color alone.
- Respect `prefers-reduced-motion`.
- All dates are local-calendar ISO strings `YYYY-MM-DD`. Never use `toISOString()` for "today".

## Review Focus

1. **Near midnight / time zones:** "today" must be her local date. `toISOString()` gives UTC and shifts the day. Test in Task 1.
2. **She forgets to tap "ended":** an open period must not grow forever; it auto-closes after 10 days at start + average period length − 1. Test in Task 3.
3. **Bad backup file:** importing a non-JSON or wrong-shape file is rejected and existing data stays untouched. Test in Task 3.
4. **Storage blocked or full** (private mode, quota): app still opens, shows "Couldn't save on this phone", nothing crashes. Test in Task 4.
5. **First open, no data:** no `NaN` or "Day 0"; ring shows an empty state inviting her to log her first period. Test in Task 4.

---

## Data shape

```js
// localStorage["rona-cycle-v1"]
{
  v: 1,
  days: ["2026-12-06", "2026-12-07"],   // period days, sorted, unique
  open: "2026-12-06" | null,            // start of a period still in progress
  notes: { "2026-12-08": { moods: ["Tired"], text: "" } },
  hintSeen: false                        // iPhone home-screen hint dismissed
}
```

---

### Task 1: Dates and cycle statistics

**Files:**
- Create: `cycle.js`
- Test: `tests/cycle.test.mjs`
- Create: `package.json` with only `{"type":"module","scripts":{"test":"node --test tests/"}}`

**Interfaces:**
- Produces (all exported from `cycle.js`):
  - `localISO(date: Date) -> string` local `YYYY-MM-DD`
  - `addDays(iso: string, n: number) -> string`
  - `diffDays(a: string, b: string) -> number` (b − a, whole days, UTC math so DST can't skew it)
  - `starts(days: string[]) -> string[]` first day of each run of consecutive days, ascending
  - `runs(days: string[]) -> {start: string, end: string}[]`
  - `cycleLength(days: string[]) -> number`
  - `periodLength(days: string[]) -> number`

- [ ] **Step 1: Write failing tests**

```js
import { test } from "node:test"; import assert from "node:assert/strict";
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
  const d = ["2026-11-08","2026-11-09","2026-12-06","2026-12-07","2026-12-08"];
  assert.deepEqual(c.starts(d), ["2026-11-08","2026-12-06"]);
  assert.deepEqual(c.runs(d)[1], { start: "2026-12-06", end: "2026-12-08" });
});
test("cycleLength defaults to 28 with fewer than 2 starts", () => {
  assert.equal(c.cycleLength([]), 28);
  assert.equal(c.cycleLength(["2026-12-06"]), 28);
});
test("cycleLength averages last up to 6 gaps, ignoring outliers outside 15-60", () => {
  // gaps 27, 29, 90 (outlier), 30 -> avg of 27,29,30 = 28.67 -> 29
  const d = ["2026-01-01","2026-01-28","2026-02-26","2026-05-27","2026-06-26"];
  assert.equal(c.cycleLength(d), 29);
});
test("periodLength averages runs, default 5", () => {
  assert.equal(c.periodLength([]), 5);
  assert.equal(c.periodLength(["2026-11-08","2026-11-09","2026-11-10","2026-12-06","2026-12-07"]), 3); // 3 and 2 -> 2.5 -> 3
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, module/exports missing.
- [ ] **Step 3: Implement the exports in `cycle.js`.** Parse ISO as `Date.UTC(y, m-1, d)`; round averages with `Math.round`. Gaps only between consecutive starts; keep the last 6 valid gaps.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `cycle.js tests/cycle.test.mjs package.json` — "feat: cycle date math and statistics".

---

### Task 2: Predictions

**Files:**
- Modify: `cycle.js`
- Test: `tests/cycle.test.mjs`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `predict(days: string[], today: string) -> null | { day: number, length: number, nextStart: string, daysUntil: number, late: boolean, fertileFrom: string, fertileTo: string }`
    - `null` when no period logged.
    - `day` = diffDays(lastStart, today) + 1.
    - `nextStart` = lastStart + length; `daysUntil` = diffDays(today, nextStart); `late` = daysUntil < 0.
    - ovulation = nextStart − 14; `fertileFrom` = ovulation − 5; `fertileTo` = ovulation.
  - `greeting(hour: number) -> "Good morning" | "Good afternoon" | "Good evening"` (5–11 morning, 12–17 afternoon, else evening).

- [ ] **Step 1: Write failing tests**

```js
test("predict with default length", () => {
  const p = c.predict(["2026-12-06","2026-12-07"], "2026-12-19");
  assert.deepEqual(p, { day: 14, length: 28, nextStart: "2027-01-03", daysUntil: 15,
    late: false, fertileFrom: "2026-12-15", fertileTo: "2026-12-20" });
});
test("predict late", () => {
  const p = c.predict(["2026-11-01"], "2026-12-02");
  assert.equal(p.late, true); assert.equal(p.daysUntil, -3);
});
test("predict null when empty", () => assert.equal(c.predict([], "2026-12-19"), null));
test("greeting by hour", () => {
  assert.equal(c.greeting(4), "Good evening"); assert.equal(c.greeting(5), "Good morning");
  assert.equal(c.greeting(12), "Good afternoon"); assert.equal(c.greeting(18), "Good evening");
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL on new tests.
- [ ] **Step 3: Implement `predict` and `greeting`.**
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** — "feat: next period and fertile window prediction".

---

### Task 3: State changes and backup validation

**Files:**
- Modify: `cycle.js`
- Test: `tests/cycle.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces (all pure, return a new state, never mutate input):
  - `emptyState() -> State`
  - `startPeriod(s, today) -> State` adds today to `days`, sets `open = today`.
  - `endPeriod(s, today) -> State` fills `open..today`, sets `open = null`.
  - `settle(s, today) -> State` while `open`: fill `open..today`; if `diffDays(open, today) >= 10`, close at `open + L − 1`, where L = `periodLength` of the closed runs only (days after that removed). Called on every load.
  - `toggleDay(s, iso, today) -> State` adds/removes `iso` from `days`; returns `s` unchanged if `iso > today`. Removing a day inside the open run before today ends the open period there.
  - `setNote(s, iso, { moods, text }) -> State` deletes the entry when moods empty and text blank.
  - `parseBackup(text: string) -> State` throws `Error("Not a backup from this app")` unless JSON with `v === 1`, `days` array of `YYYY-MM-DD` strings, `notes` object, `open` null or ISO.

- [ ] **Step 1: Write failing tests**

```js
const T = "2026-12-19";
test("start then end fills the run", () => {
  let s = c.startPeriod(c.emptyState(), "2026-12-15");
  s = c.endPeriod(s, T);
  assert.deepEqual(s.days, ["2026-12-15","2026-12-16","2026-12-17","2026-12-18","2026-12-19"]);
  assert.equal(s.open, null);
});
test("settle fills open period up to today", () => {
  const s = c.settle(c.startPeriod(c.emptyState(), "2026-12-17"), T);
  assert.deepEqual(s.days, ["2026-12-17","2026-12-18","2026-12-19"]); assert.equal(s.open, "2026-12-17");
});
test("settle auto-closes a forgotten period after 10 days", () => {
  const s = c.settle(c.startPeriod(c.emptyState(), "2026-12-01"), T);
  assert.equal(s.open, null); assert.equal(s.days.length, 5); // default periodLength
  assert.equal(s.days.at(-1), "2026-12-05");
});
test("toggleDay ignores future days and does not mutate", () => {
  const s = c.emptyState();
  assert.equal(c.toggleDay(s, "2026-12-20", T), s);
  const s2 = c.toggleDay(s, "2026-12-10", T);
  assert.deepEqual(s2.days, ["2026-12-10"]); assert.deepEqual(s.days, []);
  assert.deepEqual(c.toggleDay(s2, "2026-12-10", T).days, []);
});
test("empty note is removed", () => {
  const s = c.setNote(c.setNote(c.emptyState(), T, { moods: ["Happy"], text: "" }), T, { moods: [], text: "  " });
  assert.deepEqual(s.notes, {});
});
test("parseBackup rejects junk and accepts a real backup", () => {
  assert.throws(() => c.parseBackup("hello"), /Not a backup/);
  assert.throws(() => c.parseBackup('{"v":1,"days":["yesterday"],"notes":{},"open":null}'), /Not a backup/);
  const good = { v: 1, days: ["2026-12-06"], notes: {}, open: null, hintSeen: true };
  assert.deepEqual(c.parseBackup(JSON.stringify(good)), good);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL on new tests.
- [ ] **Step 3: Implement the functions.** Keep `days` sorted and unique after every change.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** — "feat: period logging, notes and backup validation".

---

### Task 4: The page

**Files:**
- Create: `index.html` (from the approved mockup)
- Test: `tests/ui.test.mjs` (Playwright via `createRequire(import.meta.url)("playwright")`, serves the repo with a tiny `node:http` static server on a free port)

**Interfaces:**
- Consumes: everything from `cycle.js` via `<script type="module">`.
- Produces: element ids used by tests: `#greeting`, `#message`, `#day`, `#next`, `#start`, `#cal`, `#prevMonth`, `#nextMonth`, `#monthTitle`, `#chips`, `#text`, `#export`, `#import`, `#saveError`, `#iosHint`.

Behaviour (spec rules):
- On load: read state (fallback `emptyState()` if missing or unreadable), `settle`, save, render.
- Save wraps `localStorage.setItem` in try/catch; on failure show `#saveError` "Couldn't save on this phone." and keep working in memory.
- Ring: empty state when `predict` is `null`: ring empty, centre text "Hello", `#next` = "Tap below when your period starts". Late: `#next` = "A few days late". Otherwise "Next one in about N days" / "around Sat, Jan 3"; N = 0 reads "Could start today".
- `#start` label: "My period started today" when `open` is null; "My period ended today" when open.
- Calendar: month navigation with `#prevMonth`/`#nextMonth`; tapping a day selects it for notes; a "Mark as period day" toggle under the note title calls `toggleDay` for the selected day (hidden for future days).
- Notes: moods `Happy, Calm, Tired, Cramps, Moody, Headache`; text saved on `input`.
- `#export` downloads `rona-cycle-YYYY-MM-DD.json`; `#import` opens a file picker, runs `parseBackup`, asks `confirm("Replace everything on this phone with this backup?")`, shows the error text on failure.
- `#iosHint`: shown once on iPhone/iPad Safari when not `navigator.standalone`: "Tip: tap Share, then Add to Home Screen, so your notes stay safe." Dismiss sets `hintSeen`.

- [ ] **Step 1: Write failing UI tests** (iPhone 13 device, clock fixed with `page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0))`)

```js
test("first open shows empty state", async () => {
  // fresh context
  assert.equal(await page.textContent("#greeting"), "Good evening, Rona");
  assert.equal(await page.textContent("#message"), "How are you, babes?");
  assert.doesNotMatch(await page.textContent("body"), /NaN|Day 0/);
});
test("logging a period updates ring and survives reload", async () => {
  await page.click("#start");
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.textContent("#start"), "My period ended today");
  await page.reload();
  assert.equal(await page.textContent("#day"), "1");
});
test("storage failure shows message, no crash", async () => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; });
  await page.goto(url); await page.click("#start");
  assert.equal(await page.isVisible("#saveError"), true);
});
test("bad import keeps data", async () => { /* set a file with "hello" on #import input; data and #day unchanged; error text visible */ });
```

- [ ] **Step 2: Run `node --test tests/ui.test.mjs`.** Expected: FAIL (no index.html).
- [ ] **Step 3: Build `index.html`** from the mockup's CSS/markup, wired to `cycle.js` as above. Delete the "Mockup · sample data" tag.
- [ ] **Step 4: Run `npm test`.** Expected: all pass. Take an iPhone 13 screenshot and compare with the mockup.
- [ ] **Step 5: Commit** — "feat: tracker page".

---

### Task 5: Installable and offline

**Files:**
- Create: `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180), `sw.js`
- Modify: `index.html` (manifest link, `apple-touch-icon`, `apple-mobile-web-app-capable`, register `sw.js`)
- Create: `README.md` (deploy + install steps)
- Test: `tests/ui.test.mjs`

**Interfaces:**
- Consumes: Task 4 page.
- Produces: `sw.js` cache name `rona-v1`; pre-caches `/`, `/index.html`, `/cycle.js`, `/manifest.webmanifest`, `/icon.svg`; cache-first, falls back to network.

Values: manifest `name` "For Rona", `short_name` "Rona", `display` "standalone", `background_color` and `theme_color` `#FBF7EE`, `start_url` "/". Icon: violet (`#6B3FA0`) ring on ivory, matching the app ring; render PNGs from `icon.svg` with Playwright screenshots.

- [ ] **Step 1: Write failing test**

```js
test("works offline after first visit", async () => {
  await page.goto(url); await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true); await page.reload();
  assert.equal(await page.textContent("#message"), "How are you, babes?");
});
```

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Add manifest, icons, `sw.js`, head tags, and README** (Vercel: import repo, framework preset "Other", no build command, output dir `.`; iPhone: Safari > Share > Add to Home Screen; Android: Chrome menu > Install app). Exclude `tests/` and `docs/` from deploy with `.vercelignore`.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** — "feat: installable offline app".
