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
