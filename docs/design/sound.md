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
