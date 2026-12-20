// Pure cycle logic for Rona's tracker. Dates are local-calendar "YYYY-MM-DD" strings.

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, "0");
const toUTC = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const avg = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

export const localISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * DAY);
export const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);

export function runs(days) {
  const out = [];
  for (const d of [...days].sort()) {
    const last = out.at(-1);
    // Up to 2 unmarked days inside a period (forgotten, or untapped by mistake) don't split it.
    if (last && diffDays(last.end, d) <= 3) { if (d > last.end) last.end = d; }
    else out.push({ start: d, end: d });
  }
  return out;
}

export const starts = (days) => runs(days).map((r) => r.start);

// Recent cycle lengths, skipping gaps outside 15-60 days (usually a missed log).
function recentGaps(days) {
  const s = starts(days);
  return s.slice(1).map((d, i) => diffDays(s[i], d)).filter((g) => g >= 15 && g <= 60).slice(-6);
}

export function cycleLength(days) {
  const gaps = recentGaps(days);
  return gaps.length ? avg(gaps) : 28;
}

// Every cycle, newest first. The current one has no length yet. Stats skip gaps outside 15-60 days
// (usually a missed log); the average is the same one the prediction uses.
export function history(days) {
  const r = runs(days);
  const cycles = r.map((x, i) => ({ start: x.start, length: r[i + 1] ? diffDays(x.start, r[i + 1].start) : null,
    period: diffDays(x.start, x.end) + 1 })).reverse();
  const valid = cycles.map((x) => x.length).filter((g) => g >= 15 && g <= 60);
  return valid.length
    ? { cycles, average: cycleLength(days), shortest: Math.min(...valid), longest: Math.max(...valid) }
    : { cycles, average: null, shortest: null, longest: null };
}

// What her chips tend to line up with: a cycle day ("Cramps usually on days 1–2") or the days before
// her next period ("Headache usually 2–3 days before your period"). Needs 3 times across 2 cycles,
// and the usual days must fit within 5 days: anything wider says nothing useful.
export function patterns(s) {
  const st = starts(s.days), seen = {};
  for (const [iso, n] of Object.entries(s.notes)) {
    const i = st.findLastIndex((d) => d <= iso);
    if (i < 0 || diffDays(st[i], iso) >= 60) continue;
    for (const m of n.moods)
      (seen[m] ??= []).push({ cycle: i, day: diffDays(st[i], iso) + 1, before: st[i + 1] ? diffDays(iso, st[i + 1]) : null });
  }
  const middle = (xs) => { const v = [...xs].sort((a, b) => a - b), k = v.length - 1; return [v[Math.floor(k * .25)], v[Math.ceil(k * .75)]]; };
  const span = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
  return Object.entries(seen)
    .filter(([, xs]) => xs.length >= 3 && new Set(xs.map((x) => x.cycle)).size >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([m, xs]) => {
      const days = middle(xs.map((x) => x.day));
      if (xs.every((x) => x.before !== null)) {
        const before = middle(xs.map((x) => x.before));
        if (before[1] <= 7 && before[1] - before[0] <= days[1] - days[0])
          return { width: before[1] - before[0] + 1, text: `${m} usually ${span(before)} day${before[1] === 1 ? "" : "s"} before your period` };
      }
      return { width: days[1] - days[0] + 1, text: `${m} usually on day${days[0] === days[1] ? "" : "s"} ${span(days)}` };
    })
    .filter((p) => p.width <= 5)
    .slice(0, 3)
    .map((p) => p.text);
}

// Days she wrote something on, newest first. Chips alone don't count as a note.
export const notesList = (notes) => Object.entries(notes)
  .filter(([, n]) => n.text.trim())
  .sort(([a], [b]) => (a < b ? 1 : -1))
  .map(([date, n]) => ({ date, moods: n.moods, text: n.text }));

export function periodLength(days) {
  const r = runs(days);
  return r.length ? avg(r.map((x) => diffDays(x.start, x.end) + 1)) : 5;
}

export function predict(days, today) {
  const s = starts(days);
  if (!s.length) return null;
  const last = s.at(-1), length = cycleLength(days);
  const nextStart = addDays(last, length), daysUntil = diffDays(today, nextStart);
  const ovulation = addDays(nextStart, -14);
  // Range: half her shortest-to-longest spread, 1 to 5 days each side; 2 until there are two cycles to compare.
  const g = recentGaps(days);
  const spread = g.length < 2 ? 2 : Math.min(5, Math.max(1, Math.round((Math.max(...g) - Math.min(...g)) / 2)));
  const nextTo = addDays(nextStart, spread);
  return { day: diffDays(last, today) + 1, length, nextStart, daysUntil, late: today > nextTo,
    fertileFrom: addDays(ovulation, -5), fertileTo: ovulation, nextFrom: addDays(nextStart, -spread), nextTo };
}

