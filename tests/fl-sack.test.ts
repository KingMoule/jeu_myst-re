// Ticket B, the sack. docs/design/first-lands.md §2, §5
import { describe, expect, it } from 'vitest';
import { SACK } from '../src/data/firstlands';
import { charOf, mine, type Actor } from '../src/game/actor';
import { landAct, landPlate } from '../src/game/firstlands';
import { sackAt, sackRun, sackTick } from '../src/game/firstlands/sack';
import type { Game } from '../src/game/game';
import { OPS, opArgs, type OpDef } from '../src/game/ops';
import { ensurePlaces, placesTick, usePlace } from '../src/game/places';
import { untilNextDay } from '../src/game/ruins';
import { newGame } from '../src/game/save';
import { newQuestSave } from '../src/game/quests';
import { peopled } from './r2live-kit';

const T0 = 1_800_000_000_000;
const EVERY = SACK.every * 1000;
/** The moment the n-th swing after T0 lands. */
const hitAt = (n: number) => T0 + n * EVERY;
/** Tiles from the post's middle: in the ring, out of it on the chalk, off the chalk. */
const IN = 1;
const OUT = 2.5;
const OFF = 4.5;

function player() {
  const g = peopled(0);
  g.monsters.length = 0;
  let now = T0 + 100;
  g.wallClock = () => now;
  const at = g.world.placeSpot!('fl_sack', true)!;
  g.p.x = at.x + 0.5;
  g.p.y = at.y + 1.5;
  g.world.follow?.(g.p.x, g.p.y, 99);
  const site = g.world.places.find((p) => p.id === 'fl_sack')!;
  const stand = (d: number, a: Actor = g.actor) => {
    const c = charOf(g, a);
    c.x = site.x + 0.5 + d;
    c.y = site.y + 0.5;
  };
  /** The server's step at this wall time, the players where they are. */
  const step = (t: number) => {
    now = t;
    sackTick(g);
  };
  /** One swing: where the player stands while the ring shows, and once it has landed. */
  const swing = (n: number, before: number, after: number) => {
    stand(before);
    step(hitAt(n) - 400);
    stand(after);
    step(hitAt(n));
    step(hitAt(n) + SACK.graceMs + 50);
  };
  return { g, site, stand, step, swing };
}

const acts = (g: Game) => {
  const heard: string[] = [];
  g.on('act', (kind: string, id: string, _n: number, extra?: string) => heard.push(`${kind} ${id} ${extra}`));
  return heard;
};

