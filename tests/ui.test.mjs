import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import * as c from "../cycle.js";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

let server, url, browser, context, page, LOCK;

// Every test starts with passcode 1234 set; open() and reopen() type it.
const typeCode = async (p, code) => { for (const k of code) await p.click(`#keypad [data-k="${k}"]`); };
const hint = (p, text) => p.waitForFunction((t) => document.getElementById("lockHint").textContent === t, text);
const open = async () => { await page.goto(url); await typeCode(page, "1234"); await page.waitForSelector("#app", { state: "visible" }); };
const reopen = async () => { await page.reload(); await typeCode(page, "1234"); await page.waitForSelector("#app", { state: "visible" }); };

before(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const file = join(root, normalize(path === "/" ? "/index.html" : path));
    try { res.writeHead(200, { "content-type": types[extname(file)] || "text/plain" }).end(await readFile(file)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
  LOCK = JSON.stringify(await c.makeLock("1234"));
});
after(async () => { await browser.close(); server.close(); });

beforeEach(async () => {
  context = await browser.newContext({ ...devices["iPhone 13"] });
  page = await context.newPage();
  page.setDefaultTimeout(3000);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0));
  await page.addInitScript((l) => { if (!localStorage.getItem("rona-lock-v1")) localStorage.setItem("rona-lock-v1", l); }, LOCK);
});
afterEach(async () => { await context.close(); });

test("first open shows greeting and empty state", async () => {
  await open();
  assert.equal(await page.textContent("#greeting"), "Good evening, Rona");
  assert.equal(await page.textContent("#message"), "How are you, babes?");
  assert.equal(await page.textContent("#next"), "Tap below when your period starts");
  assert.doesNotMatch(await page.textContent("body"), /NaN|Day 0|undefined/);
});

test("logging a period updates ring and survives reload", async () => {
  await open();
  await page.click("#start");
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.textContent("#start"), "My period ended today");
  await reopen();
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.textContent("#next"), "Next one in about 28 days");
});

test("tapping a past day and marking it as a period day", async () => {
  await open();
  await page.click('#cal [data-d="2026-12-06"]');
  assert.equal(await page.textContent("#noteTitle"), "Sunday, December 6");
  await page.click("#markDay");
  assert.equal(await page.getAttribute('#cal [data-d="2026-12-06"]', "class").then((c) => c.includes("period")), true);
  assert.equal(await page.textContent("#day"), "14");
  assert.equal(await page.isVisible("#markDay"), true);
  await page.click('#cal [data-d="2026-12-25"]');
  assert.equal(await page.isVisible("#markDay"), false);
});

test("month navigation", async () => {
  await open();
  assert.equal(await page.textContent("#monthTitle"), "December 2026");
  await page.click("#nextMonth");
  assert.equal(await page.textContent("#monthTitle"), "January 2027");
});

test("notes and moods are saved", async () => {
  await open();
  await page.click('#chips button:text("Cramps")');
  await page.fill("#text", "Tea helped");
  await reopen();
  assert.equal(await page.getAttribute('#chips button:text("Cramps")', "aria-pressed"), "true");
  assert.equal(await page.inputValue("#text"), "Tea helped");
});

test("storage failure shows message, no crash", async () => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; });
  await open();
  await page.click("#start");
  assert.equal(await page.isVisible("#saveError"), true);
  assert.equal(await page.textContent("#day"), "1");
});




test("works offline after first visit", async () => {
  await open();
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 });
  await context.setOffline(true);
  await reopen();
  assert.equal(await page.textContent("#message"), "How are you, babes?");
  assert.equal(await page.textContent("#next"), "Tap below when your period starts");
});

test("installable: manifest is linked and valid", async () => {
  await open();
  const href = await page.getAttribute('link[rel="manifest"]', "href");
  const m = await (await fetch(new URL(href, url))).json();
  assert.equal(m.name, "For Rona");
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "512x512"));
});

test("an app left open overnight catches up when shown again", async () => {
  await page.clock.setFixedTime(new Date(2026, 11, 14, 9, 0));
  await open();
  await page.click("#start");
  await page.clock.setFixedTime(new Date(2026, 11, 17, 9, 0));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await page.textContent("#day"), "4");
  assert.equal(await page.textContent("#noteTitle"), "How are you today?");
  assert.match(await page.getAttribute('#cal [data-d="2026-12-16"]', "class"), /period/);
});

