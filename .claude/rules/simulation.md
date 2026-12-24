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
`npx --no-install vite-node scripts/simhash.ts [--core]` (`TZ` unset) prints a hash of the solo world. On main at v0.252.0:
full `bf38086a8f0355830d0b5960a7f0d4d8c287a63d`, core `049dd47c4c1ed8ecffdb88fb4a4db9d83cf403d6`.
- Work on looks, sound, UI or speed leaves both unchanged (`--expect <hash>` fails on drift).
- Work that moves them on purpose says why and writes the new pair here in the same commit. If the pair here does not
  match your branch point, measure it there before you blame your change.

## What breaks from afar
- **A new roll gets its own dice stream**, never the one of the thing it is added to. Whatever moves the sim's rolls (a
  drop, a good, a spawn) breaks tests that lean on one world's luck: also run `ml3_*`, `r2live-*`, `band-*`, `caravans*`,
  `townacts`, and compare a dozen worlds before and after before you touch an assertion.
- **Pinned sessions**: `s3*-save`, `server-s36*-pins`, `questpin*`, `savediet`. A feature that moves them on purpose is taken out
  again for the pins (the pattern of `tests/before-*.ts`); pins are not recorded again. A reworded message goes into
  `tests/before-names.ts` in the same commit.
- **World generation**: new steps come after the existing ones; run every test that builds a world.
- **Economy**: `DIAG=1 npx --no-install vitest run tests/diag.test.ts`; look at prices and gold in against gold out. Every new
  good needs somebody who wants it.
- **Icons and emoji**: `tests/emoji.test.ts` refuses emoji newer than Windows 10 draws.
- **A removed control or a renamed source file**: `node scripts/qa.mjs --quick` still clicks controls by name, and
  `docs/studio/*.json` names files (a replaced one needs a successor record, `docs/STUDIO.md`).
