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

test("bad import keeps data and shows why", async () => {
  await open();
  await page.click("#start");
  await page.setInputFiles("#importFile", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("hello") });
  assert.match(await page.textContent("#importError"), /Not a backup/);
  assert.equal(await page.textContent("#day"), "1");
});

test("good import replaces data after confirm", async () => {
  await open();
  page.on("dialog", (d) => d.accept());
  const backup = { v: 1, days: ["2026-12-06", "2026-12-07"], open: null, notes: {}, hintSeen: true };
  await page.setInputFiles("#importFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForFunction(() => document.querySelector("#day").textContent === "14");
});

test("export downloads a dated backup", async () => {
  await open();
  await page.click("#start");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
  assert.equal(dl.suggestedFilename(), "rona-cycle-2026-12-19.json");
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
  await hint(page, "Try again");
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
test("forgot erases everything after confirm", async () => {
  await seedPeriod();
  await page.goto(url);
  page.once("dialog", (d) => d.accept());
  await page.click("#forgot");
  await hint(page, "Set a passcode");
  assert.equal(await page.isVisible("#forgot"), false);
  await typeCode(page, "1357"); await hint(page, "Type it again"); await typeCode(page, "1357");
  await page.waitForSelector("#app", { state: "visible" });
  assert.equal(await page.textContent("#day"), "Hello");
});
test("forgot does nothing if she cancels", async () => {
  await seedPeriod();
  await page.goto(url);
  page.once("dialog", (d) => d.dismiss());
  await page.click("#forgot");
  assert.equal(await page.textContent("#lockHint"), "Enter your passcode");
  await typeCode(page, "1234");
  await page.waitForSelector("#app", { state: "visible" });
  assert.equal(await page.textContent("#day"), "14");
});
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
test("forgot also erases data that was set aside", async () => {
  await page.addInitScript(() => localStorage.setItem("rona-cycle-v1-bad", "old"));
  await page.goto(url);
  page.once("dialog", (d) => d.accept());
  await page.click("#forgot");
  await hint(page, "Set a passcode");
  assert.equal(await page.evaluate(() => localStorage.getItem("rona-cycle-v1-bad")), null);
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
