# Critics panel and rulings (local lead, 2026-12-22)

Marks: editor 6 (plan 8, pictures 5; residents 8; other towns 7), living world 6, newcomer 7, progression 7. All four: build it, slice A
first, once the points below are in the documents. Where this file and another differ, this file wins.

## Slice A: the town itself
| # | Ruling | File |
|---|---|---|
| A1 | **Tighter.** Pull the wall in by 4-6 tiles wherever the strip inside it is empty. Drop plots b, f and 5. Every plot owns the ground up to its neighbours (yards, worn paths) and yards ship in A. Open grass only in the Slack and Nobody's Garden | layout, kit |
| A2 | **A modest wall.** Low, brindled, uneven, patched; no battlements like a castle's. Towers at Bridge Gate only (z 0.3 lower and one tile south); other gates are plain openings with posts, a lamp and a sign | kit, layout |
| A3 | **Colours tell the truth.** Blue belongs to the Vault, which players know. The survivor of Candle Row gets a lime-washed, bone-white roof used nowhere else. Gatehouses: grey-brown slate. The Workbench's green is muted | kit, voice |
| A4 | **Two squares, not one plate.** Well Square in setts; the Cartmarket in earth and gravel with ruts; the stalls stand between them and move to "never cut" | layout |
| A5 | **One landmark.** The broken axle stands upright by the First Winter stone, seen on arrival, taller than a person | layout, kit, voice |
| A6 | **A service never looks like a home.** Counters, awnings and hanging signs on services only. Every service keeps today's roof name and icon | kit |
| A7 | **The craft circuit counts.** Vault-Forge, Forge-Workbench, Workbench-Alembic, Alembic-Post, Post-Hearth, Hearth-Vault go into the checker: each leg +10% at most, or +3 tiles if the leg is short. Open a lane through the joined row by the Hearth | layout |
| A8 | **The first goal must not hit a wall.** Beginners' pines, copper and crag stand just outside Croft Gate and Bridge Gate. When a goal is outside the town, its arrow leads to the right gate first | layout, code |
| A9 | **A fingerpost by the well.** A click lists the services, each with "Show me" (the existing guide arrow). It serves the phone, where little fits on the screen | layout, code |
| A10 | A click picks a door before an adventurer who stands in front of it (later: door, resident, adventurer) | code |
| A11 | Kerbs darker and thinner, cobble calmer at zoom 2, Ledger Steps in plain setts. The goal text that places the Tannery "by the north gate" is wrong here: say it right on the realm, solo keeps its text | kit, code |
| A12 | Not in A: `levels`, the realm map's close view, Fell Gate's footpath if it costs a ticket | layout |

Accepted before release: the budget of README 7 **while walking**, with forty adventurers in the square, no shader compiled in play, and the
editor critic again on real pictures (at least 8).

