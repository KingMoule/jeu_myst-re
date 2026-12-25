# What the owner wants (standing directions)

The one place for the owner's rules and wishes: every session, local or cloud, plans from here. When the owner says
something new that lasts, add it here in the same session (translated, dated); when a direction replaces another, edit
the old line instead of adding a second one. Server and map directions in full: `docs/SERVER.md`.

## Talking to the owner
- French, process only. The owner plays this game as a mystery: no feature, mechanic, name, number, plan or change of
  the game, in chat, questions, task lists, PR titles, GitHub comments or run titles. In chat, not even the kind of
  change. A PR title has the version and one generic word, nothing more (`scripts/release.mjs` writes it).
- They see the screen of a local session: agent and command descriptions, previews and opened pictures count as chat.
- A status line is: version live, URL, what they must do (usually nothing). Nothing shipped: say so, and when it will.
- What the owner asked for may be mentioned in the owner's own words, without details. Step names stay generic
  ("Implémenter", "Tester", "Publier").
- Never send them pictures of the game, logs, file names or test names. Repo files are the spoiler zone; they do not read them.
- After an update the game itself tells them a little: the teaser lines of `src/data/news.ts` (rules at its top).
- Never ask again what they passed over. Ask only for what is theirs to decide.

## On hold: do not build
- **The other towns.** Their styles are settled on paper (`docs/design/town/towns.md`, `crowds.md`); nobody builds or
  changes one until the owner has tried the starting town and says go. (2026-12-22: they want to judge the first
  before the effort is repeated seven times.)

## Always true
- The game never ends, is in English, and copies no other game's mechanics, names, characters or art. Inspirations are
  feelings, not sources: ARPG loot, skilling, MMO life, survival and crafting, colony and economy sims.
- **Desktop computers only** (2026-12-25, the owner's word: "a game on computer only"): no more design, work or checks for
  phone or tablet. What exists for them may be left alone or removed when it is in the way; it never holds a design back.
- The solo game on GitHub Pages and the home server's realm both keep working at every step; saves survive updates. The
  owner plays on their own server's realm (since 2026-12-22): new content must be there too, not only in solo.
- FPS must hold, zoomed out too: "optimise the FPS without lowering the quality".
- Usage is limited: cheap agents build, expensive ones decide (`docs/WORKFLOW.md`). Within that, many agents in
  parallel are welcome (asked for on 12-18 and twice on 12-22). At a usage limit: wait for the reset and go on.
- The owner's PC is also where they play: keep it responsive (`docs/AGENT_RULES.md` "The owner's PC").
- A night ends about 7:30 (Toronto) with everything finished released, the rest set aside, and the home server up to
  date, without errors and playable. From about 6:15 on, only what can still be released by then.

## Priorities (every session spreads its work over them; the DEVLOG says which one an item serves)
1. **Content at every stage of the game**: the first hour, the middle levels, the late game, in rotation. Weigh this
   higher than the rest. Lanes that never close (2026-12-22):
   - new skills, tied to the others; the present skills deepened;
   - quests linking skills, NPCs and zones, with levels or other quests as prerequisites: some hard with clear clues in
     the text, some in many steps across systems;
   - a lot to do near the starting town for new players, and a first onboarding led by a few NPCs;
   - deeper economy loops; a larger and more varied world (places, landmarks, secrets); more monster kinds and behaviours.
2. **Items** (2026-12-23): loot tables, crafted, gathered and random finds at every level, tying monsters and bosses,
   gathering, crafting and quests together; managed in one place so that a later rework is quick (`docs/design/items2.md`).
3. **Graphics and the general look** (2026-12-14, widened 12-23): characters, NPCs, buildings, nature, monsters, map,
   interface, all of it, polished and modern in the game's own look. Judged with the bench (`docs/LOOKBENCH.md`); build
   engines and methods that make the next improvement cheaper. Sound and ambience too.
   **The menus** (2026-12-25): all of them (bags, crafting, skills, lore, every window) looked generic, "a bit AI slop". They
   must have the look of a video game that is like no other: one artistic voice, found by us, carried through every menu.
4. **Performance**: measured before and after; never paid for with correctness or the look.
5. **Adventurers (bots)**: more of them, doing more with the map, the monsters and the economy, properly inside that
   economy; much more and more varied talk, always from real events and capped per area; parties that work for the player. Grow them only as
   fast as 4 and the economy allow.
6. **The in-game wiki** (2026-12-23): articles open at thresholds as the player progresses in a skill or kills monsters
   and bosses. A drop table is built only from what the player has really obtained, never from the coded table.
   2026-12-24: it must look and work like the fan wiki of a big MMO (they named the Old School RuneScape Wiki): a reference
   site one searches and clicks through, not a book one reads. Its shape is the model; its texts, pictures and brand are not.
7. **The home server** (`docs/SERVER.md`): tested on the owner's current PC, later moved to a dedicated computer.
8. **Linked systems**: every new feature feeds and draws on other loops. New content is data-driven and can be placed in
   any region.

Player reports and a red main come before all of these.