test("unreadable saved data is kept aside, not erased", async () => {
  const raw = '{"v":2,"days":["2026-12-06"],"cycles":[]}';
  await page.addInitScript((r) => { if (!localStorage.getItem("rona-cycle-v1-bad")) localStorage.setItem("rona-cycle-v1", r); }, raw);
  await page.goto(url);
  assert.equal(await page.evaluate(() => localStorage.getItem("rona-cycle-v1-bad")), raw);
});

test("first open asks to set a passcode, then it unlocks with it", async () => {
  const fresh = await context.newPage(); // no seeded passcode
  await fresh.goto(url);
  assert.equal(await fresh.textContent("#lockHint"), "Set a passcode");
  assert.equal(await fresh.isHidden("#app"), true);
  await typeCode(fresh, "1357");
  await hint(fresh, "Type it again");
  await typeCode(fresh, "1357");
  await fresh.waitForSelector("#app", { state: "visible" });
  await fresh.reload();
  assert.equal(await fresh.textContent("#lockHint"), "Enter your passcode");
  assert.ok(!(await fresh.evaluate(() => localStorage.getItem("rona-lock-v1"))).includes("1357"));
});
test("mismatched confirm starts over", async () => {
  const fresh = await context.newPage();
  await fresh.goto(url);
  await typeCode(fresh, "1357");
  await hint(fresh, "Type it again");
  await typeCode(fresh, "2468");
  await hint(fresh, "Codes didn't match. Set a passcode");
  assert.equal(await fresh.isHidden("#app"), true);
});
test("wrong code says try again, right code unlocks", async () => {
  await page.goto(url);
  assert.equal(await page.textContent("#lockHint"), "Enter your passcode");
  await typeCode(page, "9999");
  await hint(page, "Try again (4 tries left)");
  assert.match(await page.getAttribute("#dots", "class"), /shake/);
  assert.equal(await page.isHidden("#app"), true);
  await typeCode(page, "1234");
  await page.waitForSelector("#app", { state: "visible" });
});
test("delete removes the last digit", async () => {
  await page.goto(url);
  await typeCode(page, "12");
  await page.click("#del");
  assert.equal(await page.locator("#dots i.on").count(), 1);
});
test("locked tracker is inert", async () => {
  await page.goto(url);
  assert.notEqual(await page.getAttribute("#app", "inert"), null);
  await typeCode(page, "1234");
  await page.waitForSelector("#app", { state: "visible" });
  assert.equal(await page.getAttribute("#app", "inert"), null);
});
test("if storage can't save the code she is let in", async () => {
  const fresh = await context.newPage();
  await fresh.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; });
  await fresh.goto(url);
  await typeCode(fresh, "1357");
  await hint(fresh, "Type it again");
  await typeCode(fresh, "1357");
  await fresh.waitForSelector("#app", { state: "visible" });
  assert.equal(await fresh.isVisible("#saveError"), true);
});

const tryCode = async (code) => { await typeCode(page, code); await page.waitForFunction(() => !document.querySelector("#dots i.on")); };
test("five wrong tries make her wait, even after reload", async () => {
  await page.goto(url);
  for (let i = 0; i < 5; i++) await tryCode("9999");
  await hint(page, "Too many tries. Wait 30 seconds.");
  await page.reload();
  await tryCode("1234");
  assert.match(await page.textContent("#lockHint"), /Wait \d+ seconds/);
  assert.equal(await page.isHidden("#app"), true);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0, 31));
  await typeCode(page, "1234");
  await page.waitForSelector("#app", { state: "visible" });
});
const seedPeriod = () => page.addInitScript(() => localStorage.setItem("rona-cycle-v1",
  JSON.stringify({ v: 1, days: ["2026-12-06"], open: null, notes: {}, hintSeen: true })));
