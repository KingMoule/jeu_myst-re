// The Miscounted Row (docs/design/wild2.md, release 2), played through in the server realm.
import { describe, expect, it, vi } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { ROW_COUNT, ROW_LEVELS, ROW_WORN } from '../src/data/wildlands';
import { mine } from '../src/game/actor';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { Game } from '../src/game/game';
import { placeSpent } from '../src/game/places';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { RUIN_DAY } from '../src/game/ruins';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { CAIRN_WAKE, STOMP_R } from '../src/game/wild/cairn';
import { WAKE_NEAR, WAKE_STAY, wokenAt } from '../src/game/wild/wake';
import { oddCairn, ROW_ODD, ROW_PLAIN, ROW_STEP } from '../src/game/wildplaces/row';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { wildLook } from '../src/render/wildlands';
import { by, standing, tick } from './wild-kit';

const ID = 'wl_row';
const odd = (says: string) => (ROW_ODD as readonly string[]).includes(says);
const DAY = () => 0.3 * DAY_CYCLE_MS;
/** A player of 48 by the row, on a day not yet begun. */
function stage() {
  const s = by(ID);
  s.g.p.xp.combat = xpForLevel(48);
  s.g.p.hp = 1e6;
  s.g.quietGround = () => false;
  for (const a of s.g.s.agents) a.online = false;
  return s;
}
/** A hand on the odd one, or on one that is a cairn: what the card says is all it goes by. */
function touch(g: Game, wantOdd: boolean) {
  return landAct(g, ID, landCard(g, ID)!.acts.find((a) => odd(a.gain!) === wantOdd)!.act);
}

