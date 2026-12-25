# Sound: design notes

The voices are in `src/audio/sfx.ts` (`GAP` = seconds between two plays of a cue), who triggers them in
`src/audio/questcues.ts` and `src/main.ts`. Everything goes through `Sfx.play`: the Sound toggle, the volume, the
suspended context of a hidden tab and the per-cue gap apply to all of them.

## Sound 7: the week's riddle solved

| Cue | Trigger | Design | Gap |
|---|---|---|---|
| `questSolve` | `quest` `ready` with `WEEK_ID` (instead of `questReady`) | A latch: noise, bandpass 1300 Hz, 0.04 s. Then the hint cue's question answered: sines E5 F5 G5, 0.11 s apart, landing on C6 (1.1 s decay) over a triangle C4 + G4 with a 40 ms attack | 3 s |
| `questSolveFar` | `questRealm` `solve` (an adventurer was first; at most once a week), only once the Questbook is open to the player | The answer's last two notes an octave down (sines G4, C5), 40-50 ms attacks, no noise | 30 s |

On screen (`src/ui/riddlenews.ts`): the player's solve raises the gold burst where they stand (the Questbook's own toast
already says it is done); an adventurer's is one toast with their name. On the server path `questRealm` is forwarded
(`FORWARD_EVENTS`); the realm's book is not mirrored there, so the line says "An adventurer".
An adventurer's solve worked out while the tab slept is told once, on the return; one worked out at load is not (the
Chronicle tells it).

### Levels
Rendered offline (OfflineAudioContext, master gain 1, the worst of 8 renders); nobody has listened yet.

| Cue | Peak | Loudest 100 ms (RMS) |
|---|---|---|
| levelup | 0.164 | 0.050 |
| bounty | 0.113 | 0.048 |
| **questSolve** | 0.110 | 0.040 |
| questClaim | 0.096 | 0.030 |
| questReady | 0.085 | 0.032 |
| **questSolveFar** | 0.027 | 0.013 |
| bountyFar (level 0.5) | 0.022 | 0.011 |

Rule for new quest cues: at or under `bounty` for the player's own, under 0.05 for news from elsewhere.

## The bell across the water (Q11, chapter 3)

| Cue | Trigger | Design | Gap |
|---|---|---|---|
| `questBell` | `quest` `ready` with `BELL_QUEST` (`src/game/questtalk.ts`), beside `questReady` | Two strokes of a small old bronze bell, far off. Each is five sines on G3 (196 Hz): the note, a twin 1.1 Hz above (a slow waver), a low minor third (x1.19), a stretched octave (x2.03) and tenth (x2.61). 20-40 ms attacks, no clapper noise; the note rings 3.2 s, the upper partials 0.8-1.4 s. First stroke at 1.0 s (`questReady` ends at 0.55 s), the second 1.9-2.1 s later at 0.6 of its level | 3 s |

For that one riddle only: never for the rift omen, never for the shrine's daily ring. It cannot pass for a bounty: the
board's bell is one D4 (a fifth higher) with a x2.76 partial and the coin, `bountyFar` one bare D4.

Rendered as above; nobody has listened yet.

| Cue | Peak | Loudest 100 ms (RMS) |
|---|---|---|
| questReady | 0.085 | 0.032 |
| **questBell**, first stroke | 0.054 | 0.023 |
| **questBell**, second stroke | 0.033 | - |
| bountyFar (level 0.5) | 0.022 | 0.012 |

`questReady` and `questBell` together peak at 0.085: they never overlap.

## The open lands (2026-12-22)

What is there is what is heard. `src/audio/wildear.ts` reads the ground four times a second in rings of fixed points (every
tile within 4, ever fewer out to 40 tiles, only chunks in memory); `src/audio/wildsound.ts` sounds it, each thing from its
side, duller with distance and through town walls. Solo hears the same, its zones and tiles standing in for the looks. All
of it follows "Ambient sounds of the land".

| Sound | From | Design |
|---|---|---|
| bed | the mean of the looks within 13 tiles (`GROUND`) | the old band of noise; one land blends into the next as one walks |
| wind | how bare the ground is, trees breaking it (`Hearing.open`) | the realm's wind and whistle, about 3 times louder on a bare height than in a wood |
| river (27 tiles) | the nearest river tile | noise at three speeds: low-pass 230 Hz, band 520 Hz, a 1450 Hz gurgle that wanders; small sine drops |
| sea (40) | the nearest sea tile | low-pass 520 Hz swelling at 0.107 and 0.071 Hz, the 2.1 kHz hiss 1.7 s behind |
| still water (10) | lake or pond | a soft low push, about one in 2.5 s |
| leaves | trees on the ground within 13 tiles | rustle at 3.3 kHz over a sough at 880 Hz, in the gusts one sees; pines darker |
| voices | a tree, a wet spot, a patch of grass that is there | birds (dawn), a pecker, larks (open grass, by day), gulls, crickets, frogs that answer, an owl, a heron's boom (night), wind in old stones |

