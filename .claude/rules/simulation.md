---
paths:
  - "src/game/**"
  - "src/data/**"
  - "src/net/**"
  - "server/**"
  - "tests/**"
---
# Changing the game's logic, data or saves

## Always
- Seeded rng only in game and sim logic: no `Math.random`, no `Date.now`. `src/game` stays free of the DOM: the server runs it.
- Released content ids never change. A new saved field is optional and mended on load. A shape that defaults cannot cover
  needs a `SAVE_VERSION` bump, a migration in `save.ts` and an old-save test; say so in your report. Released migrations
  are never edited. Old saves and running realms keep working.
- Adventurers use a new thing too, and speak of it only from real events; `Sim.catchUp()` counts it, cheaply.
- Nothing allocated per frame or per tick in hot paths, no loop of everyone over everyone.

## The reference hashes
`npx --no-install vite-node scripts/simhash.ts [--core|--old]` prints a hash of the solo world after a scripted run. **The value depends
on the machine and its time zone** (the cloud and the owner's PC print different ones), so there is no pair to copy:
measure before your first edit, on the same machine, then compare (`--expect <hash>` fails on drift).
- Work on looks, sound, UI or speed leaves the full and the core hash unchanged.
- Work that moves them on purpose says why, with both values, in its report. `--old` (the game without the item book)
  still does not move when only the book changed.

## What breaks from afar
- **A new roll gets its own dice stream**, never the one of the thing it is added to. For a find on a monster that exists:
  a `from` entry in the item book, rolled by `ownRoll` (`src/game/bookdrops.ts`; `docs/design/items2.md` "How items are managed"). Whatever moves the sim's rolls (a
  drop, a good, a spawn) breaks tests that lean on one world's luck: also run `ml3_*`, `r2live-*`, `band-*`, `caravans*`,
  `townacts`. Before you touch an assertion there, compare a dozen worlds (seeds) before and after your change.
- **Pinned sessions**: `s3*-save`, `server-s36*-pins`, `questpin*`, `savediet`. A feature that moves them on purpose is taken out
  again for the pins (the pattern of `tests/before-*.ts`); pins are not recorded again. A reworded message goes into
  `tests/before-names.ts` in the same commit.
- **World generation**: new steps come after the existing ones; run every test that builds a world.
- **Economy**: `DIAG=1 npx --no-install vitest run tests/diag.test.ts` (queued: `DIAG=1 bash scripts/slot.sh npx …`), and
  `scripts/itemgate.ts [--realm]` for items; look at prices and gold in against gold out. Every new
  good needs somebody who wants it.
- **Icons and emoji**: `tests/emoji.test.ts` refuses emoji newer than Windows 10 draws.
- **A removed control or a renamed source file**: `node scripts/qa.mjs --quick` still clicks controls by name, and
  `docs/studio/*.json` names files (a replaced one needs a successor record, `docs/STUDIO.md`).
