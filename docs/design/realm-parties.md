# Company on the shared realm (game designer, 2026-12-22): first line of "R2-live 2"

**On paper only.** Second pass, after the critics (IMPROVE: 3.5, 4, 3.5, 3.5) and the lead's rulings (§6). `docs/design/town/decisions.md` wins over this file.
**Fantasy**: I say what I am setting out to do, and somebody with their own reason to go comes with me. We part when it is done, and the next day they know what we did.
**Pillars** 1, 3, 4, 6. **Owner**: a party system that truly works with the simulated adventurers (asked twice), and linked loops.
**Loops** (loops.md): draws on L4 (combat), L8 (contracts), L15 (social); feeds L4, L7 (mates sell what they won), L8 (the tally), L15.

**Version one** (§1 to §4, the only part with tickets): **one player, one or two adventurers, for a tally or a named beast.** You read on the wardens' card who would come and why, ask, they follow, fight, are paid, sit with you, part; a card sums it up; the next day they speak of it. Everything else is in §5, *Later*, in order.
**Words of this file only, never on a screen**: weight, present, purpose, lead, "65%". The game says *with you*, *an outing*, *company*.

## 1. What a player lives
Alone in the evening, level 20.
| Minute | What happens | What is behind it |
|---|---|---|
| 0:00 | You take the wardens' tally: 12 Hedge Bandits, 266 tiles away. Under it: **Mara: heading there anyway**, level 19, and a button, **Ask Mara** | her next errand is already drawn, and it is that ground |
| 0:05 | You press it. "Bandits? I was going that way." The row now reads **Toma: short of coin**, *Ask Toma*. You leave him | whoever is named says yes: no refusal in version one |
| 0:10 | She leaves her bench and comes to you. A small frame: **With you** · Mara, health, *coming, 18 tiles* | what she owed that bench is booked as if she had left town |
| 0:20 | Out by the gate. She walks 2 to 4 tiles behind you, faster when she lags | your own trail: she can always walk where you walked |
| 1:20 | Three bandits come. You strike one, **she takes another**. When you are under half health she turns to yours | §2.4 |
| 1:20 to 4:00 | Twelve fall. Those *she* struck down beside you count for your tally too | every beast that pays you counts |
| 4:00 | "That is twelve. Good hunting, {p}." The frame: **Done.** You stand by the fire; after a while she sits down | she stays 2 minutes, or until you press **Part ways** |
| 6:00 | "I have things to sell. Until next time." She walks to the Post, on foot, and sells what she won. Then she does the errand she had drawn at 0:00 | §2.2 |
| 6:00 | **The card**: 12 beasts, 5 minutes, your xp, gold and pieces; what Mara took home; *Mara is warm to you. About 3 more outings to a friendship.* **She will remember this.** | §2.6 |
| Next day | In the town she comes within 10 steps: "{p}! Twelve Hedge Bandits, was it not?" | once, because it happened |

**A named beast**: the same, under the beast's row: **Bram: wants a go at it**. It has more health for each who comes, and its tricks come sooner. It falls: everybody is paid whole.
**When it goes wrong**: *she falls*: she wakes at home, "I fell. Another day.", and it goes on without her. *You fall*: she ends the fight and waits there 4 minutes; you may walk back to her. *You go elsewhere*: after 4 minutes apart she parts. *Your connection drops*: the seat's 15 s, then the outing ends, and it is remembered.
**No duty**: nothing is only for those in company; nobody asks you, nothing counts your outings but the people you made them with.

## 2. Rules and numbers of version one

### 2.1 Who is named
Every 5 s, for a player at the wardens' card or the notice board, for each of: the running tally (under twelve); the two nearest named beasts that are up and not *too strong*. Two names at most for each.
**They could come** (all of it, else they are not named): online, alive; inside the town, or live within 40 tiles; not at the supper nor called to it, not at work on a ground, not with somebody; Combat within 8 of the player's; the beast at most 4 levels over them; time enough before they log off (8 minutes and the way there and back, 15 at most; it was 15 for a ground 60 tiles away too, and that alone kept half of a newcomer's neighbours out); worst piece at 25% or more; no bond under 0 with the player; places left in the realm (§2.7).
**And they want to** (the first true one is the reason shown; none: not named):
| # | `why` | On the row | True when |
|---|---|---|---|
| 1 | `way` | heading there anyway | their next errand, drawn and stored, is a fight or a gathering within 60 tiles of that ground |
| 2 | `beast` | wants a go at it | a named beast; hunter or grinder; at most 8 levels over it |
| 3 | `friend` | glad of your company | bond of 25 or more |
| 4 | `before` | went out with you before | a row of §2.6 with this player |
| 5 | `fight` | out for a fight anyway | their next errand is a fight, elsewhere |
| 6 | `coin` | short of coin | under 60 g, and their next errand is to sell, to rest, or to a bench where they have nothing to make |
| 7 | `goods` | needs Weaver Silk | such a beast leaves, at least 15 times in 100, a good they are short of: for the crafts they practise, by what they bid for at the Post, or for the stockpile they are building (their goal) |
| 8 | `save` | saving for a fine Copper Helm | their goal is a piece of gear and their purse is not there yet: the one their profile and their chat tell |

**Rows 7 and 8** (2026-12-23): the first six are a fighter's reasons, and those within 8 levels of a newcomer are mostly crafters and gatherers, whose Combat is low because they hardly fight. They have true reasons of their own to see coin and hides. Last in the table: they fill a silence, they push nobody out.