export const greeting = (hour) =>
  hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";

// State changes. All return a new state and never mutate the input.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const clean = (days) => [...new Set(days)].sort();
const span = (from, to) => Array.from({ length: diffDays(from, to) + 1 }, (_, i) => addDays(from, i));

export const MOODS = ["Happy", "Calm", "Tired", "Cramps", "Moody", "Headache"];
export const FLOWS = ["light", "medium", "heavy"];

export const emptyState = () => ({ v: 1, days: [], open: null, notes: {}, chips: [], hintSeen: false });

// Her own chip words, next to the built-in ones.
export function addChip(s, name) {
  const t = name.trim().slice(0, 20), all = [...MOODS, ...s.chips].map((x) => x.toLowerCase());
  return !t || s.chips.length >= 10 || all.includes(t.toLowerCase()) ? s : { ...s, chips: [...s.chips, t] };
}
export const removeChip = (s, name) => ({ ...s, chips: s.chips.filter((x) => x !== name) });

export const startPeriod = (s, today) => ({ ...s, days: clean([...s.days, today]), open: today });

export const endPeriod = (s, today) =>
  s.open ? { ...s, days: clean([...s.days, ...span(s.open, today)]), open: null } : s;

export function settle(s, today) {
  if (!s.open || s.open > today) return s;
  if (diffDays(s.open, today) < 10) return { ...s, days: clean([...s.days, ...span(s.open, today)]) };
  const closed = s.days.filter((d) => d < s.open);
  const end = addDays(s.open, periodLength(closed) - 1);
  return { ...s, days: clean([...closed, ...span(s.open, end)]), open: null };
}

export function toggleDay(s, iso, today) {
  if (iso > today) return s;
  if (s.open && iso >= s.open && s.days.includes(iso)) // cut the running period here
    return { ...s, days: s.days.filter((d) => d < iso), open: null };
  const days = s.days.includes(iso) ? s.days.filter((d) => d !== iso) : clean([...s.days, iso]);
  return { ...s, days };
}

// Changes part of a day's note (moods, text and/or flow), keeping the rest.
export function setNote(s, iso, patch) {
  const notes = { ...s.notes }, n = { moods: [], text: "", ...notes[iso], ...patch };
  n.moods = [...n.moods];
  if (!n.flow) delete n.flow;
  if (n.moods.length || n.text.trim() || n.flow) notes[iso] = n;
  else delete notes[iso];
  return { ...s, notes };
}

export function parseBackup(text) {
  const bad = () => { throw new Error("Not a backup from this app"); };
  let x;
  try { x = JSON.parse(text); } catch { bad(); }
  if (!x || x.v !== 1 || !Array.isArray(x.days) || !x.days.every((d) => typeof d === "string" && ISO.test(d))) bad();
  if (!x.notes || typeof x.notes !== "object" || Array.isArray(x.notes)) bad();
  if (x.open !== null && !(typeof x.open === "string" && ISO.test(x.open))) bad();
  for (const [k, n] of Object.entries(x.notes))
    if (!ISO.test(k) || !n || !Array.isArray(n.moods) || typeof n.text !== "string") bad();
  // Newer, optional fields: an odd value is dropped, never a reason to set her data aside.
  for (const n of Object.values(x.notes)) if (n.flow !== undefined && !FLOWS.includes(n.flow)) delete n.flow;
  const chips = Array.isArray(x.chips) ? [...new Set(x.chips.filter((c) => typeof c === "string" && c.trim()))].slice(0, 10) : [];
  return { v: 1, days: clean(x.days), open: x.open, notes: x.notes, chips, hintSeen: !!x.hintSeen };
}

// Passcode lock. A privacy screen, not encryption: only a salted hash is stored.
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const hashCode = async (salt, code) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${code}`)));

export async function makeLock(code) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { v: 1, salt, hash: await hashCode(salt, code), fails: 0, until: 0 };
}

export const checkCode = async (lock, code) => (await hashCode(lock.salt, code)) === lock.hash;

export function parseLock(raw) {
  try {
    const l = JSON.parse(raw);
    return l && l.v === 1 && typeof l.salt === "string" && typeof l.hash === "string"
      && Number.isFinite(l.fails) && Number.isFinite(l.until) ? l : null;
  } catch { return null; }
}

export const afterWrong = (l, now) =>
  l.fails + 1 >= 5 ? { ...l, fails: 0, until: now + 30000 } : { ...l, fails: l.fails + 1 };

// Capped at 30 s, so a phone clock set backward can't stretch the wait.
export const waitLeft = (l, now) => Math.min(30000, Math.max(0, l.until - now));
