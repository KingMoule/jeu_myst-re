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
