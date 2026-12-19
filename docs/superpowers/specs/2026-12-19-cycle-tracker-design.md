# Rona's cycle tracker — design

Date: 2026-12-19
Status: awaiting approval

## Intent

A private menstrual cycle tracker, made by her husband as a gift for Rona.
It should feel personal (a letter in violet ink on ivory paper), not like a
clinical pink health app. Success: Rona uses it each month because it is
quick, pretty, and hers.

## Goals

- Log period start (and end) with one tap.
- Show where she is in her cycle (ring: "Day X of Y") and when the next
  period is likely.
- Month calendar: period days, estimated fertile days, today, days with notes.
- Daily mood tags + short free-text note for any day.
- Back up / restore her data to a file.
- Personal greeting: "Good evening, Rona" (time-of-day aware) and his message
  "How are you, babes?".
- Works offline once installed to the home screen.

## Non-goals (for now)

Reminders/notifications, symptom charts, sharing with her husband, dark mode,
custom web fonts, accounts, multiple users.

## Anti-goals

- Her data must never leave her phone unless she exports it herself.
- Must not present fertile-day estimates as reliable for contraception.
- Must not feel clinical or generic.

## Constraints

- Hosting: Vercel, deployed from the private repo `johenworkss/ronami-psychol`
  (HTTPS needed for home-screen install and offline).
- Storage: browser `localStorage` on her phone only. No server, no analytics,
  no third-party requests.
- iPhone: must be added to the home screen; Safari tabs may wipe storage
  after ~7 days unused. Shown as a one-time hint.
- The page URL is public (shows her name and his message, never her data).

## Approaches

1. **Single HTML file, no framework, on Vercel** — chosen. Matches the
   approved mockup, nothing to install, tiny, easy to keep running for years.
2. React/Next.js on Vercel — same result, adds dependencies and a build step
   the app does not need.
3. Native iOS/Android app — store accounts and much more work for one user.

## Design (approved mockup: ivory & violet)

- Palette: paper `#FBF7EE`, card `#F2EBDD`, ink `#2E1F3D`, violet `#6B3FA0`,
  violet-deep `#4B2A75`, lavender `#C9B5E6`.
- Type: system serif (Iowan Old Style / Palatino / Georgia) for greeting,
  day number, headings; system sans for everything else.
- Calendar marks never rely on color alone: period = filled dot, fertile =
  ring, today = underline, note = small dot.
- Ring animates on open; no motion under `prefers-reduced-motion`.
- Copy is warm: "Next one in about 15 days", "Logged — take it easy today ♡".

## Rules

- Cycle length = average of her last 3–6 complete cycles; default 28 until
  she has 2 logged starts. Ignore gaps outside 15–60 days as outliers.
- Period length = average of logged periods; default 5.
- Next period = last start + cycle length.
- Fertile window (estimate) = ovulation (next start − 14) and the 5 days
  before it.
- Late period: past the predicted day, show "A few days late" instead of a
  negative countdown.
- She can tap any past day to mark/unmark it as a period day (fixes mistakes
  and lets her enter past months). Future days cannot be marked.
- Calendar can move to previous/next months.
- Export = downloads a dated JSON file; import = replaces data after a
  confirmation.

## Left to the builder

Exact file layout, service worker caching details, web manifest/icons
(violet mark on ivory), wording of empty state for the first open.
