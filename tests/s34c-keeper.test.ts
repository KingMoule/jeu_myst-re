// S3.4c: caravans in realm phases with a keeper (docs/design/server-s3.md "Build plan S3.4c" §1). Pattern: tests/s34b-keeper.test.ts
// (its `watch`, one shared run), staging: tests/s34c-kit.ts.
import { describe, it } from 'vitest';

describe('S3.4c with a keeper', () => {
  it.todo("1,200 g.update(0.1) with a keeper, a walking beside b's sponsored wagon (its ambushes left on: cv.sprung = 0) and b until tick 300, b away from tick 300 to 900: it unloads or falls on the way, then a wagon of the realm (wagon(g, 1)) is called at tick 700 (if the first is over; else cv.hp = 0 first) and brought home by nearHome at tick 800: zero strays whose stack has game/caravans.ts or game/mail.ts; g.strayP > 0");
  it.todo("the same run: the keeper's purse and bags are as at the start and k.mine is {}; no line's text, no order's owner and no away key names KEEPER_REF; a was paid as a guard and b's part of the second trip (walked(cv, [[a, 1], [b, 0.5]]) after nearHome) and the end of their wagon came at their join, each line once; drift(g) moves by less than 1e-6");
  it.todo("the same script twice, 600 updates each, gives the same JSON of [g.s.market, a's and b's stats, everything said]");
  it.todo("two hours of g.sim.catchUp with b's wagon on the road and b away: the trip is resolved once, b finds its end at the join (one line about the wagon: delivered, returned or lost), and no stray comes from caravans.ts or mail.ts");
});
