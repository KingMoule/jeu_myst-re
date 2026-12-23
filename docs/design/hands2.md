# Hands 2: a solo economy that holds after three days

Pillars 2 (player-driven economy) and 3 (many paths to power). For the player: what is scarce gets made, what they
gather finds a buyer, and money keeps its worth. Everything below is solo; the shared realms (`g.chunked`) keep their rules.

## 1. The problem in numbers
Unmodified main, 72 h away in 6 h catch-ups plus 3 live minutes. Tuning seeds 7, 11, 23, 42; fresh seeds 101, 202, 303, 404.
"High" = mean traded price of the last 2 h above 2.7x base, "low" = under 0.45x, of 152 goods.
- **Tails:** high 43.8 / 42.0 (tuning / fresh), low 37.3 / 40.0. Beliefs are clamped at 3x base and near the vendor's floor, so
  these goods sit at the two walls: the market no longer says anything about them.
- **Purses:** gold in 13.4M, out 6.1M (both sets). Monsters pay 62%, the vendor 34%. The sinks are deaths (48%) and
  upkeep (40%) (seed 7 digest). Median purse 1.1k at 6 h, 8.2k / 8.9k at 72 h by this script; `scripts/balance.ts` reads 18.4k on
  seed 7, where this script reads 11.1k after its live minutes. The gap is not explained: G1 settles it.
- **Works:** all four done at 72 h on 4 of 8 seeds, and on 8 of 8 with release 1 on. Then the sink is gone for good.

## 2. Release 1: work follows price, and the settled buy what is cheap (the must-have)
**Rule A, work follows price.** The v0.226.0 rule, as shipped for `folk`, also runs in solo: `gatherSkill`, the offline hunt
pick, rows, trap lines, and `payingRecipe` at 0.75. No new numbers.
**Rule B, households.** At the end of a market visit's buying (just before gear shopping), an adventurer with more than
2,000 gold tries up to 6 random goods (`ROLL_MATS`) and bids for at most 3 that are not among their needs and trade at 0.6x base
or less: price 0.6x base, quantity = min(200, 2% of purse / price). At their next visit, what those bids brought is used up
(only what was bought, never what they gathered). Unfilled gold comes back with the stale orders, as today.

Measured prototype, means of 4 seeds at 72 h:

| | high | low | 0.6-1.7x | gold in | out | vendor in | median purse | p90 | top 10% hold | beginner sells at |
|---|---|---|---|---|---|---|---|---|---|---|
| tuning, before | 43.8 | 37.3 | 52 | 13.43 | 6.09 | 4.4 | 8.2k | 78.7k | .58 | .94 |
| tuning, A only | 17.5 | **45.8** | 73 | 12.87 | 5.92 | 4.37 | 2.4k | 60.2k | .83 | .55 |
| tuning, B only | 42.0 | 4.0 | 74 | 11.31 | 4.82 | 2.73 | 9.2k | 51.9k | .53 | 1.09 |
| **tuning, A+B** | **24.0** | **2.5** | 87.5 | 10.61 | 4.55 | 2.15 | 3.2k | 35.1k | .77 | .98 |
| fresh, before | 42.0 | 40.0 | 52 | 13.44 | 6.10 | 4.52 | 8.9k | 65.7k | .585 | .86 |
| fresh, A only | 15.3 | **50.5** | 70 | 12.76 | 5.92 | 4.39 | 2.3k | 53.6k | .83 | .65 |
| **fresh, A+B** | **20.3** | **3.5** | 87 | 10.30 | 4.42 | 2.12 | 2.4k | 26.6k | .78 | 1.01 |

How to read it:
- **A alone fails the brief.** It cuts the high tail by 60% but moves the hands onto goods nobody uses. Nine variants of A
  (crafts weighed otherwise, makers stocking dear inputs, skipping cheap outputs, resting, a steeper pull) were tried on the
  tuning seeds: low stayed at 40-48, never below main. Supply rules cannot create demand.