Order: by this table, then the nearest. A name is **good for 35 s**: until then their present stop is stretched and they set out for nothing. If they are gone all the same (logged off): "Mara has just left.", never a refusal.
**Their next errand** is drawn when they are first looked at, and stored: whoever is not asked, or parts, does *that* one. At most 6 are drawn a look. **Bar**: with 26 people in the town, a running tally names somebody 80% of the time at 130 online, 60% at 90 (5 seeds, levels 5, 20 and 40; by hand about 9 pass the first test and 4 of them have a reason).

### 2.2 With the player: nothing else is booked (the must-have)
From the *yes* to the parting, **in every phase** (coming, walking, fighting, sitting, waiting for a player who fell), a mate's coarse step (`sim.ts` 2042 `folkStep`) books **no act and no visit to the Post**. It keeps the wealth upkeep, their own mending kit, ties and bonds. They earn by real blows alone (§2.5). Orders they already had on the book may still fill.
**On joining**: what they owe a counter is booked at once, unheard (as when they leave town); their place there is free; the seconds of `paid()` are cleared.
**On parting**: their first errand is **a trade, on foot from where they stand**; the next is the stored one (none if that was a trade too). Logging off, they just log off.

### 2.3 Walking
| Rule | Value |
|---|---|
| Place | 2 and 4 tiles behind the player, along the trail, one a side when the ground is open |
| Pace | 4 tiles/s; up to 1.25 times the player's when over 8 tiles behind |
| The trail | the player's last 64 tiles; cut at a jump of over 24 tiles |
| Way | straight if clear, else along the trail, else one planned path (of the 2 a tick everybody shares) |
| Apart | over 40 tiles, or one of you fell: they wait; after 240 s they part. While no player is near they stand still |
| Still | the player has no input **and no gathering or crafting under way**, out of a fight, for 20 s: mates sit; 5 minutes: "I will leave you to it, {p}.", they part |

### 2.4 Fighting
1. **They never start a fight you did not choose.** They may strike: what is after one of you; what you have struck; for a tally, that kind within 12 tiles of you while you fight or fought in the last 10 s; the named beast once you struck it.
2. **One each** while there is another to take and it is at most 4 levels over them. Else yours.
3. You under half health: what strikes you comes first.
4. Never what a player outside has struck, never another elite you have not struck.
5. Under 35% health they eat, as today; under 20% they step back 6 tiles along the trail first.
   **With nothing left to eat** they hang back in time (2026-12-23): under half their health they keep 6 tiles behind on the trail, strike only what comes for them, and say so once; out of a fight they mend 2% a second, and at 80%, or with food in the bag again, they are back. Struck on while they hang back and under 35%, or no better after 90 s, they **go home** on their feet, with a word: parted as by distance, not fallen. A player cannot hand a mate food: no such act.
6. No taunt, no mending, no bonus for roles: **cut** from version one (§5).

### 2.5 Pay
**One weight, for xp, gold and every chance of a drop.** `n` = the player and mates who are within 14 tiles of the kill, alive, and struck that beast, or: the player **struck** something in the last 10 s; a mate struck something or was struck in the last 10 s. (Chosen after QA: a player who only stands there and is struck earns nothing and is not counted, so the mate is paid as if alone; one blow of their own at the beast is enough. A mate never stands idle in a fight, so for them a blow taken counts.)
| n | 1 | 2 | 3 | *later: 4* | *5* |
|---|---|---|---|---|---|
| Each, when all struck it alike | 1 | 0.65 | 0.53 | *0.48* | *0.44* |
| One beast pays in all | 1 | 1.30 | 1.60 | *1.90* | *2.20* |

**Your own part whole, and 30% of the others'** (2026-12-23, after the gate): the weight of each is `part + 0.3 x (1 - part)`, `part` what they struck of all the company struck (`OTHERS`, `weightOf`). The beast you brought down alone is all yours, as if you had come alone; of the one she brought down beside you 30% is yours. It was one flat weight (0.65, 0.42) whoever had struck: a mate is slower than a player, so a player gave up 35% of their own beasts for 65% of the few she felled.
**A named beast less than 6 levels over somebody pays them whole only if they struck a tenth of the company's blows** (2026-12-23, `TOKEN`): one blow and a seat in the grass goes by the weight.

**A ground feeds a company as it feeds one**: the next beast of a spawner comes `n` times sooner after a kill that paid `n` of a company (`game.ts` `killMonster`; elites of the land never). On the real grounds beasts are what is short, not blows: two people on them struck down 3 to 16% more than one, not twice as many.

**At a beast a company is one player** (`shares.ts` `sidesPaid`, `band.ts` `pay`): all its blows are summed, and today's rule for players (`killPayees`) says what share that party has earned. Each of the company gets **weight x share**.
- Nobody else's player on it: share 1 if one of them felled it or they dealt more than 30% of its health, else 0. So the table above stands.
- Other players or companies on it: under 5% of all the damage: 0; else `min(1, 1.2 x their part of the damage)`. Players outside are paid by the same rule, the company counted as one player.
- **The bound**: with others *paid* for it, what the table gives companies over their shares is cut until the beast pays in all what the best of those companies would have had of it alone (1.30 for a pair, 1.60 for three; at least **1.2**, `PAY_GROUP_BONUS`). A company's total never falls under its share. An adventurer outside who strikes the last blow has their own pay on top, as today.
- **A passer-by** (2026-12-23): under 5% of the damage nobody is paid, and who is not paid counts for nothing: a scratch costs a pair nothing (it was 0.05 each on a common beast, and 0.40 each on a named one). From 5% on the stranger is paid as beside a lone player, and a pair loses just that much, no more, until the stranger has done a quarter of it.
- **Nothing to earn by it**: whoever joins in, and however the blows are split, a beast never pays more than one company alone would have had. A second account beside a pair, or two pairs at one beast, share the 1.30 that one of them would have had.

