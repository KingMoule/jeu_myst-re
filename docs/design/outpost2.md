# Outpost 2: Scorchwell Redoubt (spec, pre-production 2026-12-16)

## 1. Fantasy, pillar, priority
A walled stone-and-timber camp in the smouldering hills around a hot spring. Town is three zones away; things cost what
the road makes them cost. The player reads two price boards, loads up, and walks a profit across the realm, or rides
guard on the wagon that does it for everyone. Pillars: 2 (player-driven economy: a second price point that moves with
trade), 1 (a living realm: haulers, caravans and a notice board fed by real shortages). Owner priorities 1 (content)
and 5 (economy, map); 4 (adventurers doing more) through haulers and escorts.

## 2. How it plays (builds on game/outpost.ts, game/caravans.ts, game/market.ts)
- **Place.** Second `OutpostSite` in The Ashen Reach (zone 3, Lv 27-44), at the end of a road spur like Sallowmere's
  (`roadRoute`). Inside: Factor's Counter, Notice Board, Quartermaster, the Steaming Well (rest x2, same rule as the
  watchfire), beacon brazier. Same respawn rule ("wake at the nearest found outpost").
- **The factor keeps its own prices.** Sallowmere relays to the town book; Scorchwell does not. For a whitelist of goods
  it quotes `town resting price x m[good]`. Two lists, as the road would make them:
  - *Ash goods* (cinder, log_ash, ore_cobalt, crop_cinderpepper, soot_scute, herb_emberthistle): it buys and sells them
    cheap, `m` base 0.80.
  - *Town goods* (food t1-t3, pot_heal_1-3, bait, snare kits, arrows/whetstones if present): dear, `m` base 1.25.
  - Each unit the factor buys pushes `m` down 0.01 (it has more of it); each unit sold pushes `m` up 0.01. `m` is
    clamped to [0.60, 1.50] and eases 2% of the gap back to base per in-game minute. One hauler saturates a lane after
    roughly 20-30 units, so profit is real but self-limiting.
  - Worked example: cinder rests at 45 in town. Buy 20 at Scorchwell from 36 to ~39.6 (avg ~37.8), sell in town at 45
    less 4% tax = 43.2: ~108 gold for a 3-4 minute walk at Lv 27+. Comparable to an hour slice of zone-3 hunting gold
    per minute, never better, so hauling is a path, not a must.
- **The factor's purse** (no minting): starts 4000, cap 12000. It pays sellers from the purse and refills from buyers and
  caravan proceeds. Empty purse = "The factor can't pay for that today." Gold is only moved, never created, except
  the purse's starting float (one-off, logged as `outpost float`).
- **Notice Board.** Up to 4 postings, generated only from a real shortage: a town good whose `m` sits above 1.35 for 5
  minutes posts "Wanted: N x good, pays m x price" (N 10-25), paid from the purse on delivery (gold only: no XP, no
  new faucet). Expires after 30 minutes or when filled (by anyone: the
  sim fills them too, and the board says who).
- **Quartermaster (outpost-only goods)**, sold only here, for gold at fixed price (gold sink):
  - `os_emberward` Emberward Salve (60g): 10 min, -25% damage from burning ground and fire-type hits (scorch trails,
    imps). A reason to buy here, before the Cinder Den, and a thing haulers bring back to town's book.
  - `os_springsalt` Springsalt (12g): cooking ingredient; new Hearth recipe `food_saltcinder` Salt-Crust Cinderpepper
    Pike (Cooking 32: pike + crop_cinderpepper + springsalt, heal 240, value 70). Feeds cooking and the book.
  - `os_ashmap` Redoubt Survey (150g, once): pins the Ashen Reach's elite camps and nests on the map.
- **Caravans 4.** The rotation gains a `scorchwell` turn (every ~4th caravan once the player has found it; the sim
  alone if the player never goes, so the factor still restocks). Outbound the wagon carries town goods to the factor
  (pulls those `m` back toward base); inbound it buys ash goods with the factor's purse and lists them on the town book
  (the existing `caravan goods` path). New escort event **Cracked Axle** (once per run, 35%): the wagon stops, a ring
  is telegraphed around it, two waves come in 20 s; holding the ring scores the existing fair-share pay. Ambushes and
  the half-pay turn-back reuse Caravans 2.
- **Goal**: "Smoke on the Horizon": find Scorchwell, then complete one haul (buy 10 at one price board, sell at the other).

## 3. Content and numbers (IDs immutable once shipped)
Outpost `scorchwell` ("Scorchwell Redoubt", short "Scorchwell"); stations `scorch_factor`, `scorch_board`,
`scorch_qm`, `scorch_well`; items `os_emberward`, `os_springsalt`, `os_ashmap`; recipe `food_saltcinder`; caravan
turn `scorchwell`; escort event `axle`; goal `goal_scorchwell`. Numbers above: base `m` 0.80/1.25, step 0.01/unit,
clamp [0.60, 1.50], ease 2%/min, purse 4000/12000, notices 4, 30 min. Reasoning: a ~20% spread on tier-3 goods after a
4% tax gives a hauling run worth roughly one zone-3 hunting run; saturation keeps it from becoming a farm.