- **B needs A too:** alone it leaves the high tail at 42.
- **Part of B's result is built in.** A standing bid at 0.6x base lifts the traded price over the 0.45x line by itself. The evidence that
  it is more than the yardstick: the vendor faucet halves, and beginners sell raws at 1.0x instead of 0.65x.
- B gives back some of A's high tail (17.5 to 24.0; 15.3 to 20.3).
- B's numbers (2,000 / 0.6 / 2% / 200 / 3) are first guesses, run at one setting. Fresh seeds were run once for the final A+B.
- Costs: the top tenth hold .78 of the gold against .585 (cause not examined; release 2 is aimed at it). At 6 h a
  beginner's raws fetch .69 / .65 of base against .97 (fresh, before), and their purchases at 72 h cost 1.26x base against 1.01 (fresh). Run time about +13% for A; B not timed.
- Gold in minus out falls from 7.3M to 5.9M (fresh), because less is dumped on the vendor.

**Seen in the world.** Deed line: "Bought in 40 pine logs for the house." Chat bank `household`, fired only when a real household
bid has filled, at most one in twenty. No new panel in this release.

## 3. Release 2: the upkeep of a large purse
`upkeep` takes 4%/h of gold above 500, from adventurers only. Add a second band: **8%/h above 10,000**. The player never pays it.
On top of A+B (tuning seeds only): out 4.55 to 5.97M, sum of purses 3.44 to 2.28M, p90 35.1k to 29.8k, top tenth .77 to .67, median
unchanged (3.2k, 3.3k), high 22.3, low 3.8. Gold in still exceeds out by 5.1M, so this slows the growth and does not
stop it. The other lever is the monsters' gold (7.9M, the largest faucet), which the player also earns: touch it only in
a balance pass of its own, at most 10%. Needs fresh seeds before it is built.

## 4. Release 3: works that wear
**Not prototyped; a proposal.** A finished work stays standing and keeps its effect and its names, but wears: each day it asks
for upkeep stone and timber worth about 5% of its first cost, laid by masons and benefactors through the existing `lay` and
`benefactorTick`. Unpaid wear only changes its look and stops new names; the effect is never lost (nothing owned is
taken away). Target: 0.1-0.2M a day in fees and goods. The PLAN ticket measures it first.

Order: 1, then 2, then 3, each its own release, with at least a night of play data between them.

## 5. The economy gate (every release)
Tune only on 7, 11, 23, 42. Then one run on four seeds never used before (505, 606, 707, 808 for release 1; 101-404 are now
spent). A miss on fresh seeds goes back to design; it is not retuned on them. Means of 4 at 72 h, paired with main:

| | bound for release 1 |
|---|---|
| high tail (>2.7x) | at most 28, and no seed above 32 |
| low tail (<0.45x) | at most 10 |
| low tail with household bids' own trades left out of the mean | below main (not measured yet: the check on §2's built-in part) |
| vendor gold | at most 60% of main |
| monster gold | within 15% of main |
| gold in minus out | not above main |
| median purse | 1.5k to 9k at 72 h; at 6 h within 15% of main |
| top tenth's share | at most .85 (release 2: at most .72) |
| beginner's raws (pine log, copper ore, minnow, dawnpetal, hide) | at least .60 of base at 6 h, .85 at 72 h |
| beginner's purchases (first potion, minnow, copper bar, rootstew) | at most 1.4x base at 6 h, 24 h and 72 h |
| catch-up time | at most +20% |

Also: 2 live hours on two seeds (this ticket ran only 3 live minutes), and `DIAG=1 npx vitest run tests/diag.test.ts`.

## 6. What an old save meets
Measured on the tuning seeds: 72 h under main's rules, then A+B switched on. High 43.8 to 32.5 after 6 h and 24.5 after 24 h; low 37.3
to 3.3 and 3.5. For a day the realm pays a little more than new: beginner's raws 1.40x base at 6 h, 1.12x at 24 h; their purchases
1.38x and 1.25x. The same extra day under main's rules was not run, so purses are not compared. No real old save was loaded: H5 does.
Nothing saved changes meaning: `AgentState.house?` (what is on order for the house) is optional, so no `SAVE_VERSION` bump. The
player's gold, goods, orders and listings are untouched. Their raws sell better; goods they hoarded at 3x base will fall.