| One beast | Share of each party | Each person | In all |
|---|---|---|---|
| A pair alone, or with a stranger's 4% | 1 | 0.65 when they struck it alike (1 and 0.30 when one did it all) | 1.30 |
| A pair, and a stranger's 10% | 1; 0.12 | 0.59, 0.59; 0.12 | 1.30 |
| A pair, half the damage, and a lone player, the other half | 0.6, 0.6 | 0.35, 0.35; 0.60 | 1.30 |
| Two pairs, half each | 0.6, 0.6 | 0.325 | 1.30 |
| Four pairs, a quarter each | 0.3 | 0.16 | 1.30 |
| A lone player, and a pair's scratch | 1, 0 | 1; 0, 0 | 1 |

A named beast: xp and gold by the same rule with 1 for the weight (alone on it: whole for each; with others on it: the bound); its spoils stay whole for whoever is paid, as for separate players.

| Kill | The player | A mate |
|---|---|---|
| Common | xp, gold, chances of gear and goods x weight; own loot on the ground | the same, in their bags, instead of "the last blow takes all" |
| **Rolled elite** | **first piece whole** (magic at least); second piece, each good, the special and the fang: a chance equal to the weight | their one extra piece whole; special and fang by the weight |
| **Named beast** | **all of it whole** | whole |
| Named beast, 6 levels or more over whoever is paid | that person: the weight, as for a rolled elite | the same |

