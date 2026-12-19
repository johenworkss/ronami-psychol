# Phase Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a phase card (song, dish, note from her partner, and a "why" line), two new chips, and a "My recipes" list to Rona's tracker.

**Architecture:** Phase logic is pure and lives in `cycle.js` next to `predict()`. Editable content lives in a new `phases.js` with no logic. `index.html` renders the card and recipes the same way it renders everything else: a `render*` function called from `render()`.

**Tech Stack:** Plain ES modules, no build step. Tests: `node --test` with `node:assert/strict`; UI tests with Playwright (`tests/ui.test.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-20-phase-card-design.md`

## Global Constraints

- No network calls, no audio, no links to music services. Everything works offline.
- Saved format stays `v: 1`. Existing saved data and old backups must load unchanged.
- The ivory and violet look stays. Use only the existing CSS variables (`--paper`, `--card`, `--ink`, `--ink-soft`, `--violet`, `--violet-deep`, `--lavender`, `--serif`, `--sans`).
- Copy: no baby talk, no medical or vocal advice. Food lines are nudges ("Tinola night? Extra ginger."), never rules ("You need iron").
- User text (recipes) is never put into `innerHTML`.
- `sw.js`: add `"./phases.js"` to `FILES`, set `CACHE = "rona-v3"`.
- Run all tests with `npm test`.

## Review Focus

1. Recipe text containing `<b>`, quotes or `&` shows literally and breaks nothing. Test in Task 4.
2. Saved data from the current version (no `recipes` key) loads and the recipes list starts empty. Test in Task 4.
3. A backup whose `recipes` is not an array of strings is rejected with "Not a backup from this app", and nothing changes. Test in Task 4.
4. The app stays open past midnight: the card's song and dish move to the next day's pick when it is shown again. This is covered because `visibilitychange` already calls `render()`. Test in Task 3.
5. She marks today as a period day by hand (no open period): the card switches to the period phase. Test in Task 1 (`phase` checks `state.days`).

---

### Task 1: Phase logic in `cycle.js`

**Files:**
- Modify: `cycle.js` (`cycleLength` at lines 25-29; add new exports after `predict`)
- Test: `tests/cycle.test.mjs`

**Interfaces:**
- Produces:
  - `cycleGaps(days: string[]) -> number[]`: the gaps `cycleLength` already filters (15 to 60 days, last 6). `cycleLength` is rewritten to use it, with unchanged behavior.
  - `phase(state, today: string) -> null | { name: "period"|"follicular"|"ovulation"|"luteal"|"late", day: number, cycles: number, length: number }`. `null` when `predict(state.days, today)` is null. `cycles` is `cycleGaps(state.days).length`.
  - `pickFor(list: string[], today: string) -> string`: `list[n mod list.length]`, where `n = diffDays("2026-01-01", today)`, with a non-negative modulo for earlier dates.

Phase rules, checked in this order:
1. `period` if `state.open` is set or `state.days.includes(today)`.
2. `late` if `predict().late`.
3. `ovulation` if `today` is within one day of `fertileTo` (`fertileTo - 1` to `fertileTo + 1`).
4. `luteal` if `today` is after `fertileTo + 1`.
5. Otherwise `follicular`.

- [ ] **Step 1: Write the failing tests**

```js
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
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `node --test tests/cycle.test.mjs`
Expected: FAIL with `c.phase is not a function`.

- [ ] **Step 3: Implement `cycleGaps`, `phase` and `pickFor` in `cycle.js`, and have `cycleLength` use `cycleGaps`**

- [ ] **Step 4: Run all tests and confirm they pass**

Run: `npm test`
Expected: all pass, including the existing `cycleLength` tests.

- [ ] **Step 5: Commit**

```bash
git add cycle.js tests/cycle.test.mjs
git commit -m "feat: work out cycle phase and daily pick"
```

---

### Task 2: Content in `phases.js`

**Files:**
- Create: `phases.js`
- Test: `tests/cycle.test.mjs` (content checks sit with the logic tests; no new test file)

**Interfaces:**
- Produces: `export const PHASES = { period, follicular, ovulation, luteal, late }`. Each entry is `{ label: string, songs: string[], dishes: string[], notes: string[] }`.
  - Labels: `"Period"`, `"Follicular"`, `"Ovulation"`, `"Luteal"`, `"Running late"`.
  - Songs are written as `"Title · Artist"`.

Content rules (from the spec):
- **Songs:** 6 to 8 per phase. Mostly Air Supply, Carpenters and Avril Lavigne, plus some Bee Gees, ABBA and Whitney Houston. Seeds that must appear:
  - period: "Rainy Days and Mondays", "Lost in Love", "Superstar"
  - follicular: "Top of the World", "Complicated", "Sk8er Boi"
  - ovulation: "Making Love Out of Nothing at All", "All Out of Love", "I'm with You"
  - luteal: "Yesterday Once More", "(They Long to Be) Close to You", "When You're Gone"
  - late: reuse the period songs.
- **Dishes:** 6 to 8 per phase, Filipino, written as a cook's nudge. Seeds:
  - period: tinola, monggo with malunggay, adobong kangkong, sinigang na hipon
  - follicular: pancit bihon with veggies, ensaladang okra, grilled shrimp
  - ovulation: pancit canton, garlic butter shrimp, chicken adobo
  - luteal: ginataang kalabasa with hipon, pinakbet with okra, champorado
  - late: reuse the period dishes.
- **Notes:** 4 to 6 per phase, in her partner's voice. Warm, adult, may use "babes". The "late" notes are calm and reassuring and never mention pregnancy.

- [ ] **Step 1: Write the failing test**

```js
import { PHASES } from "../phases.js";
test("every phase has full content", () => {
  for (const k of ["period", "follicular", "ovulation", "luteal", "late"]) {
    const p = PHASES[k];
    assert.ok(p.label, k);
    assert.ok(p.songs.length >= 6 && p.dishes.length >= 6 && p.notes.length >= 4, k);
    for (const s of [...p.songs, ...p.dishes, ...p.notes]) assert.ok(typeof s === "string" && s.trim(), k);
  }
  assert.ok(PHASES.ovulation.songs.some((s) => s.startsWith("Making Love Out of Nothing at All")));
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `node --test tests/cycle.test.mjs`
Expected: FAIL with a module-not-found error for `phases.js`.

- [ ] **Step 3: Write `phases.js` following the content rules above**

- [ ] **Step 4: Run it and confirm it passes**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add phases.js tests/cycle.test.mjs
git commit -m "feat: songs, dishes and notes for each phase"
```

---

### Task 3: Phase card on the page, offline cache

**Files:**
- Modify: `index.html` (markup after `<p class="next">` at line 101; CSS in `<style>`; new `renderPhase(t)` called from `render()` at lines 212-221)
- Modify: `sw.js` (`CACHE`, `FILES`)
- Test: `tests/ui.test.mjs`

**Interfaces:**
- Consumes: `c.phase(state, t)`, `c.pickFor(list, t)`, `PHASES` from `./phases.js`.
- Markup ids: `#phase` (a `<section>` with `aria-label="Today"`, `hidden` when `phase()` is null), `#phaseTitle`, `#song`, `#dish`, `#fromYou`, `#why`.

Copy:
- `#phaseTitle`: `` `${label} · day ${day}` ``
- `#song`: `` `♪ ${song}` ``. `#dish`: the dish line as written. `#fromYou`: the note in quotes.
- `#why`: when `cycles >= 1`, `` `Based on your last ${cycles} cycle${cycles === 1 ? "" : "s"}, average ${length} days.` ``; when `cycles` is 0, `"Using a 28-day guess until you log more cycles."`
- The card always describes today, not the day selected in the calendar.
- Style: a `--card` background, 18px radius as on `section.card`, a serif title, sans lines, and `#why` at 12px in `--ink-soft`. It sits between `.next` and the primary button.

- [ ] **Step 1: Write the failing tests**

```js
test("phase card hidden until a period is logged", async () => {
  await page.goto(url);
  assert.equal(await page.isHidden("#phase"), true);
});
test("phase card shows song, dish, note and why", async () => {
  await page.goto(url);
  await page.click('#cal [data-d="2026-12-06"]'); await page.click("#markDay"); // today 2026-12-19 → ovulation, day 14
  assert.equal(await page.textContent("#phaseTitle"), "Ovulation · day 14");
  assert.match(await page.textContent("#song"), /^♪ .+ · .+/);
  assert.ok((await page.textContent("#dish")).trim());
  assert.ok((await page.textContent("#fromYou")).trim());
  assert.equal(await page.textContent("#why"), "Using a 28-day guess until you log more cycles.");
});
test("card moves to the next day's pick after midnight", async () => {
  await page.goto(url);
  await page.click('#cal [data-d="2026-12-06"]'); await page.click("#markDay");
  const before = await page.textContent("#song");
  await page.clock.setFixedTime(new Date(2026, 11, 20, 9, 0));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.notEqual(await page.textContent("#song"), before);
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `node --test tests/ui.test.mjs`
Expected: FAIL, because the `#phase` selector is not found.

- [ ] **Step 3: Add the markup, CSS and `renderPhase(t)` to `index.html`. Import `PHASES` from `./phases.js`. Update `sw.js` as in Global Constraints.**

- [ ] **Step 4: Run all tests and confirm they pass**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Look at the rendered page at iPhone 13 size and check the card sits cleanly between the next-period line and the button, with no overflow**

- [ ] **Step 6: Commit**

```bash
git add index.html sw.js tests/ui.test.mjs
git commit -m "feat: phase card under the ring"
```

---

### Task 4: New chips and "My recipes"

**Files:**
- Modify: `cycle.js` (`emptyState` line 54, `parseBackup` lines 84-94, new exports)
- Modify: `index.html` (`MOODS` line 136; new section after the calendar card; new handlers)
- Test: `tests/cycle.test.mjs`, `tests/ui.test.mjs`

**Interfaces:**
- Produces:
  - `emptyState()` now includes `recipes: []`.
  - `addRecipe(s, text: string) -> state`: trims the text and returns `s` unchanged when it is empty; otherwise appends it.
  - `removeRecipe(s, index: number) -> state`
  - `parseBackup`: a missing `recipes` key gives `[]`. If present, it must be an array of strings, otherwise throw "Not a backup from this app". The output includes `recipes`.
- `MOODS` becomes `["Happy", "Calm", "Tired", "Cramps", "Moody", "Headache", "Sang today", "Cooked"]`.
- Markup ids: `#recipes` (a `section.card` with `<h2>My recipes</h2>`), `#recipeList` (`<ul>`), `#recipeInput` (`<input maxlength="120" aria-label="New recipe">`), `#addRecipe` (button "Add"). Each `<li>` holds a `<span>` whose text is set with `textContent`, and a remove button with `aria-label="Remove <text>"`. Pressing Enter in the input also adds the recipe.

- [ ] **Step 1: Write the failing logic tests**

```js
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
```

- [ ] **Step 2: Write the failing UI tests**

```js
test("new chips exist and toggle", async () => {
  await page.goto(url);
  await page.click('.chip:text-is("Sang today")');
  assert.equal(await page.getAttribute('.chip:text-is("Sang today")', "aria-pressed"), "true");
  assert.ok(await page.isVisible('.chip:text-is("Cooked")'));
});
test("a recipe is added, shown literally, and survives reload", async () => {
  await page.goto(url);
  await page.fill("#recipeInput", "<b>Shrimp</b> & okra");
  await page.press("#recipeInput", "Enter");
  await page.reload();
  assert.equal(await page.textContent("#recipeList li span"), "<b>Shrimp</b> & okra");
  await page.click('#recipeList button[aria-label^="Remove"]');
  assert.equal(await page.locator("#recipeList li").count(), 0);
});
test("saved data without recipes still loads", async () => {
  const raw = JSON.stringify({ v: 1, days: ["2026-12-06"], open: null, notes: {}, hintSeen: true });
  await page.addInitScript((r) => localStorage.setItem("rona-cycle-v1", r), raw);
  await page.goto(url);
  assert.equal(await page.textContent("#day"), "14");
  assert.equal(await page.locator("#recipeList li").count(), 0);
});
```

- [ ] **Step 3: Run them and confirm they fail**

Run: `npm test`
Expected: FAIL with `c.addRecipe is not a function` and `#recipeInput` not found.

- [ ] **Step 4: Implement the `cycle.js` changes, then the `index.html` changes**

`load()` already runs saved data through `parseBackup`, so old data gets `recipes: []` with no extra code. Build the list items with `createElement` and `textContent`, not an HTML string.

- [ ] **Step 5: Run all tests and confirm they pass**

Run: `npm test`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add cycle.js index.html tests/cycle.test.mjs tests/ui.test.mjs
git commit -m "feat: sang and cooked chips, my recipes list"
```