describe('the Miscounted Row', () => {
  it.each([1122, 2, 42])('seed %i: in its land, off the roads, and one walks to it from Beaconhold', (seed) => {
    const at = standing(seed, ID, 'beaconhold');
    expect(at.land).toBe('H');
    expect(at.far).toBeGreaterThan(78);
    expect(at.far).toBeLessThan(332); // (its ring, or half as far again where the ring has no room)
    expect(at.band[1]).toBeGreaterThanOrEqual(ROW_LEVELS.least);
    expect(at.road).toBe(false);
    expect(at.walk).not.toBeNull();
  }, 60_000);

  it('neither new place moved the two that stood before', () => {
    const spots = [1122, 2, 42].map((seed) => [standing(seed, 'wl_reeds', 'hollin_cross'), standing(seed, 'wl_lamp', 'hollin_cross')].map((s) => [s.x, s.y]));
    expect(spots).toEqual([
      [[732, 1396], [1771, 855]],
      [[804, 1572], [1680, 1252]],
      [[409, 1751], [1614, 1079]],
    ]);
  }, 60_000);

  it('for 200 days: seven cairns, one of them odd to look at, and it is the one that gets up', () => {
    const { g } = stage();
    const at = new Set<number>();
    const said = new Set<string>();
    for (let d = 0; d < 200; d++) {
      g.s.time += RUIN_DAY;
      const acts = landCard(g, ID)!.acts;
      expect(acts.map((a) => a.act)).toEqual(Array.from({ length: ROW_COUNT }, (_, i) => `cairn${i + 1}`));
      expect(acts.flatMap((a, i) => (odd(a.gain!) ? [i] : []))).toEqual([oddCairn(g)]);
      for (const a of acts) {
        expect(odd(a.gain!) || (ROW_PLAIN as readonly string[]).includes(a.gain!)).toBe(true);
        expect(a.why).toBeUndefined();
        said.add(a.gain!);
      }
      at.add(oddCairn(g));
    }
    expect(at.size).toBe(ROW_COUNT);
    expect(said.size).toBe(ROW_ODD.length + ROW_PLAIN.length);
  });

  it('felled, it always leaves one piece of gear, Uncommon at least; its own loot is as ever', () => {
    const { g } = stage();
    g.wallClock = DAY;
    const drop = vi.spyOn(g, 'dropLoot');
    for (let d = 0; d < 30; d++) {
      g.monsters.length = 0;
      g.s.time += RUIN_DAY;
      expect(touch(g, true)).toBe(true);
      const m = wokenAt(g, ID)!;
      drop.mockClear();
      m.contrib.set(g.actor.ref, m.maxHp);
      g.killMonster(m, g.actor.ref);
      const gear = drop.mock.calls.flatMap(([, , l]) => (l?.kind === 'item' ? [l.item] : []));
      expect(gear.some((i) => i.rarity >= 1)).toBe(true);
    }
  });

  it('the wrong one: a cairn; nobody gets up, and the day is spent', () => {
    const { g, heard } = stage();
    const system = vi.spyOn(g, 'system');
    expect(wildLook(g, ID, 'cairnrow')).toBe('seven');
    expect(touch(g, false)).toBe(true);
    expect(heard.at(-1)).toBe('A cairn. It was a cairn all along. Behind you, something settles.');
    expect(g.monsters.length).toBe(0);
    expect(mine(g).places!.found).toContain(ID);
    expect(placeSpent(g, ID)).toBe(true);
    expect(wildLook(g, ID, 'cairnrow')).toBe('six');
    expect(landPlate(g, ID)).toEqual({ name: 'The Miscounted Row', line: 'Six cairns in a row', spent: true });
    expect(touch(g, true)).toBe('Six. You counted twice.');
    g.s.time += RUIN_DAY;
    expect(wildLook(g, ID, 'cairnrow')).toBe('seven');
    expect(touch(g, true)).toBe(true);
    expect(system.mock.calls.filter((c) => c[0].startsWith('The Miscounted Row:')).length).toBe(1);
  });

  it('the odd one, by day: up where it stood at 46 to 50, worn, and its ring comes before any blow', () => {
    const { g, heard, site } = stage();
    g.wallClock = DAY;
    const levels = new Set<number>();
    for (let d = 0; d < 40; d++) {
      g.monsters.length = 0;
      g.s.time += RUIN_DAY;
      const i = oddCairn(g);
      expect(touch(g, true)).toBe(true);
      const m = wokenAt(g, ID)!;
      levels.add(m.level);
      expect(m.def.id).toBe('cairnback');
      expect(Math.hypot(m.x - site.x - 0.5 - (i - 3) * ROW_STEP, m.y - site.y - 1.4)).toBeLessThan(1.5);
    }
    expect([...levels].sort()).toEqual([46, 47, 48, 49, 50]);
    expect(heard.at(-1)).toBe('The cairn says a short word and gets up.');
    const m = wokenAt(g, ID)!;
    expect(m.hp).toBe(Math.ceil(m.maxHp * (1 - ROW_WORN)));
    // (beside it: the ring shows from the start, nothing lands before it, and it lands on whoever stayed)
    g.p.x = m.x + 1;
    g.p.y = m.y;
    expect(m.stompOff).toBeCloseTo(g.now + CAIRN_WAKE);
    const hp = g.p.hp;
    tick(g, CAIRN_WAKE - 0.1);
    expect(g.p.hp).toBe(hp);
    tick(g, 0.2);
    expect(g.p.hp).toBeLessThan(hp);
    expect(m.heaped).toBeUndefined();
    tick(g, 5);
    expect([m.heaped, m.target]).toEqual([undefined, g.actor.ref]);
  });

  it('whoever steps out of the first ring is not struck by it', () => {
    const { g } = stage();
    touch(g, true);
    const m = wokenAt(g, ID)!;
    g.p.x = m.x + STOMP_R + 0.4;
    g.p.y = m.y;
    const hp = g.p.hp;
    tick(g, CAIRN_WAKE + 0.04);
    expect(m.heaped).toBeUndefined();
    expect(g.p.hp).toBe(hp);
  });

  it('killed, it pays once and does not come back; left alone, it goes unpaid', () => {
    const { g } = stage();
    touch(g, true);
    let m = wokenAt(g, ID)!;
    tick(g, 0.1);
    const xp = g.p.xp.combat;
    g.loot.length = 0;
    tick(g, 3);
    g.hitMonster(m, 1e7, g.actor.ref);
    expect(m.dead).toBe(true);
    expect(g.p.xp.combat).toBeGreaterThan(xp);
    tick(g, 400, undefined, 0.2);
    expect(g.monsters.filter((x) => x.woken && !x.dead)).toEqual([]);

    g.s.time += RUIN_DAY;
    touch(g, true);
    m = wokenAt(g, ID)!;
    const away = () => ((g.p.x = m.x + WAKE_NEAR + 12), (g.p.y = m.y));
    away();
    const was = g.p.xp.combat;
    g.loot.length = 0;
    tick(g, WAKE_STAY - 2, away, 0.05);
    expect(m.dead).toBe(false);
    tick(g, 3, away, 0.05);
    expect(wokenAt(g, ID)).toBeUndefined();
    expect([g.p.xp.combat, g.loot.length]).toEqual([was, 0]);
  });

  it("is each player's own: another odd one, another day, and one of them up at a time", () => {
    const { g } = stage();
    const ch = newGame('Bryn', 7).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    ch.hp = 1e6;
    ch.xp.combat = xpForLevel(48);
    const b = g.addActor('bryn', 'p:Bryn', ch);
    let differs = 0;
    for (let d = 0; d < 20; d++) {
      g.s.time += RUIN_DAY;
      const a = oddCairn(g);
      if (g.withActor(b, () => oddCairn(g)) !== a) differs++;
    }
    expect(differs).toBeGreaterThan(10);
    touch(g, true);
    const m = wokenAt(g, ID)!;
    g.withActor(b, () => {
      expect(touch(g, true)).toBe('One of them is up already. Let that be settled first.');
      expect(touch(g, false)).toBe('One of them is up already. Let that be settled first.');
      expect(placeSpent(g, ID)).toBe(false);
    });
    g.hitMonster(m, 1e7, g.actor.ref);
    tick(g, 3);
    m.hp = Math.min(m.hp, 1);
    g.hitMonster(m, 1e7, g.actor.ref);
    expect(m.dead).toBe(true);
    g.withActor(b, () => expect(touch(g, true)).toBe(true));
    expect(g.monsters.filter((x) => x.woken && !x.dead).length).toBe(1);
  });

  it('saved with one up and loaded: the day stays spent, it is gone', () => {
    const { g, site } = stage();
    touch(g, true);
    const json = saveJson(g.s);
    const cfg = harnessRealm();
    const again = new Game(migrate(JSON.parse(json)), 7, cfg, buildHarnessWorld(cfg));
    again.p.x = site.x + 0.5;
    again.p.y = site.y + 1.5;
    again.world.follow?.(again.p.x, again.p.y, 99);
    expect(wokenAt(again, ID)).toBeUndefined();
    expect(oddCairn(again)).toBe(oddCairn(g));
    expect(landAct(again, ID, 'cairn1')).toBe('Six. You counted twice.');
  });

  it('whoever is by says so; nobody does on a page of the server, and the solo world has none', () => {
    const { g } = stage();
    const saw = vi.spyOn(g.sim.chatter, 'saw');
    const near = { name: 'Near' } as AgentState;
    vi.spyOn(g.sim.chatter, 'onlooker').mockReturnValue(near);
    touch(g, false);
    expect(saw.mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([['wild.count', near, { p: g.p.name }]]);
    g.remoteOp = () => undefined;
    g.s.time += RUIN_DAY;
    touch(g, false);
    expect(saw).toHaveBeenCalledTimes(1);
    const solo = new Game(newGame('T', 7), 7);
    expect((solo.world.places ?? []).some((p) => p.id === ID)).toBe(false);
    expect(landAct(solo, ID, 'cairn1')).toBe('Go closer first.');
  });
});