`partyGoldCut` and `mateOwnRolls` (solo) do nothing here: `sim.parties` holds no party on the realm.
**Against a lone player who eats and drinks** (no rest between beasts, 6 s of walking; from `monsterStats`, `makeItem`, `computeStats`, magic gear of one's level):
| Level | Alone, an hour: beasts, gold, xp | Two, one beast each | Two on one | Three, one each | Three: a pair and one |
|---|---|---|---|---|---|
| 10 | 292 · 1,750 · 33,300 | 1.30 | 0.87 | 1.26 | 0.98 |
| 20 | 262 · 3,150 · 65,400 | 1.30 | 0.90 | 1.26 | 1.00 |
| 40 | 238 · 5,700 · 139,300 | 1.30 | 0.93 | 1.26 | 1.02 |

(This table was by hand, with the flat weight and beasts without end; the gate below replaced it.) So **"one each" carries the pay**: two at level 10 must split at least a third of the time to reach 1.0. Respawns (20 to 45 s) pull down, food saved pulls up: only a run can tell.
**The gate** (ticket B4.1; the switch stays off until it passes): 30-minute runs at levels 10, 20, 40, with one and two mates, 5 seeds, against a lone player on the same ground **with food and potions**, the **forming time included** (from the press to the first blow). Counted per hour for the player: xp, gold, **pieces of gear, specials**. Every mean between **1.0** and **1.35**; the floor is judged at level 10 for two first. Only the weights move, 0.05 at a time.
**What it said** (2026-12-23, `scripts/bandgate.ts`, 160 adventurers). The flat weights failed on seeds 611-614: at level 10 0.67-0.75 of a lone player's xp for two, 0.49-0.54 for three. The rule above was made on those seeds and judged on fresh ones, 621-625 (mean of the five, their spread in brackets):
| Level | Mates | xp | gold | gear |
|---|---|---|---|---|
| 10 | 1 | 1.02 (0.99-1.07) | 1.00 (0.98-1.03) | 1.03 (0.69-1.61) |
| 10 | 2 | 1.06 (0.99-1.11) | 1.03 (0.99-1.09) | 1.15 (0.81-1.80) |
| 20 | 1 | 1.18 (0.79-1.60) | 1.21 (0.79-1.70) | **0.89** (0.66-1.48) |
| 20 | 2 | 1.08 (0.50-1.65) | 1.12 (0.55-1.67) | **0.87** (0.46-1.39) |
| 40 | 1 | 1.15 (0.82-1.59) | 1.14 (0.88-1.45) | 1.18 (0.81-1.61) |
| 40 | 2 | 1.01 (0.75-1.58) | 1.02 (0.91-1.28) | 1.17 (0.60-1.62) |

Gear at level 20 misses the floor. A run finds about 40 pieces, so a mean of five is good to 0.15, and gear goes by the same weight as the gold beside it: read as chance then (see below). Specials (0 to 3 a run) are too few to judge. **At level 40 every mate fell** (15 of 15; the six that were timed after 4 to 6 minutes): they come with ten meals, eat them in two minutes in a raiders' camp and fought on without; since then §2.4, 5.
**With mates who know when to stop** (same day, fresh realms 641-644, 30 minutes; mean of the four, spread in brackets):
| Level | Mates | xp | gold | gear | How long they stayed |
|---|---|---|---|---|---|
| 20 | 1 | 1.34 (1.08-1.70) | **1.38** (1.18-1.68) | **0.91** (0.59-1.25) | to the end, 4 of 4 |
| 20 | 2 | 1.23 (0.88-1.72) | 1.29 (0.99-1.74) | **0.83** (0.50-1.50) | to the end, 8 of 8 |
| 40 | 1 | 1.08 (0.87-1.47) | 1.11 (0.90-1.49) | **0.93** (0.63-1.10) | 1 of 4 to the end, 3 home after 3 to 8 minutes |
| 40 | 2 | 1.01 (0.66-1.64) | 1.06 (0.74-1.67) | 1.06 (0.93-1.23) | 2 of 8 to the end, 4 home after 3 to 7 minutes, 2 parted at 12 |
| 55 | 1 | **0.60** (0.23-0.98) | **0.68** (0.38-0.98) | 1.08 (0.64-1.40) | to the end, 4 of 4 |
| 55 | 2 | **0.80** (0.23-1.94) | **0.76** (0.45-1.40) | 1.28 (0.94-1.88) | to the end, 8 of 8 |

No mate fell: 0 of 36, nor in the two minutes after they left. (The pair that parted at 12 minutes, found at the final gate: the **player** fell at 8, woke in the town and did not come back within the 240 s of §2.3. The bench never saw a player's fall, whose health is whole again in the same tick; it counts them now, so `falls: 0` in older rows says nothing.) **Gear at level 20 is under the floor for the second time**, on other realms: no longer read as chance; why is not known. **Level 55 says nothing of the pay**: the ground is 1,200 tiles off, and the bench's player loses the way; in 5 of 8 runs with company, and 1 of 4 alone, none of the kind was ever near.
**The realm**: 12 places (§2.7), taken all day at 1.35, give 12 x 0.35 x 2,200 = 9,300 g/h, **+3.2%** of the 288,000 that come in: the worst case. No new source: `monster gold`.

### 2.6 A named beast, and what is remembered
**Health**: +60% for each mate who struck it (`ELITE_HP_STEP`, +50%, stays for further players). **Hackthorn bursts on every second coat** instead of every third with two or more of a company on it: coats fall at 6.5, 17.5 and 28.5 s, so a company meets the burst and a lone player as today.
| Hackthorn, at its level (30) | Alone | One mate | Two |
|---|---|---|---|
| Lasts | 32 s | 26 s | 23 s |
| Deals in that time, in healths of one person | 1.48 | 1.18, over two | 1.09, over three |

**The outing ends**: tally: at twelve; beast: when it falls, or after 15 minutes without a blow on it; both: after 45 minutes, when you press *Part ways*, or when the last mate is gone. At twelve or at the fall, mates stay 120 s.
**Written at the end**, if a mate was with you 3 minutes or struck the named beast: bond +8 (`BOND.partyPlayer`), **once a realm day for each pair** (kept in `PlayerState.companyDay`: the day and everybody it was given for, begun again each day, 500 at most; the twelve rows forget, this does not); a row of `PlayerState.company`; for a named beast a line of the mate's `deeds`: "Brought down Hackthorn with {p}."
**A friendship with a player does not wear out**: on the realm, a bond with a player that has reached 25 never *fades* below 25 (deeds against them still lower it).
**The card says the way**: *Mara is warm to you. About 3 more outings to a friendship.* Steps 8 (warm), 25 (friend), 60 (devoted); outings = `ceil((step - bond) / 8)`; past 60: no line. A word and a count, never the number.
**The greeting**: on a later realm day, the player in the town 5 s, the mate live within 10 tiles, bond 0 or more: one whisper, once a row, one a visit in all.

### 2.7 Limits
| Limit | Value |
|---|---|
| Out with players, whole realm | **12** until measured |
| With one player | 2; one only when 10 or more are out |
| Asking | once in 3 s; a second mate only for the same outing, before it is done |
| Company sent by the realm (`folk.ts` 1421) | mates **do not count** among its 4, nor in its 14: the road stays peopled |
| Lines | from a real event; one free remark in 20 s; joining, warnings, partings always. Heard by the player alone |

### 2.8 The wardens' card: three rows, one button each
A **company row** is `{Name}: {why}`, sub `level 19 · hunter`, button **Ask {Name}**. It names one person; the second comes up when the first has been asked. The first case that applies:
| Case | Row 1 | Row 2 | Row 3 | Gives way |
|---|---|---|---|---|
| a tally runs, under twelve, and somebody would come | the tally | **company for it** | beast 1 | beast 2 |
| no such row; beast 1 is up and somebody would come for it; there is a tally row | the tally | beast 1 | **company for it** | beast 2 |
| the same, no tally row | beast 1 | **company for it** | beast 2 | beast 3 |
| nobody would come, two are with you, or it is done | as today | | | nothing |

The tally and beast 1 never give way; the lowest beast does. Beast 1 and 2 are the card's own order today. On the board's slate (*Beasts and tally*) nothing gives way: each row with company has its row right under it. Parting is in the frame only.

### 2.9 Economy
| Flow | Today | After |
|---|---|---|
| Faucets | `monster gold`, `tally` | the same two lines; `monster gold` +3.2% at worst |
| Sinks | upkeep, repair, taxes | unchanged; mates' gear wears by real blows |
| Goods | | mates' finds reach the book at their first errand |
| What `diag` and the realm's status show | | gold in within 4%; crafts and trades within 7% and 5%; a `band` row: out now, outings, how they ended, minutes |

The worst case above is of companies alone on their beasts. Several on one beast bring in no more than one of them alone would (§2.5, the bound): there is nothing to gain by gathering companies round one.

## 3. Build plan of version one

### 3.1 What is in the code today
| File | What matters |
|---|---|
| `realm/folk.ts` | `errand` (702) rolls **only as the last errand ends**; `second`, `liveStep` (1185), `fight` (1300), `free` (no beast a player struck), `company` (1421), `holds`/`owe`/`payRest`; `plan` 2 a tick for all |
| `sim.ts` | `folkStep` 2042; `onAgentKill` 1381; `rewardAgentKill` 1404; `session` 1951 |
| `game.ts` 1187, `shares.ts`, `elites.ts` 150 | `killPayees`; `scaleForPlayers`; `onEliteDeath` gives the whole spoils to each payee |
| `behaviors.ts` 380, 2374 | `THORN_BURST_EVERY` |
| `parties.ts`, `ui/partyui.ts` | solo; closed on the realm (`CLOSED_PARTY`). **Not touched, not used**: a page's `gs.social.party` and `.invite` stay null there |

### 3.2 The pieces
```
realm/bandkit.ts    types, numbers (no behaviour)        data/bandlines.ts        words
realm/bandrules.ts  who may, why, pay, steps (pure)      townanswers/company.ts   the row
realm/bandtrail.ts  the trail (pure)                     ui/bandui.ts             frame and end card
realm/bandfoe.ts    whom to strike (pure)                realm/bandmemory.ts      company rows, bond, greeting
realm/band.ts       class Band: offers, an outing's life, orders, the mirror
```
`sim.band: BandLink | null`, null in solo, on a page and while `REALM_OPEN.party` is false; `startFolk` makes it. `Band.tick` runs right after `folk.tick` (`game.ts` 2215). It draws from its own `RNG(hash(seed, 'band'))`, acts for the realm, reads a character by `charOf`, and speaks or pays inside `withActor(player)`: `heardBy` then says `them`, `server/seats.ts` stays as it is.

### 3.3 Every shape, closed in wave 0
```ts
// ---- realm/bandkit.ts
export const BAND = { most: 12, each: 2, thin: 10, look: 5, good: 35, draws: 6, near: 14, active: 20, apart: 240, still: 20, bored: 300, after: 120, long: 2700, idleBeast: 900, trail: 64, jump: 24, reach: 12 } as const;
export const OTHERS = 0.3;                                           // §2.5
export const MATE_HP_STEP = 0.6;
export type Key = 'tally' | `beast:${string}`;
export type Why = 'way' | 'beast' | 'friend' | 'before' | 'fight' | 'coin';
export interface Offer { key: Key; n: number; name: string; lv: number; pers: Personality; why: Why }   // n of 'a<n>'
export type MateDoing = 'coming' | 'with' | 'fighting' | 'sitting' | 'waiting' | 'resting' | 'leaving';
export interface MateRow { n: number; name: string; lv: number; hp: number /* 0-100 */; far: number /* tiles */; doing: MateDoing }
export interface EndMate { name: string; kills: number; gold: number; bond: string /* opinionLabel */; next: string | null; more: number; fell: 0 | 1 }
export interface EndCard { id: number; key: Key; mob: string; secs: number; kills: number; xp: number; gold: number; gear: number; mates: EndMate[] }
/** gs.band: the player's own, once a second when it changed; null: the switch is off. */
export interface BandMirror { run: { key: Key; mob: string; done: 0 | 1; mates: MateRow[] } | null; offers: Offer[]; end: EndCard | null }
export function setBand(g: Game, m: BandMirror | null): void; export function bandOf(g: Game): BandMirror | null;   // a page's copy
export type AskWord = 'ok' | 'gone' | 'full' | 'blocked' | 'none';
/** A stored errand: `at` only for a ground (a counter's tile is chosen when they go). */
export interface Drawn { act: Act; at: [number, number] | null; yields: string }
export type Order = { do: 'walk'; path: [number, number][]; pace: number } | { do: 'to'; at: [number, number]; pace: number }
  | { do: 'strike'; m: Monster } | { do: 'eat' } | { do: 'sit' } | { do: 'stand' };
/** What the rest of the game asks of a company. */
export interface BandLink {
  tick(dt: number): void;
  has(a: AgentState): boolean;                          // from the yes to the parting
  order(a: AgentState): Order;                          // asked each tick for a live mate
  pay(m: Monster, killer: Ref): ReadonlyMap<Ref, number> | null;     // who of a company is paid, and their weight; null: none struck it
  strikers(m: Monster): number;                         // of the company on it: health step, Hackthorn
  hold(a: AgentState): boolean;                         // their log-off waits for the fight (60 s at most)
  killed(m: Monster): void; fell(ref: Ref): void; gone(ref: Ref): void;
  earned(ref: Ref, xp: number, gold: number, gear: number): void;
  ask(key: string, n: number): AskWord; part(): AskWord; seen(id: number): AskWord;   // the acting player's ops
  view(ref: Ref): BandMirror;
}
/** What a company asks of the bodies: Folk has it, a test fakes it. */
export interface BandBodies {
  drawn(a: AgentState): Drawn;                          // draws it the first time, then the same one
  stay(a: AgentState, until: number): void;             // their stop is stretched: they set out for nothing
  idle(a: AgentState): boolean;                         // could leave now (§2.1, the body's part)
  join(a: AgentState): void; free(a: AgentState): void; // §2.2
  live(a: AgentState): boolean;
  straight(a: AgentState, to: readonly [number, number]): [number, number][] | null;
}
// ---- realm/bandrules.ts
export interface Ground { key: Key; at: [number, number]; mob: string; lv: number }
export interface Candidate { a: AgentState; cl: number; idle: boolean; near: boolean; left: number; worst: number; bond: number; before: boolean; drawn: Drawn | null }
export function mayCome(c: Candidate, g: Ground, playerLv: number): boolean;      // the first list of §2.1
export function whyCome(c: Candidate, g: Ground): Why | null;                     // the table; needs `drawn`
export function rank(why: Why, dist: number): number;                             // smaller first
export function isActive(now: number, lastBlow: number, d: number, hp: number): boolean;
export function weightOf(n: number): number;
export function wholeFor(m: { regional: boolean; level: number }, lv: number): boolean;
export function nextStep(bond: number): { name: string; more: number } | null;
// ---- realm/bandtrail.ts
export interface Trail { x: Int32Array; y: Int32Array; n: number }                // ring of BAND.trail; n written in all
export function newTrail(): Trail;
export function mark(t: Trail, x: number, y: number): 'same' | 'on' | 'cut';
export function placeOf(t: Trail, i: 0 | 1, open: (x: number, y: number) => boolean): [number, number];
export function wayTo(t: Trail, from: [number, number], place: [number, number], straight: (to: [number, number]) => [number, number][] | null): [number, number][] | null;
// ---- realm/bandfoe.ts
export interface Foe { m: Monster; d: number; at: Ref | null /* whom it is after */; byPlayer: boolean; byOther: boolean; kind: boolean /* the outing's */; taken: boolean /* by another mate */ }
export function pickFoe(me: { id: Ref; cl: number }, p: { ref: Ref; hp: number /* 0-1 */; fought: number /* s ago */; foe: Monster | null }, list: readonly Foe[], key: Key): Monster | null;
// ---- realm/bandmemory.ts: the only writer of PlayerState.company
export type CompanyRow = [who: number, runs: number, key: 'tally' | 'beast', mob: string, day: number, told: 0 | 1];
export function mendCompany(raw: unknown): CompanyRow[];                          // 12 at most, a bad row dropped
export function remember(g: Game, a: AgentState, key: Key, mob: string, now: number): { label: string; next: string | null; more: number };
export function greet(g: Game, here: readonly AgentState[], now: number): void;   // once a second, the acting player
```
| Saved | Owner | Rule |
|---|---|---|
| `PlayerState.company?` (12 rows, 0.4 kB) | `bandmemory.ts` | optional, mended on load, **no `SAVE_VERSION` bump**. If *Regulars* (`crowds.md` §5b) is built, it reads this |
| `AgentState.bonds`, `.deeds` | `bonds.ts`, `sim.recordDeed` | as today |
| outings, offers, stored errands, the end card | nobody: runtime | a restart ends outings; nothing is held in one, nothing is lost |

**On the wire**: `gs.band`, about 300 B a second in company, offers only at the card or the board, nothing otherwise; the bodies already come with `fk`. Ops: `bandAsk [text, idx]` (near the wardens, as `tallyTake`), `bandPart []`, `bandSeen [idx]`. The server finds offer, beast and ground itself: a page sends a key and a number. Never sent: a bond's number, a session's end, a purse.

### 3.4 Who owns what one might forget
| Thing | Owner |
|---|---|
| The end card's numbers | `band.ts` counts them (`earned`), sends `end` until `bandSeen` or 10 minutes |
| The end card and the frame on the screen | `ui/bandui.ts` (B1.7) |
| The bond's words on it | `bandmemory.ts` returns them |
| Taunt, mend, roles | cut |
| The 10 s, 14 tiles, `n` | `band.ts` keeps the last blows (`killed`, `order`), `bandrules.ts` judges |
| The mates' sitting pose | `Doing` 0 (stands) in version one: no new sprite |

### 3.5 Cost
Today: tick p95 2.04 ms, p99 2.59 (4 players, 50 live). Allowed with 12 mates and 16 players: mean +0.2 ms, p95 under 10, p99 under 25; a view +0.4 kB/s. An outing is looked after once a second in turn; `order` is a few comparisons a tick, foes looked for every 0.5 s within 16 tiles; offers only for players at the card. **Measured at 800 people** (v0.225.0, 352 online, 16 players, 10 mates, a busy PC): the company's own share 0.29 ms a tick (0.17 of it choosing a foe among the realm's 3,945 beasts, twice a second a mate; the next thing to spare), the whole tick p95 6.3 ms, p99 8.2; a view no heavier.

## 4. Tickets
All paths under `src/game/` unless said. **Each ticket goes green alone**: wave 0 leaves `tests/band-kit.ts` with `FakeBodies` (a map of places and stored errands), `FakeBand` (fixed answers) and `mirror()` (a `BandMirror` with two mates, offers and an end card). No two tickets of a wave share a file.

**Wave 0 · B0 · gameplay-programmer, BUILD, alone.** Every shape of §3.3 with bodies that answer *nothing*, and the one-line hooks, so that no two later tickets need the same file:
`realm/bandkit.ts`, `bandrules.ts`, `bandtrail.ts`, `bandfoe.ts`, `bandmemory.ts`, `band.ts`, `townanswers/company.ts`, `data/bandlines.ts`, `ui/bandui.ts` (empty bodies) · `sim.ts` (`band` field; `session` asks `hold`; **`folkStep`: whoever `band.has` books only §2.2's list, `paid()` cleared**) · `realm/folk.ts` (`startFolk` makes the `Band`) · `game.ts` 2215 (`band.tick` after `folk.tick`) · `ops.ts` (3 ops) · `townkit.ts` (`CardOp`) · `socialops.ts` (`freeSeat` → `gone`) · `state.ts` (`company?`) · `data/realmclosed.ts` (`party: false`) · `server/viewer.ts` (`band` key) · `net/realmview.ts` (`setBand`) · `main.ts` (`mountBandUI`) · `tests/band-kit.ts`, an `it.todo` file for each ticket.
Tests `band-seam`: switch off, the realm's messages and a 10-minute state are as before; both solo simhashes equal; with `FakeBand`, `folkStep` books nothing for a mate and all for the others.

**As built (B0)**, beyond the list above, so that no two tickets need the same file: `save.ts` calls `mendCompany` · `ui/townsfolk.ts` tells the yes and the no of `bandAsk`, with the name (B1.8 only draws the rows) · `contracts.ts`, `needs.ts`, `merchants.ts` pass over whoever `band.has` (the board and schemes moved a mate's gold outside `folkStep`; B1.5's tests need it) · `sim.ts` and `game.ts` already tell `gone`, `fell`, `killed` (B1.4 adds `pay`, `strikers`, `earned`) · `bandrules.ts`: `wholeFor` and `nextStep` are done, B1.4's and B1.9's tests stand on them (B1.1 tests them) · `bandlines.ts`: `WHY_WORDS`, tones, moments, `bandLine`, one line each (B1.6 writes the rest) · `Folk.free(a, m)` is now `unclaimed`, `straight` is open.

**Wave 1 (nine in parallel)**
| | Role | Files | Tests |
|---|---|---|---|
| B1.1 | builder | `realm/bandrules.ts` | `band-rules`: each bar of §2.1 alone; each reason, and their order; no reason: null; weights 1 to 5; whole at 5 levels over, not at 6; steps at 0, 8, 24.9, 25, 60 |
| B1.2 | builder | `realm/bandtrail.ts` | `band-trail`: round a house, over a bridge, a cut at 25 tiles, never through a corner, a full ring |
| B1.3 | builder | `realm/bandfoe.ts` | `band-foe`: rules 1 to 4 of §2.4, one test each; one each with three foes; nobody's: null |
| B1.4 | gameplay-programmer | `shares.ts`, `game.ts` (`killMonster`), `elites.ts`, `behaviors.ts`, `sim.ts` (`payMate`, elite kill by weight) | `band-pay` with `FakeBand`: each cell of §2.5's second table; an outsider as today; health +60% a mate; burst on coat 2 with two, on 3 alone; without a company no rng draw more than before |
| B1.5 | gameplay-programmer | `realm/folk.ts`: `errand` split into draw and go; `BandBodies`; orders obeyed at the top of `liveStep`; `second` leaves a mate to the company; `company()` | `band-body` with `FakeBand`: **the must-have**: 10 minutes in each phase (coming, walking, fighting, sitting, waiting with nobody near), gold and goods move only by pay, upkeep, kit, food; joining from a counter's line, a bench, a stop: debts booked once, place free; parting: a trade, on foot, then the stored errand; mates not counted among the 4; no `Band`: a seed's hour is the same as before |
| B1.6 | narrative-designer, then data-clerk | `data/bandlines.ts`: joined (by `why`), too hurt, fell, twelve, beast down, rare find, sits, bored, warns, parts, greeting (tally, beast); 6 lines each, 3 tones where it is a person's | `band-lines`: slots filled; 90 characters; none of the words kept off the screen; nothing `CLOSED_TALK` hides |
| B1.7 | ui-ux-designer | `ui/bandui.ts`: frame (names, health, doing, tiles, *Part ways*), one chip on a phone; end card; buttons of 44 px | `band-ui` with `mirror()`: draws, folds, an op a press, the card once; banned words absent |
| B1.8 | builder | `townanswers/company.ts`, `townanswers/road.ts` (`wardens`), `ui/slates.ts` | `band-card`: the four cases of §2.8 row by row; three rows at most, one button each; the slate |
| B1.9 | builder | `realm/bandmemory.ts`, `bonds.ts` (the floor of 25, realm and players only) | `band-memory`: once a day a pair; 13th row; a broken field; an old document; 40 log-ins leave 25, and 24 fades; the greeting: later day, once, not at bond -1 |

**Wave 2 · B2 · gameplay-programmer, BUILD (subtle), alone**: `realm/band.ts`: offers and their 35 s, asking, orders, ends, `earned`, `view`. `band-life` with `FakeBodies`: every way an outing ends (§1, §2.6); limits 12, 2 and 1; a name kept 35 s; gathering or crafting is not *still*; the card's sums equal what was paid.
**As built (B2)**: `EndMate.kept` (written down: only then the card says they will remember) · `BandLink.blow(ref, m?)` on every blow, `earned(…, item?)` for the rare find, `together(a, b)`: a last blow between two who are out together is no theft (`bonds.ts` took 6 from a mate for the player's) · `remember(…, done)`: an outing cut short is a row already told, no deed, no greeting · an error costs its outing only (`onFolkError`, 'band') · a second mate only for the same outing · names: 120 s in one go, then 60 s free · an outing nobody arrived for has no card · nothing of it is saved: after a restart everybody is their own. `band-evening` plays it on real bodies with 16 people, one and two mates, the tally from six; `server-band` on a host.

**Wave 3 · B3 · gameplay-programmer, BUILD, alone: the joining ticket.** May mend `band.ts` and `folk.ts`. `band-evening`: §1 played whole on `peopled(320)`: tally taken, offer read **from the wire**, asked, walked 200 tiles, twelve down, sat, parted, sold on foot, stored errand done, card, next day's greeting; the same for a named beast; the player falls and comes back. All members' gold and goods equal the ledger to 0.01 g. `server-band`: two players in the realm, the second hears and sees nothing of it; a dropped connection; bad arguments. The bar of §2.1.
**As built (B3)**: `band-stage` plays an evening as a page would (the card read from `mirrorFor`, presses through the ops) on 320 people; `band-evening` (tally) and `band-evening2` (named beast, and what comes in the middle) are it on real days, two seeds each on GitHub, all five with `DIAG=1`; `band-bar` is the bar of §2.1 with its numbers. Mended: a mate told anything but to fight steps off a beast's mark, and leaves a war banner be (`sidestep`'s `fights`) · one who was named and found no way keeps the errand they had drawn (`Folk.off`) · a beginner's card: a beast too strong is out before the company's row goes in, and that row is no beast's. Known: out of every player's sight they sell by the coarse step, as everybody unseen does, not at the counter.
**When the larger realm (feat/larger-realm) comes in**: `errand`'s no-room-in-town rule belongs in `go`, not in `draw` (whoever is named has only drawn; the town may have room by then): `const out = (act === 'craft' || act === 'idle') && this.full() ? this.wayside(a) : null`, then `send` and `apart`. The merge itself puts it in `draw`, and tsc says so. The one textual conflict is `needs.ts`: take the larger realm's loop, with `if (!a.online || g.sim.band?.has(a)) continue;`. Tried so: types clean, the band tests pass. **Main at v0.224.0** also touches `folk.ts` (`startFolk`: keep both lines), `sim.ts` (`onAgentEliteKill`: keep the `* w` and `!last`, take `drawn`; the fall: `fell(a, m.def.name, at)`, then `band?.fell`), `net/realmview.ts` (imports: both) and `bonds.ts` (not looked at). **Done on v0.225.0 (2026-12-23)**: the player's notes on beasts fill from what falls for them, once a kill they are paid for; the unique a kind carries is rolled by the weight, as the special is (no roll, no dry kill). 800 people: the bar of §2.1 is 0.96 (5 seeds, levels 5, 20, 40). Never import `behaviors.ts` in `realm/folk.ts`: the solo hash changes (`Sim.offMark`).
**Wave 4 (three in parallel)**: B4.1 engine-programmer, `scripts/bandbench.ts`: the gate of §2.5, `r2livebench` with 12 out, `diag`. B4.2 qa-tester with shot-checker: 3D, `?2d`, phone, night. B4.3 critics play it. Then game-designer moves the weights if needed; **the switch turns on last**.

If a night is short, B1.9 is never what is cut: B1.7's folding and the slate of B1.8 go first.

**Accepted when**: the bar of §2.1; `band-evening` on 5 seeds; stuck (over 8 tiles behind while you walk) under 5% of the time; the gate of §2.5; §2.9 and §3.5; solo byte for byte.
**Watch for two weeks**: looks that named somebody, and asks; how outings end (over a third *apart*: the walking is wrong); minutes; reasons by share (one over 60%: the others are dead); xp and gold an hour with and without; greetings said.

## 5. Later, in this order (no tickets; each gets its own pass)
| # | What | Already settled |
|---|---|---|
| 1 | **Work side by side**: gatherers beside you | each their own node; nothing shared; the reason is the drawn errand again |
| 2 | **Adventurers ask you** | after 3 kills of yours and 2 of theirs within 16 tiles; one offer in 10 minutes, *Not today* until the next realm day; and asking by hand somebody who may **refuse**, with the true reason (rival, tired, worn gear, other plans) |
| 3 | **Two players** (up to five in all) | any distance to invite, 30 s, 44 px; one pending offer a player; one beast counts for each; nobody is moved; an adventurer never decides for a player; the gate again for 4 and 5; 2 minutes' place on a lost connection; also a company kept from one outing to the next |
| 4 | **A quest's step** | no quest may *require* company |
| 5 | **The ground**: to hunt on without a tally | ends at 80 tiles away |
| 6 | **The road**: a parcel or a pinned place over 200 tiles away | the fee stays the carrier's |
| 7 | **Supper seats**: who went out together sits together | `Folk.sup` takes them first |
| 8 | **`/p`** | cleaned as world chat; reaches the company only |
| 9 | **Marks on the map and at the screen's edge** | needs places of those out of view, twice a second |
| 10 | **Roles**: warden, mender, striker by worn gear | solo's `ROLE_TUNE`; the gate of §2.5 again |

Not planned: rolling for a mate's loot, bringing a mate to you, choosing goods to share, named beasts killed by adventurers alone. Rifts and bosses at their lairs are the roadmap's next line and will use §2.5 and §2.6.

## 6. What was ruled, and where it is
| Must-have | Answer |
|---|---|
| 1. Only people who would say yes, with a true reason | §2.1; refusals wait for §5, 2 |
| 2. The next errand drawn at the offer and stored | §2.1, `BandBodies.drawn`, B1.5 |
| 3. No act, no trade in any phase; a trade on foot at the parting | §2.2; B0 (hook), B1.5 (tests), B3 (ledger) |
| 4. One weight, elites, named beasts, the gate | §2.5; B1.4, B4.1 |
| 5. Health 60%, Hackthorn's second coat | §2.6; B1.4 |
| 6. "Still" | §2.3; B2 |
| 7. A friendship keeps its 25; the way to the next step | §2.6; B1.9, B1.7 |
| 8. Twelve out; `company()` | §2.7; B2, B1.5 |
| 9. Words kept off the screen | top of the file; tests in B1.6, B1.7 |
| 10. Shapes, wire, owners, three rows, green alone, joining ticket | §3.3, §3.4, §2.8, §4 |
| 11. Road camps and `quests.ts:348` | **no bug**: camps never run on the realm, and the quest (`q_bread_bristles`) is in `REALM_CLOSED_QUESTS` (`src/data/quests.ts:1060`), never offered there; what waits on it opens without it |

**Doubts**
- **The pay rests on "one each".** On single beasts two people earn less than one (0.87). If the bench shows under 1.0 at level 10, the weight of two goes to 0.70 before anything else.
- **A parting trade, then the stored errand**: a stored ground may be 45 minutes old. It is only a place to work; nobody is told it is fresh.
- **The bar of 80%** is by hand. If it fails: draw 10 a look instead of 6, never a looser reason.
- **Rule 7 and the cap of 8 bonds**: a friend at 25 can still be pushed out by eight stronger bonds (`adjustBond`). Left as it is; counted in B1.9's test, not mended.