At most 6 voices and 3 layers. Steps have six new grounds (litter, heather, reeds, scree, crust, ice).
Crossing: once 2.5 s inside another land its own figure plays (`LAND_STINGS`, 13; the Music setting), at most one in 40 s.

### Warnings (`src/audio/warnings.ts`)
A creature that gathers itself for a great blow is heard from its side over exactly the time the mark is on the ground: the
sound ends with the blow. One voice a kind of move (`MOVES`), lower for a bigger body; a shorter word when one turns on the
player unprovoked (`TURNS`, at most one in 3.5 s). Full for a blow meant for the player (2 at most), 0.4 for others' (1), none past
20 tiles, and **a hidden ambusher is never given away**. They follow Sound and the volume, not the ambient setting: they are
information. The open lands drop to 0.45 and start nothing new meanwhile. A new marked move needs a row in `MOVES`.

### Levels
`node scripts/soundcheck.mjs --only 'woods|river|danger|wild:|warn:'` (offline, master 0.6; nobody has listened yet).

| Scene | dBA | Loudest second |
|---|---|---|
| wood at noon, gust | -54, -50 | -51, -49 |
| forest, reeds, meadow at night | -56 to -57 | -52 to -53 |
| river beside one, shore | -50, -52 | -48, -49 |
| bare ridge in a gust | -47 | -46 |
| warnings in a wood in a gust, 5 tiles off | -48 | **-41** |
| each warning alone, 3 tiles off | -38 to -45 | |

Cost: 0.005-0.014 ms a frame for the town, the lands and the warnings together, and 0.03-0.08 ms for each look round (four a
second); 20 sources at most in these scenes.

## What is done close by (2026-12-23)

### The audit: what v0.214 to v0.230 added, and how it sounded

| Added | Before | Now |
|---|---|---|
| Adventurers' and other players' fights near by (all but camps and warrens) | silent | each blow as it falls, by weapon and hide |
| Those at work on a node near by | silent | strokes on the beat one sees, in runs |
| Every creature left alone; every creature that falls | silent; one `kill` cue for all 40 kinds | a call and a fall in one of 20 throats (`src/audio/beasts.ts`) |
| Lampmoth, Drumming Newt, Ashrunner, Raider Warlord (v0.222) | great blow and turning on the player untold | four rows in `MOVES`, four in `TURNS` |
| Other players on the shared realm | no step, no voice in the crowd | as an adventurer's |
| The first lands (v0.227): Swinging Sack, Withy Weir | silent | rope and swing on the sack's clock; water through the withies |
| Knocking Stone, Button Bowl, Runaway Rows | all three `pickup` | `ring` (answers low when something full lies near), `wash`, `pull` |
| Waysider Hessa Loy | silent | her hatchet, on the stroke one sees |
| Residents of the starting town going home, coming out | silent | their door |
| Washing and stall cloths in the wind | silent | snap in the gusts of a dry day |
| Starting town: bell, lamps, supper, birds, crickets, trades | had their own (v0.217) | unchanged |
| Back-Load Gauge, Boar Rub, Marten Withy, Dunstan Cobb | `pickup`, or silent | unchanged |
| Caravans, roadside fires, building sites of the works | silent | **still silent** |

### How it is mixed (`src/audio/field.ts`, `fieldsound.ts`)
Four looks a second keep the nearest 8 fighters, 5 workers and 10 creatures; strokes are read from the timers one sees.
At most 3 blows, 2 strokes of work, 2 creatures and 1 thing at once.

- **The player first.** No other's blow begins within `HOLD` (0.12 s) of a cue of the player's own fight (`sfx.own`); none
  at all while a creature gives warning. Others are cut above 4.2 kHz at any distance.
- **A crowd is fuller, not louder.** Each blow is softer by the root of how many fight (`crowdShare`), and the pause between
  two grows (`blowGap`): of the fifteen blows a second of twenty fighters one hears about five.
- **Nothing twice alike.** `hit`, `crit`, `hurt`, `kill` and `gather` change pitch (never within 3% of the last), weight and
  length at each play. A worker strikes 4 to 8 times, then rests.