## 7. Older pins
New file `src/data/hands.ts`: `export const HANDS = { solo: true, house: true, houseMin: 2000, housePrice: .6, houseShare: .02, houseQty: 200, houseKinds: 3, houseTries: 6 }`.
With `solo` and `house` false **no die is rolled and no branch taken**, so recorded hashes hold as they are.
`tests/before-hands2.ts` (pattern: `before-beasts.ts`) sets both false and is imported FIRST by every test that pins a solo hash. Never
re-record an old pin. `before-ml4.ts` and `before-beasts.ts` import it, which covers their users; the ticket below finds
the rest by running them. Folk realms: rule A is already theirs; rule B stays off there (`!g.chunked`) and their pins must not move.

## 8. Swarm tickets, release 1
Wave 1 (parallel, file-disjoint):
- **H1 `builder`, sim** (`src/data/hands.ts`, `src/game/sim.ts`, `src/game/state.ts`). Getter `priced = !!this.folk || (HANDS.solo &&
  !this.g.chunked)`; replace `this.folk` by it only at the five sites of rule A (`pickRecipe`'s 0.75 branch, `gatherSkill`, the offline
  hunt pick, rows, trap lines). Rule B as in §2: use up before `staleOrders` is taken (bought = asked minus what still rests),
  bid before `// gear shopping`. Emit the deed and chat of §2.
- **H2 `data-clerk`, text** (`src/data/names.ts`, `src/data/chatbank.ts`: its fields and lines, as `granaryseason` does): bank `household`, 12 lines with `{qty}` and `{mat}`.
- **H3 `builder`, measuring** (`scripts/handsgate.ts`): args seeds and hours; prints every row of §5 for `HANDS` off and on, pass or
  fail; clock and `Math.random` pinned as in `scripts/balance.ts`; explains or removes the purse gap of §1 (**G1**).
Wave 2 (after H1):
- **H4 `builder`, pins** (`tests/before-hands2.ts`, imports in the pinned tests). Start with `s33-save`, `s33b-save`, `s34-save`, `s34b-save`,
  `s34c-save`, `s35-save`, `s35b-save`, `s35b-panel`, `s36b-camps`, `qa_s34c`, `qa_s35a`, `server-s36-pins`, `server-s36b-pins`. A pin that moves with the
  helper on is a bug in H1.
- **H5 `builder`, tests** (`tests/hands2.test.ts`): off = same hash as main; a dear good draws more gatherers than a cheap one;
  a household uses up only what it bought (gathered stock intact, nothing for an unfilled bid); no bid under 2,000 gold, for a needed
  good, or for a `NO_ROLL` good; gold is conserved over bid, fill and refund; a save and load between two visits keeps `house`; an existing old-save fixture loads and runs 6 h;
  a chunked realm never bids.
- **H6 `test-runner`**: economy tests that may move with the dice: `econ5` (its seed was picked), `economy`, `qa_residents_econ`,
  `qa_townlife_econ`, `works`, `workingworks`, `stonewright`, `s35-works`, `workstages`, `pop2scale`. Report each move; the designer judges, nobody loosens
  a bound to pass.
Then the gate (H3, fresh seeds once), REVIEW, `qa-tester`.

**Watch after release:** the high tail in the digests, the first hour's sale prices, complaints of goods "always bought out", top purses.
**Out of scope:** the live hunt, trap and farm picks (they keep today's rule), the belief clamp, vendor floors, monster gold, the realms.

## Producer's note (2026-12-23)
Not greenlit yet: the panel (`critic-editor`, `critic-sim`, `critic-skiller`) sits before H1. Two points to settle first:
- The gate's row for beginner's raws (.60 of base at 6 h) was set just under what the prototype gave (.65; .97 on main), so it cannot fail on the harm it is there for. Hold it at .85 at 6 h, or have the panel accept the drop in so many words.
- The richest tenth hold 78% of the gold against 58%, cause unknown. Find it before release 1 ships.