describe('Ticket B, the sack', () => {
  it('the same swings and rings for two players, by the wall clock', () => {
    expect(sackAt(hitAt(1) - 1300, 0)).toEqual({ swing: hitAt(1) / EVERY, at: hitAt(1), from: hitAt(1) - 1300, on: true, fill: 0 });
    expect(sackAt(hitAt(1) - 1301, 0).on).toBe(false);
    expect(sackAt(hitAt(1), 0).fill).toBe(1);
    const shown = (run: number) => hitAt(1) - sackAt(hitAt(1), run).from;
    expect([0, 2, 3, 6, 7, 20].map(shown)).toEqual([1300, 1300, 1000, 1000, 800, 800]);

    const { g, site, stand, step } = player();
    const b = g.addActor('bryn', 'p:Bryn', newGame('Bryn', 7).player);
    stand(IN);
    stand(IN, b);
    usePlace(g, site);
    g.withActor(b, () => usePlace(g, site));
    step(hitAt(1) - 400);
    stand(OUT);
    stand(OUT, b);
    step(hitAt(1));
    expect([sackRun(g), g.withActor(b, () => sackRun(g))]).toEqual([1, 1]);
  });

  it('in the ring at a swing: the run is 0, and nothing else is lost', () => {
    const { g, site, stand, swing } = player();
    stand(IN);
    expect(usePlace(g, site)).toBe('land');
    swing(1, IN, OUT);
    expect(sackRun(g)).toBe(1);
    const had = JSON.stringify([g.p.hp, g.p.gold, g.p.inv]);
    swing(2, IN, IN);
    expect(sackRun(g)).toBe(0);
    expect(JSON.stringify([g.p.hp, g.p.gold, g.p.inv])).toBe(had);
  });

  it('out of the ring but on the chalk: one more; off the chalk (4 tiles): the run ends', () => {
    const { g, site, stand, step, swing } = player();
    stand(IN);
    usePlace(g, site);
    swing(1, IN, OUT);
    swing(2, IN, 3.9);
    expect(sackRun(g)).toBe(2);
    // never in the ring: no swing to step out of, so it neither counts nor costs
    swing(3, OUT, OUT);
    expect(sackRun(g)).toBe(2);
    // walked in only as it lands
    swing(4, OUT, IN);
    expect(sackRun(g)).toBe(0);
    stand(OFF);
    step(hitAt(4) + 2000);
    expect(sackRun(g)).toBeNull();
    swing(5, IN, OUT);
    expect(sackRun(g)).toBeNull();
  });

  it('toeing the edge of the ring is no step: it neither counts nor costs, and says so', () => {
    const { g, site, stand, swing } = player();
    const heard: string[] = [];
    g.on('toast', (t: string) => heard.push(t));
    stand(IN);
    usePlace(g, site);
    swing(1, 1.55, 1.65);
    expect([sackRun(g), heard.at(-1)]).toEqual([0, expect.stringMatching(/real step/)]);
    // the tiles beside the post, corner ones too, to the next tile out
    swing(2, Math.SQRT2, 2);
    expect(sackRun(g)).toBe(1);
  });

  it('a quest taken in the middle of a run counts at the next clean swing', () => {
    const { g, site, stand, swing } = player();
    const heard = acts(g);
    stand(IN);
    usePlace(g, site);
    for (let n = 1; n <= 4; n++) swing(n, IN, OUT);
    g.p.quests = { ...newQuestSave(), a: { q_three_clean: { s: 0, c: 0, t: 0 } } };
    swing(5, IN, OUT);
    expect(g.p.quests!.a.q_three_clean.s).toBe(1);
    swing(6, IN, OUT);
    expect(heard).toEqual(['use fl_sack clean3', 'use fl_sack clean3', 'use fl_sack clean6']);
  });

  it('the realm itself judges at every step; a saved run goes on after a restart; a clock that jumps costs nothing', () => {
    const { g, site, stand, swing } = player();
    stand(IN);
    usePlace(g, site);
    swing(1, IN, OUT);
    // the realm's step, not only the test's
    stand(IN);
    let now = hitAt(2) - 400;
    g.wallClock = () => now;
    placesTick(g);
    stand(OUT);
    now = hitAt(2) + 20;
    placesTick(g);
    expect(sackRun(g)).toBe(2);
    // a new server knows nothing of a swing that has just landed
    const { g: h, stand: standH, step: stepH, swing: swingH } = player();
    standH(IN);
    mine(h).places = JSON.parse(JSON.stringify(mine(g).places));
    ensurePlaces(mine(h));
    stepH(hitAt(3) + 50);
    stepH(hitAt(3) + 300);
    expect(sackRun(h)).toBe(2);
    swingH(4, IN, OUT);
    expect(sackRun(h)).toBe(3);
    // an hour on, and an hour back, with the ring showing
    for (const jump of [3_600_000, -3_600_000]) {
      stepH(hitAt(5) - 400);
      stepH(hitAt(5) - 2000 + jump);
      expect(sackRun(h)).toBe(3);
    }
  });

  it('at 3 in a row: clean3, and Light Feet once a realm day; at 6: clean6', () => {
    const { g, site, stand, swing } = player();
    const heard = acts(g);
    const boons = () => (g.p.tonics ?? []).filter((t) => t.id === SACK.boon).length;
    stand(IN);
    usePlace(g, site);
    swing(1, IN, OUT);
    swing(2, IN, OUT);
    expect([heard.length, boons()]).toEqual([0, 0]);
    swing(3, IN, OUT);
    expect([heard, boons()]).toEqual([['use fl_sack clean3'], 1]);
    for (let n = 4; n <= 7; n++) swing(n, IN, OUT);
    expect(heard).toEqual(['use fl_sack clean3', 'use fl_sack clean6']);
    // the same day: the act again, the boon not
    g.p.tonics = [];
    swing(8, IN, IN);
    for (let n = 9; n <= 11; n++) swing(n, IN, OUT);
    expect([heard.filter((h) => h.endsWith('clean3')).length, boons()]).toEqual([2, 0]);
    g.s.time += untilNextDay(g.now) + 1;
    swing(12, IN, IN);
    for (let n = 13; n <= 15; n++) swing(n, IN, OUT);
    expect(boons()).toBe(1);
  });

  it('the best run of the realm, with a name, on the post', () => {
    const { g, site, stand, swing } = player();
    expect(landPlate(g, 'fl_sack')!.line).toContain('Flour, rope');
    stand(IN);
    usePlace(g, site);
    swing(1, IN, OUT);
    swing(2, IN, OUT);
    expect(g.s.places!.best).toEqual({ n: 2, name: g.p.name });
    g.s.places!.best = { n: 5, name: 'Aldo' };
    swing(3, IN, OUT);
    expect(g.s.places!.best).toEqual({ n: 5, name: 'Aldo' });
    for (let n = 4; n <= 6; n++) swing(n, IN, OUT);
    expect(g.s.places!.best).toEqual({ n: 6, name: g.p.name });
    expect(landPlate(g, 'fl_sack')!.line).toContain(`Best: 6, ${g.p.name}`);
  });

  it('150 ms of grace, never more', () => {
    const { g, site, stand, step } = player();
    stand(IN);
    usePlace(g, site);
    const leaveAfter = (n: number, ms: number) => {
      stand(IN);
      step(hitAt(n) - 400);
      step(hitAt(n));
      step(hitAt(n) + 100);
      stand(OUT);
      step(hitAt(n) + ms);
    };
    leaveAfter(1, SACK.graceMs);
    expect(sackRun(g)).toBe(1);
    leaveAfter(2, SACK.graceMs + 1);
    expect(sackRun(g)).toBe(0);
  });

  it('a page with a wrong clock neither cheats nor is cheated: the op sends no time, the server judges by its own', () => {
    const def = OPS.landAct as unknown as OpDef;
    const { g, site, stand, step } = player();
    expect(opArgs(def, ['fl_sack', 'step', hitAt(9)], g)).toBeNull();
    // a page three hours fast, corrected by the welcome's offset (net/realmview.ts), draws the server's ring
    const server = hitAt(1) - 700;
    const pageNow = server + 3 * 3_600_000;
    const wallOff = server - pageNow;
    expect(sackAt(pageNow + wallOff, 0)).toEqual(sackAt(server, 0));
    // one that steps out by its own wrong hour, 1 s after the true swing: the server's clock says too late
    stand(IN);
    expect(landAct(g, site.id, 'step')).toBe(true);
    step(hitAt(1) - 400);
    step(hitAt(1));
    stand(OUT);
    step(hitAt(1) + 1000);
    expect(sackRun(g)).toBe(0);
    // and a stalled server, with no look at the player near the swing, neither counts nor costs
    stand(IN);
    step(hitAt(2) - 400);
    step(hitAt(2) + SACK.graceMs + 50);
    stand(OUT);
    step(hitAt(2) + 400);
    expect(sackRun(g)).toBe(0);
  });
});