- **A melee is no market.** One who fights adds a fifth to the crowd's murmur (`FIGHTS_HUSH`, `hearing.ts`).
- **Nothing given away below.** In the delve calls and falls stop where the player's light does (`delveLight`).
- The far din of a camp's fight (`realm.ts`) gives way as one comes close: there each blow is heard for itself.

It all follows "Ambient sounds of the land", Sound, the volume and the hidden tab.

### Measured, never listened to
Rendered with `node scripts/soundcheck.mjs` (an OfflineAudioContext in a muted Chrome, master at its default 0.6). **No human
ear has judged any of it**: the figures show level, clipping, masking and variation, not whether it is pleasant.

Twenty adventurers fighting round the player, 30 s; "over the rest" is the player's cue against all else at that moment:

| | Before | Now |
|---|---|---|
| Highest peak | -14.5 dBFS | -14.2 dBFS |
| Player's hit over the rest (mean, least) | 7.4, 4.5 dBA | 10.9, 5.5 dBA |
| Player's hurt | 10.6, 9.1 | 13.7, 10.8 |
| Player's crit | 15, 14.3 | 17.7, 16.1 |
| Player's kill (with its coin and loot) | 18.6, 15.6 | 22.8, 15.8 |
| Hit, in its own band, least | 13.1 | 12.3 |
| Others' blows heard | none | 73 in 30 s |
| `hit`, one play to the next: level, centre | 0.6 dB, 3.5% | 0.9 dB, 11.1% |

| Alone, loudest moment | dBA |
|---|---|
| The player's hit, hurt, kill | -38, -36, -33 |
| Warnings (20) | -38 to -44 |
| Others' blows at arm's length | -43 to -49 |
| Work of others | -46 to -53 |
| A creature's call; its fall | -47 to -51; -42 to -50 |
| Door, cloth | -51, -54 |

The loudest cue alone is `loot.5` (-14.9 dBFS peak). One look costs about 0.1 ms four times a second, a frame 0.01 to 0.07 ms
in that render (every sound layer together).

## The player's own work (2026-12-24)
Found by playing a new character's first minutes through the real sound code (`scripts/soundsession.ts`, solo and realm):
the tool lands every 0.70 s on screen but was heard only at each harvest, every 2.4 to 2.8 s, while others' strokes near by
sounded. And `craft` was the same to the sample each time, 11 to 25 times a minute.

- **Each stroke of the player's tool sounds as it lands** (`ownStrokeOf`, the picture's own beat; `ownStrokes` in
  `fieldsound.ts`), never on the way there. Digging sounds as mining. The rod: a ripple in 45% of its sways, in half of
  them the float dips (a falling note, where the catch cue rises).
- **Under the harvest, which stays the news.** Nothing for 0.2 s after its cue, nor in the 0.15 s before it is due
  (`CLEAR`). Strokes settle to half over the first 40 (`OWN_WORK`): a long dig must not tire; soft trades are lifted over the land's bed (`OWN_LIFT`).
- **No channel more.** They use the two of `work`; while the player works, others' strokes keep to one of them.
- **Harvested wood** is now a crack (noise, bandpass 1300 Hz, 0.05 s) and the trunk's answer (bandpass 600 Hz, 0.1 s;
  triangle 230 to 120 Hz, 0.12 s). It was 11 dB under the other harvests.
- **`craft`** keeps its three notes and their steps; pitch, weight and length move at each play.

| Alone (master 0.6) | Before: dBA, peak | Now |
|---|---|---|
| Harvest: wood | -45.6, -22.5 | -38.2, -19.3 |
| Harvest: ore, herbs, fish (code unchanged) | -33.9, -34.5, -39.1 | -33.7, -34.8, -38.8 |
| `craft`; play to play | -36.1, -24.7; 0 dB, 0% | -35.3, -24.5; 0.8 dB, 5% |
| Own stroke: wood, ore, herbs, line | silent | -48.1, -46.5, -50.8, -47.7 |

| One minute at work, scenes `toil-*` | Harvest over all the rest, mean (least): before | Now | Strokes |
|---|---|---|---|
| Wood | 13.6 (9.2) dBA | 12.8 (8) | 72 |
| Ore | 18 (13) | 17.7 (14.1) | 72 |
| Herbs | 17.3 (13.4) | 17.6 (14.4) | 72 |
| Fish | 14.1 (9.8) | 14.2 (9.1) | 11 |