test("relocks after more than a minute away, not before", async () => {
  await open();
  const setHidden = (h) => page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { get: () => h, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, h);
  await setHidden(true);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0, 30));
  await setHidden(false);
  assert.equal(await page.isVisible("#app"), true);
  await setHidden(true);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 2, 0));
  await setHidden(false);
  assert.equal(await page.textContent("#lockHint"), "Enter your passcode");
  assert.equal(await page.isHidden("#app"), true);
});
test("tracker is covered as soon as she leaves, for the app switcher", async () => {
  await open();
  const setHidden = (h) => page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { get: () => h, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, h);
  await setHidden(true);
  assert.equal(await page.isVisible("#greeting"), false);
  await setHidden(false); // back within a minute: no code needed
  assert.equal(await page.isVisible("#greeting"), true);
});
test("unlocking fades the lock screen away", async () => {
  await page.goto(url);
  await typeCode(page, "1234");
  await page.waitForSelector("#lock.leaving");
  assert.match(await page.getAttribute("#app", "class"), /entering/);
  await page.waitForSelector("#lock", { state: "hidden" });
  await page.click("#start"); // tracker usable once it's gone
});
test("no unlock animation with reduced motion", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  await typeCode(page, "1234");
  await page.waitForSelector("#app", { state: "visible" });
  assert.equal(await page.isHidden("#lock"), true);
  assert.doesNotMatch(await page.getAttribute("#lock", "class") ?? "", /leaving/);
});
test("no backup, restore or forgot controls", async () => {
  await page.goto(url);
  for (const id of ["#export", "#import", "#importFile", "#forgot"]) assert.equal(await page.locator(id).count(), 0, id);
  assert.equal(await page.locator("#keypad > *").count(), 12); // grid keeps its shape
});
test("cycle history card", async () => {
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, open: null, notes: {}, hintSeen: true,
    days: ["2026-10-14", "2026-10-15", "2026-11-11", "2026-11-12", "2026-11-13", "2026-12-06", "2026-12-07"] })));
  await open();
  assert.equal(await page.textContent("#historyStats"), "Average 27 days · shortest 25 · longest 28");
  const rows = await page.locator("#historyList li").allTextContents();
  assert.deepEqual(rows.map((r) => r.replace(/\s+/g, " ").trim()), [
    "Dec 6 now · period 2 days", "Nov 11 25 days · period 3 days", "Oct 14 28 days · period 2 days"]);
});
test("cycle history hidden with nothing logged, hint with one period", async () => {
  await open();
  assert.equal(await page.isHidden("#history"), true);
  await page.click("#start");
  assert.equal(await page.isVisible("#history"), true);
  assert.equal(await page.textContent("#historyStats"), "Log your next period to see your average.");
});
test("dark mode follows the phone", async () => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open();
  const css = (sel, prop) => page.$eval(sel, (e, p) => getComputedStyle(e)[p], prop);
  assert.equal(await css("body", "backgroundColor"), "rgb(30, 22, 40)");
  assert.equal(await css("#greeting", "color"), "rgb(243, 236, 224)");
  assert.equal(await css("#start", "color"), "rgb(30, 22, 40)"); // dark text on light violet
  assert.equal(await css("#text", "backgroundColor"), "rgb(37, 28, 49)");
  assert.equal(await page.$eval('meta[name="theme-color"][media*="dark"]', (m) => m.content), "#1E1628");
});
test("light mode unchanged", async () => {
  await page.emulateMedia({ colorScheme: "light" });
  await open();
  assert.equal(await page.$eval("body", (e) => getComputedStyle(e).backgroundColor), "rgb(251, 247, 238)");
  assert.equal(await page.$eval("#start", (e) => getComputedStyle(e).color), "rgb(255, 255, 255)");
});
test("next period shows as a range", async () => {
  await open();
  await page.click("#start"); // today 2026-12-19, expected 2027-01-16 ±2
  assert.equal(await page.textContent("#nextDate"), "around Jan 14–18");
});
test("inside the range it could start any day", async () => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 9, 0));
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, days: ["2026-11-01"], open: null, notes: {}, hintSeen: true })));
  await open();
  assert.equal(await page.textContent("#next"), "Could start any day now");
  assert.equal(await page.textContent("#nextDate"), "around Nov 27 – Dec 1");
});
test("patterns show in the cycles card", async () => {
  await page.addInitScript(() => {
    const n = (m) => ({ moods: [m], text: "" });
    localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, open: null, hintSeen: true,
      days: ["2026-10-01", "2026-10-02", "2026-10-29", "2026-10-30", "2026-11-26", "2026-11-27"],
      notes: { "2026-10-01": n("Cramps"), "2026-10-29": n("Cramps"), "2026-11-26": n("Cramps") } }));
  });
  await open();
  assert.deepEqual(await page.locator("#patterns li").allTextContents(), ["Cramps usually on day 1"]);
});
test("no patterns list until there is one", async () => {
  await open();
  await page.click("#start");
  assert.equal(await page.isHidden("#patterns"), true);
});
test("each wrong try says how many are left", async () => {
  await page.goto(url);
  for (const left of ["4 tries left", "3 tries left", "2 tries left", "1 try left"]) {
    await tryCode("9999");
    await hint(page, `Try again (${left})`);
  }
});
test("the wait shows on reload and clears itself when it ends", async () => {
  await page.goto(url);
  for (let i = 0; i < 5; i++) await tryCode("9999");
  await page.reload();
  assert.equal(await page.textContent("#lockHint"), "Too many tries. Wait 30 seconds.");
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0, 31));
  await hint(page, "Enter your passcode");
});
test("dots say how many digits are entered", async () => {
  await page.goto(url);
  await typeCode(page, "12");
  assert.equal(await page.getAttribute("#dots", "aria-label"), "2 of 4 digits entered");
});
test("relocking moves focus to the keypad", async () => {
  await open();
  await page.focus("#start");
  await page.evaluate(() => {
    const set = (h) => { Object.defineProperty(document, "hidden", { get: () => h, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
    set(true);
  });
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 2, 0));
  await page.evaluate(() => { Object.defineProperty(document, "hidden", { get: () => false, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  assert.equal(await page.evaluate(() => document.getElementById("lock").contains(document.activeElement)), true);
});
test("ctrl or cmd with a digit is not typed into the passcode", async () => {
  await page.goto(url);
  await page.keyboard.press("Control+1");
  await page.keyboard.press("Meta+2");
  assert.equal(await page.locator("#dots i.on").count(), 0);
});
test("notes list shows written notes and opens the day when tapped", async () => {
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, days: ["2026-12-06"], open: null, hintSeen: true,
    notes: { "2026-11-02": { moods: ["Tired"], text: "Long day" }, "2026-12-10": { moods: ["Calm", "Happy"], text: "<b>Great</b> walk" } } })));
  await open();
  const rows = await page.locator("#notesList li").allTextContents();
  assert.deepEqual(rows.map((r) => r.replace(/\s+/g, " ").trim()),
    ["Thu, Dec 10 Calm · Happy <b>Great</b> walk", "Mon, Nov 2 Tired Long day"]);
  await page.click("#notesList li:nth-child(2) button");
  assert.equal(await page.textContent("#noteTitle"), "Monday, November 2");
  assert.equal(await page.inputValue("#text"), "Long day");
  assert.equal(await page.textContent("#monthTitle"), "November 2026");
});
test("notes list hidden with no written notes, appears as she writes", async () => {
  await open();
  assert.equal(await page.isHidden("#notes"), true);
  await page.fill("#text", "Hello");
  assert.equal(await page.isVisible("#notes"), true);
});
const visibility = (h) => page.evaluate((h) => {
  Object.defineProperty(document, "hidden", { get: () => h, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}, h);
test("coming back to the app never writes one day's note into another", async () => {
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, days: [], open: null, hintSeen: true,
    notes: { "2026-12-19": { moods: [], text: "today words" }, "2026-12-03": { moods: [], text: "old day" } } })));
  await open();
  await page.click('#cal [data-d="2026-12-03"]');
  await page.focus("#text");
  await visibility(true); await visibility(false); // a quick app switch
  assert.equal(await page.textContent("#noteTitle"), "Thursday, December 3");
  await page.press("#text", "End"); await page.keyboard.type("!");
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("rona-cycle-v1")).notes);
  assert.equal(notes["2026-12-19"].text, "today words");
  assert.equal(notes["2026-12-03"].text, "old day!");
});
test("tapping a day or chip keeps focus on it", async () => {
  await open();
  await page.click('#cal [data-d="2026-12-10"]');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.d), "2026-12-10");
  await page.click('.chip:text-is("Calm")');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Calm");
});
test("tapping a note moves focus to that day", async () => {
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1", JSON.stringify({ v: 1, days: [], open: null, hintSeen: true,
    notes: { "2026-12-03": { moods: [], text: "old day" } } })));
  await open();
  await page.click("#notesList button");
  assert.equal(await page.evaluate(() => document.activeElement.id), "noteTitle");
});
test("typing a note doesn't make the next-period line re-announce", async () => {
  await open();
  await page.click("#start");
  await page.evaluate(() => { window.__m = 0; new MutationObserver((r) => (window.__m += r.length)).observe(document.querySelector(".next"), { subtree: true, childList: true, characterData: true }); });
  await page.focus("#text"); await page.keyboard.type("abc");
  assert.equal(await page.evaluate(() => window.__m), 0);
});
test("note box is 16px so iPhone doesn't zoom", async () => {
  await open();
  assert.equal(await page.$eval("#text", (e) => getComputedStyle(e).fontSize), "16px");
});
test("asks the browser to keep her data", async () => {
  await page.addInitScript(() => { window.__persist = 0; Object.defineProperty(navigator, "storage", { value: { persist: async () => { window.__persist++; return true; } } }); });
  await page.goto(url);
  assert.equal(await page.evaluate(() => window.__persist), 1);
});
test("today is announced as today; focus lands on the greeting after unlocking", async () => {
  await open();
  assert.equal(await page.getAttribute('#cal [data-d="2026-12-19"]', "aria-current"), "date");
  await page.waitForSelector("#lock", { state: "hidden" });
  assert.equal(await page.evaluate(() => document.activeElement.id), "greeting");
});
test("she can add her own chip and use it", async () => {
  await open();
  await page.click("#addChip");
  await page.fill("#chipInput", "Bloated");
  await page.press("#chipInput", "Enter");
  await page.click('#chips [data-m="Bloated"]');
  assert.equal(await page.getAttribute('#chips [data-m="Bloated"]', "aria-pressed"), "true");
  await reopen();
  assert.equal(await page.getAttribute('#chips [data-m="Bloated"]', "aria-pressed"), "true");
});
test("her chip text is shown literally", async () => {
  await open();
  await page.click("#addChip");
  await page.fill("#chipInput", '<b>"x"</b>');
  await page.press("#chipInput", "Enter");
  assert.equal(await page.locator('#chips .chip:text-is("<b>\\"x\\"</b>")').count(), 1);
});
test("edit removes only her own chips", async () => {
  await open();
  await page.click("#addChip"); await page.fill("#chipInput", "Bloated"); await page.press("#chipInput", "Enter");
  await page.click("#editChips");
  await page.click('#chips [data-m="Bloated"]');
  assert.equal(await page.locator('#chips [data-m="Bloated"]').count(), 0);
  await page.click('#chips [data-m="Calm"]'); // built-in: still a normal toggle
  assert.equal(await page.getAttribute('#chips [data-m="Calm"]', "aria-pressed"), "true");
});
test("flow buttons show on period days and mark the calendar", async () => {
  await open();
  assert.equal(await page.isHidden("#flow"), true);
  await page.click("#start");
  await page.click('#flow [data-f="heavy"]');
  assert.equal(await page.getAttribute('#flow [data-f="heavy"]', "aria-pressed"), "true");
  assert.equal(await page.locator('#cal [data-d="2026-12-19"] .fl i').count(), 3);
  assert.match(await page.getAttribute('#cal [data-d="2026-12-19"]', "aria-label"), /heavy flow/);
  await page.click('#flow [data-f="heavy"]'); // tap again to clear
  assert.equal(await page.locator('#cal [data-d="2026-12-19"] .fl').count(), 0);
});
test("change passcode: current code, then the new one twice", async () => {
  await open();
  await page.click("#changeCode");
  await hint(page, "Enter your current passcode");
  await typeCode(page, "1234");
  await hint(page, "Set a new passcode");
  await typeCode(page, "5678"); await hint(page, "Type it again"); await typeCode(page, "5678");
  await page.waitForSelector("#app", { state: "visible" });
  await page.reload();
  await typeCode(page, "5678");
  await page.waitForSelector("#app", { state: "visible" });
});
test("change passcode: wrong current code counts as a wrong try; cancel goes back", async () => {
  await open();
  await page.click("#changeCode");
  await typeCode(page, "9999");
  await hint(page, "Try again (4 tries left)");
  await page.click("#cancel");
  await page.waitForSelector("#app", { state: "visible" });
  await page.reload(); await typeCode(page, "1234"); // old code still works
  await page.waitForSelector("#app", { state: "visible" });
});
test("no cancel on the normal lock screen", async () => {
  await page.goto(url);
  assert.equal(await page.isVisible("#cancel"), false);
});
test("leaving mid-change for over a minute locks again", async () => {
  await open();
  await page.click("#changeCode");
  await typeCode(page, "1234");
  await hint(page, "Set a new passcode");
  await visibility(true);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 2, 0));
  await visibility(false);
  assert.equal(await page.textContent("#lockHint"), "Enter your passcode");
});
test("flow alone doesn't show the 'has note' dot", async () => {
  await open();
  await page.click("#start");
  await page.click('#flow [data-f="light"]');
  assert.doesNotMatch(await page.getAttribute('#cal [data-d="2026-12-19"]', "class"), /\bnote\b/);
});
