# Passcode lock

## Why

Keep the tracker private from anyone who picks up Rona's unlocked phone. Modern, clean, same ivory and violet look.

## Goals

- 4-digit passcode, set in the app on first open (typed twice). Never in the code or repo: the site's JS is public.
- Asks on every open, and on return after more than 1 minute away.
- Wrong code: dots shake (none with reduced motion), "Try again". After 5 wrong tries, a 30-second wait that survives reload.
- "Forgot?": erases everything on the phone after a confirm, then she sets a new code and can Restore a backup.
- While locked, the tracker is hidden and inert.

## Non-goals and honesty

- Not encryption. A technical person with the phone could still read localStorage. This is a privacy lock.
- No Face ID / WebAuthn for now: fragile in iPhone home-screen apps.
- No "change passcode" or "turn off lock" screen.

## Approaches

- **Set in app, store a salted SHA-256 hash (chosen).** Built-in `crypto.subtle`, no dependency.
- Passcode in the source: rejected, anyone can read it with view-source.
- Face ID via WebAuthn: deferred, see above.

## Design

- Lock record in its own localStorage key `rona-lock-v1`: `{ salt, hash, fails, until }`. Not part of the backup file, so a restore on a new phone asks for a new code and a restore never changes the code.
- Pure lock logic in `cycle.js` (testable in Node); screen in `index.html`.
- Screen: "Hello, Rona" serif title, a hint line, 4 dots, 3×4 keypad of round `--card` keys with violet digits (violet fill when pressed), "Forgot?" bottom-left, ⌫ bottom-right. Hardware keyboard digits and Backspace work.
- If storage can't save the code, she is let in and the existing save-error notice shows.