"Before" in the second table is the same build without the strokes. Highest peak in these scenes -15.2 dBFS (at night). A quiet wood makes as many nodes as
before (73 in 30 s). No human ear has judged it.

## The purse, honours, blows and benches (2026-12-24)
- **`coin`** (`purse`): noise, bandpass 900 to 1150 Hz, 0.09 s; then three clinks 35 to 80 ms apart, each a triangle (first 2150 to 2450 Hz,
  every next one 10 to 22% lower) and a sine at 1.57 times it, 45 and 30 ms, each 27% softer. No interval stays, nothing rises. `questClaim` and
  `bounty` have it at 0.65 under their chord. Never bring back a pair of rising square notes: that is a known game's coin.
- **`levelup`** (`honourOf`): no argument = a small honour (triangles C5, G5). `level` = the four steps as before. `great`, every tenth level =
  the same steps over C3 and C4 that swell for 1.5 s, their chord held 1.7 s, a last E6 at 0.8 s. A heavier one passes the throttle over a
  lighter one; a lighter one just after is dropped.
- **`hit`, `crit`** (`blow`), always a falling thud, and over it: sword, an edge (bandpass 2700 Hz) and a short sine at 1370 Hz; axe, lower and longer
  (1050 Hz, triangle 165 to 72 Hz); bow, a tap (2100 Hz) and a shaft that trembles (196 Hz, 0.17 s); staff, a hollow gust (820 Hz) with a sine
  sinking 610 to 350 Hz; bare hands, dull (760 Hz). A critical hit is its old self over the weapon's blow at 0.6. `main.ts` names the weapon only in
  a fight.
- **Over the din** (`dinOf`): rain counts 0.6, a crowd that fights up to 0.4 (from 5 to 16 fighters). `hit` gains up to 4 dB, `crit` and `hurt` about half.
  Taking each layer out in turn showed the realm layer, which holds the rain, to be what covered the hit (without it: 5.6 -> 10.7 dBA); others' blows
  were not.
- **Benches** (`ownBench`, `benchStrokes`): forge, a dull clank (triangle 250 to 130 Hz, noise 1500 Hz); ore, the bellows (noise 430 Hz, 0.4 s, a rare
  spark); hearth, a turn in the pan (2300 Hz) and at times the spoon; workbench, a plane (1250 Hz); alembic, one or two rising bubbles (360 Hz); lodge, a
  knife (1850 Hz); tannery, a scraper (640 Hz); yard, a chisel (2000 Hz, triangle 720 Hz). Every 0.42 to 0.8 s, uneven; over before the piece is told
  (`craftLeft` follows the game's own time), none for 0.2 s after. Half as loud after 40. In the two channels of `work`.

| Alone (master 0.6): dBA, peak | Before | Now |
|---|---|---|
| `coin` | -37.4, -30.6 | -38.5, -23.6 |
| `questClaim`, `bounty` | -36.4, -24.8; -35.8, -23.3 | the same |
| `levelup`: small, level, great | -29, -20.2 for all | -36, -26.6; -29, -20.2; -28.8, -16.6 |
| `hit`: sword, axe, bow, staff, hands | -37.5, -19.3 for all | -36.4, -18.7; -35.7, -16.4; -38.2, -18.1; -36.1, -22.5; -36.2, -18.5 |
| `crit`: the same five | -31.8, -18.1 for all | -31.7, -15.4; -31.3, -14.7; -32.2, -18.8; -31.9, -18.8; -31.4, -17.1 |
| Stroke at a bench | silent | -45.7 (forge) to -51.6 (lodge) |

| Over all the rest, mean (least), dBA | Before | Now |
|---|---|---|
| Hit, six fighters / twenty | 12.8 (8.4) / 10.7 (4.2) | 16.2 (11) / 16.1 (8.4) |
| Hit, busiest field with the road / on a phone | 5.6 (-2.4) / 5.1 (-1.9) | 12.4 (5.1) / 12 (5.2) |
| Crit, same two | 12.6 (7.6) / 13.5 (8.7) | 16 (11.7) / 16.1 (11.3) |
| Hurt, same two | 8.5 (1.1) / 8.2 (0.5) | 11.2 (3.5) / 11.2 (3.4) |
| `craft` over the strokes, eight benches | nothing between | 11.9 to 12.6 (7.5 to 8.6) |

Highest peak -10.8 dBFS (busiest field, phone; it was -13.5). A quiet wood is unchanged: 73 nodes in 30 s, -54.3 dBA. No human ear has judged it.