## 4. Simulated adventurers
- *Stays*: Lv 27+ adventurers walk out like they do to Sallowmere (same `STAY_FOR`, `SEND_GAP`, separate runtime).
- *Haulers*: an agent with trade weight and >300 gold compares its beliefs to the factor's quotes; if a lane's margin
  beats 12% after tax it buys up to 15 units, walks the road, sells at the other end. They move `m` exactly like the
  player (so the player sees a lane "taken" by someone). Coarse catch-up: hauls resolve as trades with travel time.
- *Notice Board*: adventurers holding a wanted good deliver it; the board shows "Filled by Wren Ashby".
- Lines (real events only): haul bought ("Twenty cinder cores at Scorchwell for 38 apiece. Town pays 45."), haul sold,
  lane dried up ("Factor's swimming in cobalt, not worth the walk today."), notice filled, axle cracked, salve bought
  before the Cinder Den. Hover tags: "Hauling cinder to Brindlehollow".

## 5. Economy
Faucets: the purse's one-off float (4000). Notice payouts come from the purse (transfer, not faucet). Sinks: the
Quartermaster (gold), market tax on hauled goods sold in town, `food_saltcinder` inputs. Ledger: new tags
`outpost float`, `quartermaster`, `haul` (gold moved, tracked both ways), `notice`. Diag after release: purse between
1500 and 11000 over a 7-day `balance.ts` run (never pinned at 0 or cap), average `m` within 0.1 of base, ash goods'
town price within 10% of today's (haulers must not crash cinder), net gold per agent-hour up by less than 3%.

## 6. Save impact
`OutpostSave` gains optional `ports?: Record<string, { purse: number; m: Record<string, number>; notices: Notice[] }>`
and `'scorchwell'` joins the outpost IDS. `ensureOutpost` fills and clamps (unknown goods dropped, `m` clamped, purse
clamped). No `SAVE_VERSION` bump; old-save test: a v0.129 save loads with `ports` built and Sallowmere untouched.

## 7. Tickets (one session each; parallel where files differ)
1. **world-builder**: site placement and road spur in Ashen Reach (`world.ts` outpost placement generalised to a list,
   `data/outpost.ts` second entry); 3D house facades and the well/brazier case in `render/three/buildings3d.ts`; 2D
   sprites in `render/`. Test: 3 seeds, reachable by road, `keepsLinked`.
2. **gameplay-programmer** (after 1): `game/outpost.ts` multi-outpost (seen/found/rest/respawn per id), new
   `game/factor.ts` (quotes, `m` drift, purse, notices), `save.ts` ensure path, ledger tags. Tests `outpost2.test.ts`.
3. **gameplay-programmer** (after 2): Quartermaster items + recipe (`data/items.ts`, `data/recipes.ts`, buff hook in
   `game.ts`), goal (`goals.ts`). Tests.
4. **gameplay-programmer** (after 2, parallel with 3): Caravans 4 turn + Cracked Axle (`game/caravans.ts`,
   `data/caravans.ts`). Tests `caravans4.test.ts`.
5. **gameplay-programmer** (after 2): sim haulers, stays, notice deliveries, coarse catch-up (`game/sim.ts` hook +
   new `game/haulers.ts`). Diag run.
6. **narrative-designer** (parallel any time): lore, tip, all chat lines and hover tags in `data/outpost.ts`.
7. **ui-ux-designer** (after 2): factor panel showing both prices and the arrow of `m`, notice board panel, phone
   layout (`ui/`).

## 8. Acceptance, watch, scope
Tests: buying raises `m` and selling lowers it, clamps hold, drift returns to base; the purse never goes negative and
gold is conserved across 1000 random trades (sum of purse + traders constant except tax); a notice is only posted from
a real shortage; old save loads; caravan turn restocks the factor; coarse catch-up of 8 h keeps `m` and purse in
range. Play data: share of hauls by the player vs the sim, purse curve, cinder town price. Out of scope: Whitewold
outpost, player-owned stalls, a third price system, mounts/carts for the player.

## Panel
Greenlight 2026-12-16 (06:34 UTC session): critic-editor REWORK 3.5, critic-skiller GREENLIGHT 4, critic-sim GREENLIGHT 4
(avg 3.8, no reject) → **GREENLIGHT**. Acceptance criteria from the panel:
- First slice = Scorchwell place + factor + `m` drift + purse + haulers, with a gold-conservation test; the Notice
  Board, Cracked Axle, survey map and the springsalt recipe come in a later pass (editor).
- The purse stays between floor and cap through an 8 h catch-up (skiller); a 7-day `balance.ts` diag with 3+ haulers
  shows the purse within 1500–11000 and the cinder town price within 10% before ticket 5 merges (sim). Sim haulers act
  at a ≥20% margin and carry ≤10 units per stay.
- Goods flow both ways on a trip (skiller); notice trigger and caravan cadence are constants on the diag watch list.
