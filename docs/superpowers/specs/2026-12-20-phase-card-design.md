# Phase card: songs, kitchen and notes for Rona

## Why

The tracker works but could belong to anyone. Rona sings around the house for joy, loves cooking Filipino food, and is smart. The phase card makes each day's view feel made for her: a song from her music, a dish from her kitchen, a line from her partner, and an honest note on how the phase was worked out.

## Goals

- A card under the ring that names her current phase and shows three lines: song, dish, a note from her partner.
- One line explaining the estimate, such as "Based on your last 4 cycles, average 29 days."
- Two new chips: "Sang today" and "Cooked".
- A small "My recipes" list she keeps herself.

## Non-goals

- No audio, no links to music services, no network calls.
- No partner notifications or anything that sends her data off the phone.
- No vocal or medical advice. Food lines are nudges, not rules.

## Anti-goals

- Generic wellness copy ("You need iron"). Every line should sound like her kitchen and her music.
- Baby talk or pink clichés. The ivory and violet look stays.
- Any change that could lose or reject her existing saved data.

## Approaches

- **A. Content in its own `phases.js` (chosen).** Plain lists that her partner can edit without touching logic. One more file.
- B. Everything inline in `index.html`. Fewer files, but content is buried in a 280-line page.
- C. JSON loaded at startup. Async load and more offline caching, for no gain over A.

Chosen: A, by the user.

## Design

### Phases

Worked out from the existing `predict()` result and her logged days, by a new pure function `phase(state, today)` in `cycle.js`:

| Phase | When |
|---|---|
| period | today is a logged period day, or a period is open |
| follicular | after the period, before the ovulation window |
| ovulation | ovulation day (`fertileTo`) and one day either side |
| luteal | after the ovulation window until the predicted start |
| late | `predict().late` is true |

No period logged: no card.

### Content (`phases.js`)

One export per phase with three lists: `songs`, `dishes`, `notes`. "late" reuses period comfort content with its own notes.

- Songs from her artists (Air Supply, Carpenters, Avril Lavigne), plus a few oldies in the same spirit (Bee Gees, ABBA, Whitney Houston):
  - period: comfort, such as "Rainy Days and Mondays", "Lost in Love", "Superstar"
  - follicular: upbeat, such as "Top of the World", "Complicated", "Sk8er Boi"
  - ovulation: belting, such as "Making Love Out of Nothing at All", "All Out of Love", "I'm with You"
  - luteal: soft, such as "Yesterday Once More", "(They Long to Be) Close to You", "When You're Gone"
- Dishes, Filipino, worded as a cook's idea ("Tinola night? Extra ginger."):
  - period: tinola, monggo with malunggay, adobong kangkong, sinigang na hipon
  - follicular: pancit bihon with veggies, ensaladang okra, grilled shrimp
  - ovulation: pancit canton, garlic butter shrimp, chicken adobo
  - luteal: ginataang kalabasa with hipon, pinakbet with okra, champorado
- Notes: drafted by Claude in her partner's voice, for him to edit.

The pick rotates by date: the same item all day, a different one tomorrow, cycling through each list.

### Why line

States the basis of the estimate: the number of cycles used and the average length, or "Using a 28-day guess until you log more cycles" when there is no history.

### Chips

"Sang today" and "Cooked" are added to `MOODS`. Stored as moods in notes, so the saved format is unchanged.

### My recipes

- `state.recipes`: a list of short text lines she adds and removes.
- `parseBackup` accepts backups with or without `recipes` (missing means empty). `v` stays 1, so current saved data and old backups load untouched.
- UI: a small section below the calendar card with an add field and a remove button per line.

### Offline

`phases.js` is added to `FILES` in `sw.js`, and `CACHE` is bumped to `rona-v3`.

### Tests

- `tests/cycle.test.mjs`: `phase()` for each phase, late, and no data. `parseBackup` with and without `recipes`.
- `tests/ui.test.mjs`: card shows, card hidden with no data, a recipe can be added and survives reload.

## Left to the builder

- Exact card styling, within the existing tokens and type.
- The final wording of drafted notes, which her partner then edits.
- Exact list lengths (roughly 6 to 8 per phase).
