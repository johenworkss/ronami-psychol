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
    if (last && diffDays(last.end, d) === 1) last.end = d;
    else if (!last || d !== last.end) out.push({ start: d, end: d });
  }
  return out;
}

export const starts = (days) => runs(days).map((r) => r.start);

export function cycleLength(days) {
  const s = starts(days);
  const gaps = s.slice(1).map((d, i) => diffDays(s[i], d)).filter((g) => g >= 15 && g <= 60).slice(-6);
  return gaps.length ? avg(gaps) : 28;
}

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
  return { day: diffDays(last, today) + 1, length, nextStart, daysUntil, late: daysUntil < 0,
    fertileFrom: addDays(ovulation, -5), fertileTo: ovulation };
}

export const greeting = (hour) =>
  hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
