# The wild between the towns, 2: three beasts and two places (then one and two more)

World-builder, 2026-12-24, from main v0.252.0, branch `feat/n-world`. For the **realm of the home server**; the solo world has
none of it (what its hashes show: "Pins that move"). Worked examples in the branch: the **Whinhare** (`game/wild/wary.ts`) and **the
Answering Reeds** (`game/wildplaces/reeds.ts`).

In one line: beasts that are each a small puzzle about *how you come near*, and places that are each two minutes of
something that is not a fight. **Release 1** (§1-6, Build plan): Whinhare, Filchbrock, Cairnback, Answering Reeds, Wreckers' Lamp.
**Release 2** (last chapter): Slagyoke, Three-Door Sett, Miscounted Row; nothing of it is in this branch, not even a stub.

## Panel, 24 Dec
Editor GREENLIGHT 4, sim GREENLIGHT 3.5 (one must-have), arpg REWORK (small) 3.5. The lead's rulings, all written into the chapters below:
- **Scope** cut in two releases, as above.
- **Whinhare** (fixed): it bolted past its own leash, so a blow out there was forgotten and healed; a bolt now ends 10 tiles from home. A blow
  on one unaware bowls it over: that one fights, the others run, so stalking pays.
- **Filchbrock**: it takes nothing off the ground, nobody is ever robbed. 3 finds in 100 are gear, Rare or better.
- **Cairnback**: a blow by day does 60% (15% at first, then 35%: a day fight of 38 s, now 28); struck to half its life it gets up and fights; never because somebody walks near. One
  marked blow of its own. It may carry Cairnward. Nobody is sent to a heap by day, nor speaks of one (sim's must-have; done).
- **Capstones**: agents 0.0015 a kill in place of the default 0.015 (505 a day, none sold; 0.007 at first: §5); Capgraven brew dropped (2 made a day).
- **Places**: the reeds are heard, three cues of their own; an onlooker says one line when a player finishes the reeds or lights the lamp.

## 1. What is thin today
Haunts on the live seed (1122), nests included, before this release. Open lands only (F and I to M are sealed).

| Land | Levels | Haunts | Kinds | Its own kind | Small places | Verdict |
|---|---|---|---|---|---|---|
| A Brindle Vale | 1-12 | 3536 | 8 | ram | 12 | full |
| B Sallowmere | 1-12 | 2884 | 5 | snapper | 1 | beasts fine, **nothing to do** |
| C Gullwick | 1-12 | 2815 | 8 | urchin (shore only) | 0 | **the heath is A's beasts again; nothing to do** |
| D Mirefen | 13-28 | 1669 | 5 | moth | 2 | next time |
| E Briarholt | 13-28 | 971 | 7 | stag (190) | 0 | **boars and wolves of level 20; nothing to do** |
| G Ashen Reach | 27-44 | 551 | 6 | ashrunner | 1 | **few, and all alone when met** |
| H Kilnback | 40-52 | 507 | 5 | **none** | 0 | **the thinnest: 283 imps of 507** |

## 2. The beasts
| | Land, levels | Shape | Share of ordinary haunts in band | At most | New to play |
|---|---|---|---|---|---|
| **Whinhare** | C, 4-12 | hare | 24% | 3 | it sees *movement*: walk while they graze, stand while they look |
| **Filchbrock** | E, 16-28 | brock | 18% | 2 | it wants to get *home*: you win by where you stand, not by chasing |
| **Cairnback** | H, 40-52 | cairn | 20% | 2 | the *hour* decides: by day you choose the fight and pay for it, by night it comes for you |

Rows, words, goods, sounds, chat and the wiki's sections are all in the branch already. Only bodies of functions and pictures are
missing. No kind here shares a behaviour with any other (a test says so). None is in the solo world, in a camp, a rift or a nest.

### 2.1 The wary (Whinhare). BUILT
A herd shares a clock of 6 s: ears down, rising from 3.3 s (the warning), up from 4 s. While up, whoever moves more than 0.35 tile
within 7 tiles sends the **whole herd** off for 3 s at 1.9 its speed. Standing still is never noticed.
- **Struck while it grazes** (or its ears still rise): worth 2, and it is `bowled over!`: that one stays and fights, out of breath; the rest run.
  If it had not bolted before, the player who struck it so gets an extra Black Ear-Tip 1 time in 4 (`waryDeath`, own dice): chasing clears a herd faster, stalking pays.
- **Struck while it looks**: all of them run, the struck one too.
- After two bolts it has no breath: struck, it turns and fights. 25 s in peace give the breath back.
- A bolt ends early at `BOLT_FAR` (10) from home when it is heading out, and counts: `LEASH_R` is 13, past it a beast drops its target and heals.
Adventurers who mark the ears stand still too; the others are seen.

### 2.2 The pilferer (Filchbrock). Ticket W1-A
Its hole is where it lives: `m.den ??= [m.homeX, m.homeY]`. About one in three (`DEN2_ONE_IN`, by a hash of its home) has a second,
`m.den2`, 4 to 6.5 tiles off on open ground with a clear run between the two; no such ground, no second hole. Both are drawn.
1. **Out.** `carrying` true from the start; what it has is settled as it picks it up (`pickUp`: `find`, server only; `gleam` when it is gear, which
   the page sees: a dull bundle in its jaws, or a gleaming thing). No target: the ordinary wander, kept within `PILFER_ROAM` of the hole.
2. **Runs** when struck, or when a player (`g.roster`, `engageable`) is within `PILFER_WARY`: `fleeUntil = now + 12`, target null,
   floats `runs for it!`. Straight for the nearer hole nobody is in the way of (`runTo`) at `PILFER_RUN`, by `moveEntity`. Stuck for 1 s (moved < 0.2): the other
   hole, once, else cornered.
3. **Cut off** when anybody who fights (a player, or an adventurer whose target it is) stands within `PILFER_CUT` of the hole, or
   within `PILFER_CUT` of the line from it to the hole and nearer the hole than it is: it turns for the other hole if nobody is in the way of that one; else `fleeUntil` cleared, its target is that one,
   floats `cornered!`. From then on an ordinary fight. It does not run again until it has lost its target.
4. **Under** when it reaches the hole (0.5 tile): `dennedUntil = now + DEN_TIME`. `burrowed()` does the rest: nothing reaches it,
   nothing points at it. `carrying` false, `findAt = now + FIND_TIME`. When the time is up: `dennedUntil` cleared, hp full. If
   someone stands within `PILFER_CUT` just then, it comes out cornered (so it can never be shut in, nor bob in and out).
5. **Finds.** `carrying` true again at `findAt`. Its finds are its own: **it never touches loot on the ground, nor anybody's bags.**
6. **Killed with its find** (`carrying`): `pilferDeath` leaves one find for one paid player: the killer if in `pay`, else `pay[0]`;
   through `g.withActor(a, () => g.dropLoot(...))`. No paid player, no find. No draw of the game's dice: `h = geoMix(m.id, minute)`, the minute it picked it up.
   - `h % 100 >= 100 - PILFER_GEAR` (3 in 100): a piece of gear. `r = new RNG(geoMix(h, m.level))`; `it = randomDrop(r, m.level, 0, 0, m.def.lean)`; if
     `it.rarity < 2`, `makeItem(r, it.base, it.tier, it.ilvl, 2)`. Floats `it had THAT?`. Left as `{ kind: 'item', item }`.
   - else the row of `PILFER_FINDS` for `h % 100` (about 15 g). The last row's `upTo` stays 100: the gear is asked first.
`pilferTaken`: 1, and 1.4 when cornered (`target` set and it ran before: `bolts`). One who stands in its way on quiet ground cuts it off too; it turns on them only if they have struck it, else on the nearest it may fight. Adventurers: `cutOff` gives the mouth of the hole it runs to (of the other one to who stands there already) to those who
`noticed(who.id, m.id, m.fleeUntil, wits)`, null to the rest; one who comes within `PILFER_WARY` of a quiet one makes it run (as `stalk`
does). They leave a denned one be (`wildLeave`, wired).

### 2.3 The cairn (Cairnback). Ticket W1-B
Two states, `heaped` or up, and 2 s between them. All numbers are constants of `cairn.ts`; `stompWindup`, the ring on the ground, the adventurers' step out
of it and its warning sound are built and wait for `m.stompOff`.
- **Heap** (`heaped`): by day (`!cairnHours(g.wallClock())`) with no target. The tick owns the frame: it neither moves, swings nor looks, however near
  one walks. `cairnTaken` `CAIRN_STONE` (60%), floats `stone!` at most once in 0.7 s (`guardFxAt`, as a shell). `cairnHit`: life back up to at least
  `CAIRN_FLOOR` (half) of `maxHp`; above the floor the target that the blow set is cleared; **at the floor it gets up**, that target kept.
  Its life does not mend while it lies there (cracked by one, finished by another), and is full again at the next settling.
- **Getting up** (from the floor by day, or by itself at Dusk): `upAt = stompOff = now + CAIRN_WAKE`, floats `stirs...`, `markHazard(g, m)`. Still
  `heaped`, still 60%, not under the floor, the tick still owns the frame. At `upAt`: `heaped` and `upAt` cleared, `roseHp = m.hp`, `stomps = 1`, the stamp lands.
- **The stamp**: at `stompOff` (then cleared) `STOMP_MUL` x `m.dmg` by `g.monsterStrike(m, ref, dmg, true)` to `victims` within `STOMP_R` and not `safeAt`; `addFx('slam', m.x, m.y,
  '0.6')`, `floatOnPlayer(g, ref, 'Stamped!', '#d8d2c0')`: `shellSnap` of `behaviors.ts` is the model. Again, once a rising, when `m.hp <= roseHp / 2` and `stomps < 2`:
  `stompOff = now + STOMP_WIND + 0.4` (0.4 s faint, 1 s filling), `stomps = 2`. While `stompOff` is set the tick owns the frame: it neither walks nor swings.
- **Up at night** it looks twice a second (`Math.floor(now * 2 + m.id)` changed) for a player within `CAIRN_SEE` whom it may engage, and takes
  the nearest as target. The rest is the ordinary chase and swing: slow (1.7), hits hard (x1.35).
- **Settles** by day as soon as it has no target (Dawn, a leash, everybody dead or gone): `heaped`, full life, contributions cleared as at a leash,
  `roseHp`, `stomps`, `stompOff`, `upAt` cleared, where it stands. A fight that is on at Dawn is fought to its end.
- **Carries** Cairnward (an elite one; `carry`, the rules of `beastlore.ts`): built.
- Adventurers leave a heap be (`wildLeave`), are not sent to its haunt by day (`wildAbed` in `folk.ts`) and do not speak of one (`chatfolk.ts`): built. By night they
  hunt it like any other, and join a player who has got one up.

## 3. Haunts, and a realm that runs already
`placeWildHaunts` (built) runs after the haunts are set and the verges cleared: it takes over *ordinary* haunts of the land within the
band by a hash of the haunt, not by the chunk's dice. No haunt moves, none is added, and nests, dens and hunting grounds keep what they
have (a test lays every such chunk beside itself made without the rows). The one that goes for people, the Cairnback, takes only
haunts of kinds that do: so the roads stay as safe as they are, by night too. Each kind hashes with its own `salt` (0x3a19 is the Slagyoke's, kept free).
A chunk is worked out afresh whenever it is needed and nothing in a save names a haunt. So **a running realm has the new beasts and
places at its next start with this build**; `genVersion` stays 1. Of the 16 golden chunks those with such a haunt move; re-pinned.

**Seen from afar**: a wild beast's own fields ride with it on the wire (`monsterExtra`), but for `watch`, `boltX/Y`, `bolts`, `breathAt`,
`findAt`, `roseHp`, `stomps`. A sleeping chunk forgets its beasts, as today.

**Tick**: a wild beast costs a `switch` and its own tick. Bounds: the wary looks through the players once a round; the pilferer through
the players each tick; the cairn through the players twice a second, at night only. Nothing is allocated in a quiet tick. Accept: `server` tick within 2% with 40 of each awake.

## 4. The places
A place opens its card (`opens: 'card'`); a click takes nothing. Both stand on the live seed and on seeds 2 and 42, off every road,
each within walking distance of its hub, found by path (tests). State: `places.n[id]`, `places.d[id]` (day done); nothing new is saved.

| | Where | What you do | Once a realm day | Worth |
|---|---|---|---|---|
| **The Answering Reeds** | B, shore, 90-260 from Sallowmere | repeat a call of 3, 4, 5 notes, told once | one find | ~18 g |
| **The Wreckers' Lamp** | C, shore, 70-240 from Gullwick | light it by night, come back after Dawn | the flotsam | ~25 g for 2 Pitchwood |

### 4.1 The Answering Reeds. BUILT
See `reeds.ts`. A wrong note drops the call; the next is another, so it is memory and never trial. Heard: `emit('sfx', 'reed', '021')`, a digit a note,
three cut reeds a fourth and a step apart (no tune: the notes are the day's dice); a button sounds its own note, and the next call follows after a rest.
The toast says the same in words. The last call answered: `chatter.saw('wild.sung', ...)` from an onlooker.

### 4.2 The Wreckers' Lamp. Ticket W1-C
`places.n`: 0 cold, else the count of the Dawn it holds from (`dawnsAt` + 1, as `weir.ts`; import `dawnsAt`).
- `light` "Light the lamp", cost `goods(LAMP_BURNS)`, gain `What comes in by Dawn`. Why not: `It is lit.` / `By daylight it is only a
  lamp. Night is in N min.` (part `Night`, `msUntilPart`) / `It burns Pitchwood, 2 a night. You carry too little.`
- `gather` "Search the shingle", gain `Whatever the sea believed`. Why not: `The lamp is cold. Nothing was called in.` / `Nothing yet. Dawn
  is in N min.` / `You searched it today. The rest will keep.` (doneToday).
- Lines: cold `def.hint`; lit before Dawn `def.spent` + `. Dawn in N min` (spent); after `Something is in. Click to search the shingle`.
- `gather`: number 0, day marked, `LAMP_FINDS` by `dayRoll`, toast `Up on the shingle, and nobody drowned for it: <goods>.`
- First time (`markFound`): `The Wreckers' Lamp: hung to look like a harbour, by people who wanted what the ships had. The ships have
  learned. The sea still falls for it.`
- Left for a week it holds one night's flotsam.
- Lit: one onlooker, the last three lines of `run` in `reeds.ts` with `wild.lit` (its lines are in `chatlately.ts`).

## 5. Goods, and who wants them (in the branch: `data/book/wild2.ts`)
| From | Good | Odds, sure by | Worth | Asked for by | Made into | Else |
|---|---|---|---|---|---|---|
| Whinhare | Black Ear-Tip | 7%, 36 | 11 | Wynna | Bolthole Boots, Leatherwork 10, move speed | pot_swift |
| Filchbrock | Pilferer's Claw | 6%, 42 | 28 | Haldric | Pilferer's Mitts, Leatherwork 25, magic find | snare_sinew |
| Cairnback | Cairn Capstone | 6%, 42 | 130 | Pell | Capstone Shield, Woodcraft 51, armor | Pell's asking |

Each on its own dice stream, by the item book's rules; adventurers find, sell, brew and wear them by the book's own code, and speak of the
find then (`bookSaid`). Kills are spoken of from the real kill, words by kind and behaviour (`chattown.ts`, `chatlately.ts`), already in.
**Capstones for adventurers: 0.0015 a kill** (`from.agents`). The default 0.015 gave 505 a day and no sale; 0.007 about 230, of which one seed in two sent 59% to
the shop; 0.0045 gives about 140, all used, on both seeds, until v0.259.0 was joined:
143-150 a day, 80 and 104% to the shop, as the shield is made far less (19-32 a day). 0.0015 gives about 48: 77% and 1%, at 0.55 of its worth. Open: a second use for it.
Places: new goods in ~43 g a player a realm day at the most, 2 Pitchwood out. The finds of a pilferer: ~15 g a kill and gear in 3 of 100, players only.

## 6. Notes for others
- **Wiki team**: beasts' pages come from the tables. For the places `game/wiki.ts` l.82 and l.124 should read `LANDS` and `LAND` of
  `data/lands.ts` in place of `FIRST_LANDS` and `FIRST_LAND`. One line each; not done here, the file is theirs.
- **Quests team**: `run` returns `sung`, `light`, `gather` for `use` steps. No quest here.

## Build plan
**Committed, tested**: types, all rows and texts, haunts, sites, card plumbing, seams in `game.ts`, `sim.ts`, `realm/folk.ts`, `behaviors.ts`, the two
worked examples, the places' pictures, stubs for all else. A stubbed beast acts as an ordinary one and wears the hare's picture; a
stubbed place has a card without buttons. So the branch runs at every step, **but must not be released before W1 and the art**.

`builder` tickets fill in the stubs, exports and constants as they stand. Each turns the `it.todo` of its own test file into tests, staged with
`tests/wild-kit.ts` (`setup`, `tick`, `by`); models: `tests/wildbeasts.test.ts`, `tests/wildplaces.test.ts`. No other file.

| Wave | T | Who | Files | Work |
|---|---|---|---|---|
| 0 | **art** | technical-artist | `render/foes.ts`, `sprites.ts`, `coats.ts`, `bodylang.ts`, `hazards.ts` (`posed`, the hole) | below |
| 1 | **A** pilferer | builder | `game/wild/pilfer.ts`, `tests/wild-pilfer.test.ts` | §2.2 |
| 1 | **B** cairn | builder | `game/wild/cairn.ts`, `tests/wild-cairn.test.ts`, `tests/netmarks.test.ts` (`cairn` out of `QUIET`, a `CASES` row with `stompOff`) | §2.3 |
| 1 | **C** lamp | builder | `game/wildplaces/lamp.ts`, `tests/wild-lamp.test.ts` | §4.2, after `weir.ts` |
| 2 | **qa** | qa-tester | none | both views, the phone, sound on and off, a trial host with 3 players; `r2live-*`, `band-*`, `ml3_*`, pins, `itemgate --realm` on two seeds |

The four of waves 0 and 1 share no file and can start together. **No `data-clerk` ticket**: every row and text is written.

**Art** (the kit's 16-pixel matrices become the voxel models). Four frames each, as `HARE_ROWS`; then out with the stand-ins in `FOES`, and one `posed` line:
| Shape | Frames 0-1 | 2 | 3 | `posed` |
|---|---|---|---|---|
| `brock` low, broad, pale stripe | walk | walk with a bright thing in its jaws | cornered: back up, teeth | 3 with a target; 2 while `carrying` |
| `cairn` stones, a flat one on top, knees to walk on | walk | **a heap, no eyes: takes it for a cairn at 12 tiles** | half up, one foot raised, grit falling | 3 while `upAt` or `stompOff` is ahead, else 2 while `heaped` |
And the hole: a dark mouth with swept earth at `m.den`, drawn by `Renderer.onGround` whenever the beast is near the view, denned or not (it is the whole
puzzle: it must be seen before the beast runs). Check the hare and the two places on `npm run look`.

**Pins that move**
| Pin | From | To | Why, and how it was shown |
|---|---|---|---|
| `simhash --old` | `5f2b6aed` | same | the hooks in shared code move nothing |
| `simhash --core` | `049dd47c` | `a7eda576` | three new goods: a price belief each in every adventurer's head, at worth, no die rolled. **Nothing else of a solo run moves** (12 days beside the same without the shelf: the same people, gold and orders) |
| `simhash` | `bf38086a` | `9653c915` | the same |
| (joined with v0.259.0) | not measured | core `a834fa56`, full `5cf4a3c2` | main moved too: not a pair to compare |
| Goldens of `realm2content` | | 18,12 19,12 22,10 26,11 | a haunt's kind; nothing moved (test) |
| Seeded stages of `townacts`, `band-life`, `band-whole` | | mended in the branch | on the realm the goods are open, so the six hours that everybody lives before the first player comes in run otherwise: other people stand on the stage. Shown by leaving the shelf out: they pass. The two `band-*` edits are word for word those of `feat/j-items2`, which lands first |

The builders' tickets must leave all three as they are here.

**Acceptance**
- The solo hashes above; no page error; at 12 tiles, day and night, one can say which of the three it is and what it is doing.
- An adventurer band of the right level wins 7 of 10 fights with each; nobody is ever sent to a Cairnback's haunt between Dawn and Dusk.
- `itemgate --realm` on **two seeds**: each new good has a sale price and sends **under 40% to the shop**. Look twice at the Pilferer's Claw: in one run 89 a day went there. If
  it still does, the lever is its `from.agents`, as for the Capstone.
- The reeds can be played by ear alone (toast hidden) and by eye alone (sound off).

**Risks, and what is cut first**
| Risk | Answer |
|---|---|
| A herd's bolt is a nuisance to whoever only passes | aggro 0, and nothing is lost: they run away |
| By day H is quieter by a fifth | a heap can be knocked awake; imps and golems are still there |
| Two thirds of a day the cairns' haunts give adventurers nothing | they are sent elsewhere by day; share 20% was chosen for it |
| A stamp on somebody new to it | two at most a rising, each 1 s of filling ring, none by surprise by day |
| Item book wave 2 lands first and brings goods of its own | rebase, then take the three hashes and the goldens again; a seeded stage may meet other people once more |
| A kind of place named like a piece of town decor is drawn as that | the lamp's kind is `wrecklamp` (its site `wl_lamp`, its file `lamp.ts`); `wildplaces.test.ts` holds it for every kind |
If the evening runs short, cut in this order: the Lamp (its rows out), the Cairnback (its row out of `WILD_HAUNTS`). **Never cut**: hare, pilferer, reeds.
**Out of scope**: other towns, sealed lands, nests, elites of their own, quests.

# Release 2: the Slagyoke, the Three-Door Sett, the Miscounted Row
Rows, words, goods, sounds, sites, stubs, seams and tests to fill in are kept whole on the local branch **`feat/n-world-r2`** (`28ed5496`, before the cut): take
them from its difference with `feat/n-world`. Needs release 1's W1-A and W1-B. Its panel rulings are in the texts below.
| T | Who | Files (back from `feat/n-world-r2`) |
|---|---|---|
| art `yoke` | technical-artist | shaggy ox, low in front, an iron collar: walk, walk; head down, running (while `chain` runs); on its chin, legs out (to `sprawlUntil`) |
| yoked | builder, **reviewed by gameplay** | `game/wild/yoked.ts`, `game/behaviors.ts` (`hasHazard`, `sidestep`), `render/hazards.ts` (lane by `drawLane(..., CHAIN_WIDE / 2)`, the chain between the two), `tests/wild-yoked.test.ts`, `tests/netmarks.test.ts` |
| sett | builder | `game/wildplaces/sett.ts`, `tests/wild-sett.test.ts` |
| row | builder | `game/wildplaces/row.ts`, `tests/wild-row.test.ts` |

Land G, 30-42, 14% of its hunters' haunts, at most 2: two bodies, one blow between them; a tree is a weapon. Good: Yoke Link (`pt_yokelink`, 6%, sure by 42, 60 g,
**agents 0.005**), the bellfounders ask for it; Yokebearer Greaves, Smithing 37, life; bar_cobalt.
`wakeWild` and `wakeUntil` (a beast called up at a place: it leaves unpaid when nobody is at it) come back with the two places; a woken Filchbrock is cornered from
its first tick, a woken Cairnback up by day too, its ring first. **An onlooker says a line** at each place as in release 1 (`wild.door`, `wild.count`: to be written).

### The yoked (Slagyoke)
- **A pair**: two alive of one kind and `spawner`, nearest first, looked for once a second while `mate` is undefined. A blow on one is a
  target for both. The lower id leads, and alone works out the run; `chain` is one object that both hold.
- **Rough ground** (as built): refused straight, it tries 0.45 and 0.9 rad to either side, each from 3 and 1.5 tiles before the quarry.
- **The run**: `CHAIN_FIRST` s into a fight, then every `CHAIN_CD` s (an elite's sooner, x atkMul), both within `YOKE_REACH` of the
  quarry. `u` from the middle of the two to the quarry; `x0, y0` the quarry less 3 tiles of `u`; `len` `CHAIN_LONG`, shortened to
  where both ends can still walk (under 4: try again in 1 s; so too if the quarry is in a safe place or 12 tiles from home).
  `off = now + CHAIN_WIND`. Until `off` each walks to its end, `CHAIN_WIDE / 2` to either side: they are **seen to part**, and the lane
  is on the ground. Leader floats `they part…`. Then both run at `CHAIN_SPEED`, set by `at` as `run()` does for a charger.
- **Struck**: whoever the front of the chain passes, `|side| <= CHAIN_WIDE / 2`, once: `CHAIN_MUL`, `Swept off your feet!`.
- **Snagged**: something solid under the front, `|side| <= CHAIN_WIDE / 2 - 0.5` (samples every 0.5 tile): the run ends there.
- **Snagged**: both down for **3.5 s**, no swing, no step, blows x **1.5**, `Sprawling!`. **Merely missed**: down for **2.5 s**, blows x 1. The tree is the reward.
  (1 s was planned: measured, stepping aside then paid less than standing still, for a blade needs about 1.7 s to walk to them.)
- As built: `CHAIN_WIDE` 5, `CHAIN_WIND` 1.3 s, `CHAIN_FIRST` 2.5 s, `CHAIN_CD` 7 s, `CHAIN_LONG` 10, `CHAIN_SPEED` 8, `CHAIN_MUL` 2.8, `YOKE_REACH` 7.
- **One dead**: `mate = -1` (widowed), `chain`, `chainAt` cleared; the other is slowed for good (`slowPct = 40`, `slowUntil = now + 3600`), runs no more and
  **never pairs again**, not with the one that comes back in its mate's place.
  A beast with no mate from the start is an ordinary one, not slowed.
- Adventurers: a branch in `sidestep` beside the charger's, half width `CHAIN_WIDE / 2`, pushing to the nearer side.

### The Three-Door Sett (E, 80-260 from Hollin Cross)
The order of tenant, empty and hoard: `dayRoll(g, 'wl_sett', 6)`, one of the six orders. Three rows `door1..3`, "The left / middle / right hole";
the `gain` text is the clue, free to read, and the only one:
which of its three wordings, by `dayRoll(g, 'wl_sett:say:' + tenant, 3)`:
| Behind it | 1 | 2 | 3 |
|---|---|---|---|
| tenant | `Scratches at the lip, and the earth is fresh` | `Warm air comes out of it, and it smells` | `A tuft of grey hair on the root, still moving` |
| empty | `A cobweb right across, and dew on it` | `Last year's leaves, a drift of them, not one out of place` | `Grass has seeded itself in the doorway` |
| hoard | `No prints. Something far in catches the light` | `The floor is swept. Who sweeps a hole?` | `A button on the sill, set down with care` |

- Tenant: `wakeWild(g, 'filchbrock', site.x + 0.5, site.y + 1.5, refOf(g), level)`, level 18-24 (`18 + dayRoll(…, 7)`); toast `Somebody was in.`
- Empty: `Dust, and the spider is upset.` Hoard: `SETT_FINDS` by `dayRoll` with a **Pilferer's Claw at 10 in 100**, `Tidy rows of other people's things. You take what nobody will miss: <goods>.`
- Any door marks the day. Why not, all three: `Stopped up from inside. Tomorrow.`; under the tenant's level less 12, `What is up here today would not look at you below combat level <n>.` (no day spent; the row's likewise). `run` returns `door`.
- First time: `The Three-Door Sett: one door to live behind, one to be looked for behind, and one that is nobody's business.`
The clue is meant to be read, not guessed: whoever looks always has the hoard, or the fight if that is what they want.

### The Miscounted Row (H, 80-220 from Beaconhold)
Seven rows `cairn1..7`, "The first cairn" to "The seventh cairn". Which is odd: `dayRoll(g, 'wl_row', 7)`; how: `dayRoll(g, 'wl_row:how', 3)`.
Odd: `Green on its south side` / `No moss at all. Dry, on a wet morning` / `The grass before it is pressed flat, in two places`.
The six others share out, by place and day, `Green on its north side` / `Moss to the knee, all of it old` / `Lichen, and a snail` / `Somebody has added a pebble`.
- Odd one: `wakeWild(g, 'cairnback', …, level, 0.3)`, level 46-50 (its ground is 47-52 on all three seeds); toast `The cairn says a short word and gets up.` It is up by day too.
- Any other: `A cairn. It was a cairn all along. Behind you, something settles.` Either way the day is marked; the look is `six`.
- Why not: `Six. You counted twice.` `run` returns `count`. First time: `The Miscounted Row: the map-makers put down six. They were good map-makers.`

# Release 2, slice 1: the posted hunt

Built 2026-12-26, realm only (`src/game/realm/wildhunt.ts`, numbers in `src/data/wildlands.ts`, card in `src/ui/huntboard.ts`).
In one line: a reason to leave one town for another. Every Contract Board shows the same one hunt: a named hare, Filchbrock
or Cairnback, off the road between two hubs. Slay it, walk on, and the far town's board pays.

**Rules**
- A posting lasts 8 h of the realm's clock (`floor(time / 28800)`). Every three postings hold each kind once, in an order of
  their own. The choice has its own dice (seed and slot): nothing else in the realm draws from them.
- `HUNT_WAYS` says which roads a kind may be hunted along. Hares: Gullwick and Beaconhold, round by the heath (by C2 or C3; C4 was taken out:
  it led a hunter of 12 through ground of 28). Filchbrocks:
  Hollin Cross, Scorchwell, Brindlehollow, Lampwright's Landing. Cairnbacks: Scorchwell and Beaconhold, by the ridge. Either end
  may be the one that pays.
- The spot is 9-16 tiles off that road, in the kind's own land, never within 45 tiles of a hub as measured on the road, and
  reached on foot from it. The level is one the ground has, in the upper half.
- The beast is an ordinary one of its kind with an elite's life and blows (`applyElite`, frenzied or vampiric, never swift)
  and all its kind's ways: a hare must still be come upon, a Cairnback still lies in its stones by day. It is raised when a
  player is within 38 tiles, put away with nobody within 70, quarry or not, and never saved: after a restart it is whole again.
- A fight under way at the turn of the slot goes on while a player is at it, ten minutes at most; then the next goes up.
- Pay: 22 gold a level (a bounty's), plus 40 % of that for each 1000 tiles of road, at most 50 %. Some 115-400 gold for a hare, 480-660 for a
  Filchbrock, 1390-1690 for a Cairnback. Everyone who has a share in the kill is owed the whole, once a posting, taken or not;
  it waits on their own record until they stand at the right board. At four unpaid they take no new one, and a kill made all the same
  is added to the sum of its town.
- Taking it is what pins the way (the spot first, then the far town) and keeps the adventurers off it. The card also says
  the spot in words. A reload loses the pin; "Pin the way" at any board gives it back.
- **Beaten to it**: the first kill closes the posting for all. The card says who, and when the next goes up. A taker is held by
  nothing: `took` names a slot, and means nothing once that slot is over.
- Adventurers 3-12 levels above it may be sent by their usual choice of a fighting ground, one at a time, from two hours in,
  and only while no player who is on has taken it. The kill is a real one, so it takes a player near enough to keep the
  ground awake. The slayer is paid at once and says one line, if the chat's director lets them.

**Saved** (all optional): `contracts.hunt` (the board's, whole, with its names), `contracts.wildHunt` (each player's own: `took`,
`due[]`; in `OWN_CONTRACTS`). `sanitizeHunt` mends both.

**What is left**: adventurers have one try a posting on sleeping ground, 1 in 2 (`outOfSight`); the spot is no mark on the map
beyond the pin; the pay is gold alone; no hunt has a story of its own; the Wreckers' Lamp and the Reeds are not on any way yet.