## Slice B1: the first residents
| # | Ruling | File |
|---|---|---|
| B1 | Seven bodies' worth of use: Sabeth, Linus, Dorcas, Hilde, Wilf and Tib, Kit, Ressa. **Pell waits** for B2: designer and critic both call him the weakest until his quests exist | people, voice |
| B2 | **Only what happened is told.** A resident speaks of an act only when a live body did it at that counter. Far (coarse) acts and coarse deaths feed nothing; live falls only, with a cap per kind | people |
| B3 | Kit's directions and the wardens' beasts and tally are also on the Contract Board, at every hour: nobody walks 48 tiles or waits for dawn | people |
| B4 | The common pot: adventurers eat only if they gave; half is kept for players | people |
| B5 | **The town remembers.** A few shared marks are saved with the realm (the gate's hinges first): enough help and the thing is mended for everybody to see; long neglect wears it down, slowly, and never punishes one player's absence | people |
| B6 | A realm day is `realmDay()`, 86,400 s of real time, by name, everywhere a limit is daily | people |
| B7 | Parcels are sent and paid by a named adventurer: no gold from nothing | people |
| B8 | Crafters from day one: Sabeth or Hilde shows "raw X, as bars Y" for recipes the player knows | people |
| B9 | Dorcas's ceiling follows a day's average. Sabeth never invents a cause. Verbal habits in one line of three. Every card prints its question (phones have no hover). A click on a home names whose it is | people, voice |
| B10 | The Gate quest: steps 3 and 4 merge and accept bars already owned; step 2 becomes a clue to who charges the toll. A Light Owed: the player chooses to declare the debt, and gets one harder riddle | people |
| B11 | Best idea to push, in B2: the pot as a **supper at dusk**; givers gather, names are read, an empty pot is a visibly thin evening | people |

## Slice D: the other towns
| # | Ruling |
|---|---|
| D1 | Each town has **its own house form**, not the inn repainted: one or two types no other town has |
| D2 | No town is rebuilt before it has a crowd: errands, trade and homes per hub (folk.ts sends everybody to the capital today). It is the first ticket of D |
| D3 | Hollin Cross gets a reason that works with what is open (no caravan or company runs on the realm yet) |
| D4 | Beaconhold moves to fourth, on the capital's kit; since the capital's wall is now modest, the fort keeps "the only town with a true wall" |
| D5 | One custom per town at first; tide, pour and drive later, and none may punish absence (Slagwatch's mould waits for you) |
| D6 | The great tree gets a name of our own; the released town name stays |
| D7 | Raised ground: real height, for the view only, decided when Gullwick's turn comes |

## Never touched
The crooked joined rows, doors facing south, the walking distances, one question per resident, the five mysteries, the night windows, the porthole.

## Notes for later waves (lead)
- Ticket 2 is done on feat/town-goals (7ef53604), merged once ticket 1 is in. Its texts are true only with the new ground: never ship alone.
- Ticket 5 also wires it: `renderer.ts` (`findTarget`, about line 3339) must call `throughGate`; give it a walls-only test (`insideTown`), not the
  safe square, or targets just outside the wall count as inside. That line of the renderer goes with the technical artist's W1.
- The kit (feat/town-kit) already holds feat/town up to 468d80b4. Its six branches of wave 1 are reviewed and merged by the technical artist.
- ui.md is accepted whole. It replaces layout.md's ticket 8 with U1-U3 (they edit `renderer.ts`: after the kit's W1). A10 becomes: a person on a
  door tile always gives way to the door, body included; right-click or a long press lists everybody there. Seats are checked before `useSite`.
- voice.md (second version) is accepted. Its needs: bone roof on plot `u` only; a sawn arm on the fingerpost; the green lamp never goes out (kit);
  a second page on cards (U-tickets); 33 lamps plus the green one (plan, already so); people.md's Light Owed step reads "Linus at dusk".
- people.md (second version) is accepted, tally and parcels in B2. Its ticket P8 (acts at the counters) is a specialist's.
- Ticket 1 is accepted. The pins of `server-s36-pins` and `server-s36b-pins` move because the capital's ground moves: they are pinned again once,
  after wave 4, by whoever ends it, with the message counts compared to v0.214.4 and the reason written beside them. Until then they stay red.

## Rulings on P1 (lead, 2026-12-22)
- Marks do not wear before their first mending. "Sound" is strictly above two thirds. Hilde offers only the weapon kind you wield.
  On a Waystone course the residents gather at the Mason's Yard. people.md, as P1 corrected it, is the text the builders follow.

## Rulings on crowds.md (lead, 2026-12-22)
- R1 to R6: yes, as the designer advises. The capital must still look full: under a median of 18 with a player there, its weight goes to 4.
- One order book. No local price, no surcharge.
- C2 (wake at the nearest explored town) may ship with the residents. The rest waits for P8 and C0's "before" file.
- The second town to rebuild is chosen from C0's visits; Hollin Cross stays first.

## Owner's order (2026-12-22, evening)
- The residents go live as soon as they are finished and tested.
- The styles of the other towns are **decided now, on paper**. **No other town is rebuilt, and no ticket of slice D is built, until the
  owner has tried the starting town and says so.** This holds for cloud sessions too. Of crowds.md only C2 exists (built before this order; it changes no town).

## Rulings after the critics on the residents (lead, 2026-12-22): newcomer 7, editor 8, skiller 7
- **Nobody is sent to die**: a beast or a ground more than 5 levels above you is marked "Too strong for you yet", in red, with a warning line. The pin stays allowed.
- **A gift is confirmed**: "Give" and "Put in" ask once more, with the word *free* ("Give 9 for free?"). What your quests and current goal need is never offered.
- **They do not undo each other**: up to 10 fitting draughts and 10 fitting meals are your belt; Sabeth and Ressa leave them alone.
- **Dorcas** counts what is in your Vault and every fitting meal, not only those she sells; a short purse buys what it covers, draughts first.
- **Sabeth's numbers are what a sale would pay**: the crafter's row walks the depth of the book, bars included. Goods are kept back for a notice only if bags and Vault can complete it.
- **Kit** shows what the current goal needs first, and grounds too hard for you last.
- Later (B2): the tally comes first, with a target for players above the open lands; players' names stay on the pot's slate all day; the last mender is shown on a mark.

## Rulings on the styles of the other towns (lead, 2026-12-22)
towns.md is settled as written. Outside the capital every service wears its town's roof; accent, plate and name tell the trade. The great tree is
"the Stayer". Beaconhold's wardens carry purple. Slagwatch has no wall: its houses close the neck. One custom a town, as in §4.
Five roofs nearly vanish at night: the light and the outline must name the town by themselves (judge it at night first). Building waits for the owner.

## Rulings on quests2.md (lead, 2026-12-22)
All eight quests are accepted; built after B2's runner (`talk`, `haul`, seats) with the three clarifications of its §6. T1 (the town's reading cards and the
public names page) is accepted. The Undercroft and guild deeds stay out. A critic reads the riddles before they are built.

## Rulings on B2 (lead, 2026-12-22)
- The tally ships first and alone (B2-1, 3, 8, 10, 9). The four rulings of people.md §10 stand.
- Pell is the eighth seat: the plan's author gives Pell a place; no plot id, door or road changes.
- A critic reads the texts and riddles of B2-7 before B2-14.
- B2 lives on feat/town-b2 and is not merged into feat/town-people before B1 is released.
- Pell's lists (B2-6, B2-16) always hold the places a riddle can name that are no hub: `Old-realm ruins` and `Hollow Stair`.
- A saved tally with a damaged day comes back with none waiting, as its comment in save.ts says (B2-3 corrects the code).
- `q_light_kept` as written in B2-7 stands: four facts at most a riddle, so no hour for Dorcas; it also asks for the goal `lantern`. B2-14 adds the
  keepsakes `ks_green_glass` "Green Glass" and `ks_old_hinge` "Old Hinge".
- Kit's counter for senders (B2-12): the board, and any counter within 8 tiles of Kit while Kit is out: the board alone has a visitor every two hours.
