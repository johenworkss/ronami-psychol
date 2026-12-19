import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

let server, url, browser, context, page;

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
});
after(async () => { await browser.close(); server.close(); });

beforeEach(async () => {
  context = await browser.newContext({ ...devices["iPhone 13"] });
  page = await context.newPage();
  page.setDefaultTimeout(3000);
  await page.clock.setFixedTime(new Date(2026, 11, 19, 20, 0));
});
afterEach(async () => { await context.close(); });

test("first open shows greeting and empty state", async () => {
  await page.goto(url);
  assert.equal(await page.textContent("#greeting"), "Good evening, Rona");
  assert.equal(await page.textContent("#message"), "How are you, babes?");
  assert.equal(await page.textContent("#next"), "Tap below when your period starts");
  assert.doesNotMatch(await page.textContent("body"), /NaN|Day 0|undefined/);
});

test("logging a period updates ring and survives reload", async () => {
  await page.goto(url);
  await page.click("#start");
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.textContent("#start"), "My period ended today");
  await page.reload();
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.textContent("#next"), "Next one in about 28 days");
});

test("tapping a past day and marking it as a period day", async () => {
  await page.goto(url);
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
  await page.goto(url);
  assert.equal(await page.textContent("#monthTitle"), "December 2026");
  await page.click("#nextMonth");
  assert.equal(await page.textContent("#monthTitle"), "January 2027");
});

test("notes and moods are saved", async () => {
  await page.goto(url);
  await page.click('#chips button:text("Cramps")');
  await page.fill("#text", "Tea helped");
  await page.reload();
  assert.equal(await page.getAttribute('#chips button:text("Cramps")', "aria-pressed"), "true");
  assert.equal(await page.inputValue("#text"), "Tea helped");
});

test("storage failure shows message, no crash", async () => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("quota"); }; });
  await page.goto(url);
  await page.click("#start");
  assert.equal(await page.isVisible("#saveError"), true);
  assert.equal(await page.textContent("#day"), "1");
});

test("bad import keeps data and shows why", async () => {
  await page.goto(url);
  await page.click("#start");
  await page.setInputFiles("#importFile", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("hello") });
  assert.match(await page.textContent("#importError"), /Not a backup/);
  assert.equal(await page.textContent("#day"), "1");
});

test("good import replaces data after confirm", async () => {
  await page.goto(url);
  page.on("dialog", (d) => d.accept());
  const backup = { v: 1, days: ["2026-12-06", "2026-12-07"], open: null, notes: {}, hintSeen: true };
  await page.setInputFiles("#importFile", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForFunction(() => document.querySelector("#day").textContent === "14");
});

test("export downloads a dated backup", async () => {
  await page.goto(url);
  await page.click("#start");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
  assert.equal(dl.suggestedFilename(), "rona-cycle-2026-12-19.json");
});

test("works offline after first visit", async () => {
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 });
  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.textContent("#message"), "How are you, babes?");
  assert.equal(await page.textContent("#next"), "Tap below when your period starts");
});

test("installable: manifest is linked and valid", async () => {
  await page.goto(url);
  const href = await page.getAttribute('link[rel="manifest"]', "href");
  const m = await (await fetch(new URL(href, url))).json();
  assert.equal(m.name, "For Rona");
  assert.equal(m.display, "standalone");
  assert.ok(m.icons.some((i) => i.sizes === "512x512"));
});

test("an app left open overnight catches up when shown again", async () => {
  await page.clock.setFixedTime(new Date(2026, 11, 14, 9, 0));
  await page.goto(url);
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
test("a broken phases.js hides the card but the tracker still works", async () => {
  await page.route("**/phases.js", (r) => r.fulfill({ contentType: "text/javascript", body: "export const PHASES = {" }));
  await page.goto(url);
  await page.click("#start");
  assert.equal(await page.textContent("#day"), "1");
  assert.equal(await page.isHidden("#phase"), true);
});
