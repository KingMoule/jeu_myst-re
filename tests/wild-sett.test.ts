// The Three-Door Sett (docs/design/wild2.md, release 2), played through in the server realm.
import { describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { SETT_FINDS, SETT_LEVELS } from '../src/data/wildlands';
import { mine } from '../src/game/actor';
import { landAct, landCard, landPlate } from '../src/game/firstlands';
import { Game } from '../src/game/game';
import { countMat } from '../src/game/inventory';
import { placeSpent } from '../src/game/places';
import { buildHarnessWorld, harnessRealm } from '../src/game/realm/harness';
import { RUIN_DAY } from '../src/game/ruins';
import { migrate, newGame, saveJson } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { WAKE_NEAR, WAKE_STAY, wokenAt } from '../src/game/wild/wake';
import { SETT_SIGNS, settRooms, type SettRoom } from '../src/game/wildplaces/sett';
import { wildLook } from '../src/render/wildlands';
import { by, standing, tick } from './wild-kit';

const ID = 'wl_sett';
const ROOMS: SettRoom[] = ['tenant', 'empty', 'hoard'];
/** A player of 24 by the bank, on a day not yet begun. */
function stage() {
  const s = by(ID);
  s.g.p.xp.combat = xpForLevel(24);
  s.g.p.hp = 1e6;
  s.g.quietGround = () => false;
  for (const a of s.g.s.agents) a.online = false;
  return s;
}
/** Goes in by the door that has `room` behind it: what the card says of each is all it goes by. */
function enter(g: Game, room: SettRoom) {
  const acts = landCard(g, ID)!.acts;
  const at = acts.findIndex((a) => SETT_SIGNS[room].includes(a.gain!));
  return landAct(g, ID, acts[at].act);
}
const found = (g: Game) => SETT_FINDS.filter((f) => countMat(g.p.inv, f.id) > 0).map((f) => [f.id, countMat(g.p.inv, f.id)]);

describe('the Three-Door Sett', () => {
  it.each([1122, 2, 42])('seed %i: in its land, in its ring, on ground of its level, off the roads, and one walks to it from Hollin Cross', (seed) => {
    const at = standing(seed, ID, 'hollin_cross');
    expect(at.land).toBe('E');
    expect(at.far).toBeGreaterThan(78);
    expect(at.far).toBeLessThan(262);
    expect(at.band[0]).toBeLessThanOrEqual(SETT_LEVELS.least + SETT_LEVELS.span - 1);
    expect(at.band[1]).toBeGreaterThanOrEqual(SETT_LEVELS.least);
    expect(at.road).toBe(false);
    expect(at.walk).not.toBeNull();
  }, 60_000);

  it('for 200 days: the three are a tenant, nothing and a hoard, each with a sign of its own and none of another', () => {
    const { g } = stage();
    const orders = new Set<string>();
    const said = new Set<string>();
    for (let d = 0; d < 200; d++) {
      g.s.time += RUIN_DAY;
      const rooms = settRooms(g);
      expect([...rooms].sort()).toEqual([...ROOMS].sort());
      const acts = landCard(g, ID)!.acts;
      expect(acts.map((a) => a.label)).toEqual(['The left hole', 'The middle hole', 'The right hole']);
      acts.forEach((a, i) => {
        expect(ROOMS.filter((r) => SETT_SIGNS[r].includes(a.gain!))).toEqual([rooms[i]]);
        expect(a.why).toBeUndefined();
        said.add(a.gain!);
      });
      orders.add(rooms.join());
    }
    expect(orders.size).toBe(6);
    expect(said.size).toBe(9);
  });

  it('the hoard: one find a realm day, then all three are shut until tomorrow', () => {
    const { g, heard } = stage();
    const system = vi.spyOn(g, 'system');
    expect(wildLook(g, ID, 'sett')).toBe('open');
    expect(enter(g, 'hoard')).toBe(true);
    const got = found(g);
    expect(got.length).toBe(1);
    expect(got[0][1]).toBe(SETT_FINDS.find((f) => f.id === got[0][0])!.qty);
    expect(heard.at(-1)).toMatch(/^Tidy rows of other people's things\. You take what nobody will miss: /);
    expect(system.mock.calls.filter((c) => c[0].startsWith('The Three-Door Sett:')).length).toBe(1);
    expect(mine(g).places!.found).toContain(ID);
    expect(wokenAt(g, ID)).toBeUndefined();
    expect(placeSpent(g, ID)).toBe(true);
    expect(wildLook(g, ID, 'sett')).toBe('shut');
    expect(landPlate(g, ID)).toEqual({ name: 'The Three-Door Sett', line: 'Stopped up from inside, all three', spent: true });
    for (const act of ['door1', 'door2', 'door3']) expect(landAct(g, ID, act)).toBe('Stopped up from inside. Tomorrow.');
    expect(found(g)).toEqual(got);
    g.s.time += RUIN_DAY;
    expect(enter(g, 'hoard')).toBe(true);
    expect(system.mock.calls.filter((c) => c[0].startsWith('The Three-Door Sett:')).length).toBe(1);
  });

  it('nothing behind it: nothing given, nobody up, and the day is spent', () => {
    const { g, heard } = stage();
    expect(enter(g, 'empty')).toBe(true);
    expect(heard.at(-1)).toBe('Dust, and the spider is upset.');
    expect(found(g)).toEqual([]);
    expect(g.monsters.length).toBe(0);
    expect(enter(g, 'hoard')).toBe('Stopped up from inside. Tomorrow.');
  });

  it('is worth 20 to 35 gold a day, a claw one time in ten', () => {
    let sum = 0;
    let from = 0;
    for (const f of SETT_FINDS) {
      sum += (f.upTo - from) * MAT[f.id].baseValue * f.qty;
      if (f.id === 'pt_pilferclaw') expect(f.upTo - from).toBe(10);
      from = f.upTo;
    }
    expect(from).toBe(100);
    expect(sum / 100).toBeGreaterThanOrEqual(20);
    expect(sum / 100).toBeLessThanOrEqual(35);
  });

  it('the tenant: up at once at 18 to 24, cornered from its first tick, with no hole to run to however it is struck', () => {
    const levels = new Set<number>();
    const { g, heard, site } = stage();
    for (let d = 0; d < 40; d++) {
      g.monsters.length = 0;
      g.s.time += RUIN_DAY;
      enter(g, 'tenant');
      levels.add(wokenAt(g, ID)!.level);
    }
    expect([Math.min(...levels), Math.max(...levels)]).toEqual([18, 24]);
    expect(heard.at(-1)).toBe('Somebody was in.');
    const m = wokenAt(g, ID)!;
    expect(m.def.id).toBe('filchbrock');
    expect(Math.hypot(m.x - site.x - 0.5, m.y - site.y - 1.5)).toBeLessThan(1.5);
    expect([m.carrying, m.spawner, m.hp]).toEqual([true, -1, m.maxHp]);
    tick(g, 0.02);
    expect(m.target).toBe(g.actor.ref);
    expect(g.floaters.some((f) => f.text === 'cornered!')).toBe(true);
    m.hp = m.maxHp = 1e6;
    tick(g, 6, () => {
      g.hitMonster(m, 1, g.actor.ref);
      expect([m.fleeUntil, m.dennedUntil, m.den, m.den2]).toEqual([undefined, undefined, undefined, undefined]);
    });
    expect(m.target).toBe(g.actor.ref);
    expect(g.p.hp).toBeLessThan(1e6);
  });

  it('killed, it pays as any of its kind, leaves what it carried, and does not come back', () => {
    const { g } = stage();
    enter(g, 'tenant');
    const m = wokenAt(g, ID)!;
    const xp = g.p.xp.combat;
    g.loot.length = 0;
    tick(g, 0.1);
    g.hitMonster(m, 1e7, g.actor.ref);
    expect(m.dead).toBe(true);
    expect(g.p.xp.combat).toBeGreaterThan(xp);
    expect(g.loot.length).toBeGreaterThan(0);
    expect(wokenAt(g, ID)).toBeUndefined();
    tick(g, 400, undefined, 0.2);
    expect(g.monsters.filter((x) => x.woken && !x.dead)).toEqual([]);
  });

  it('left alone it goes after WAKE_STAY seconds and nobody is paid; not while somebody is at it', () => {
    const { g } = stage();
    enter(g, 'tenant');
    const m = wokenAt(g, ID)!;
    m.hp = m.maxHp = 1e6;
    tick(g, WAKE_STAY + 20, undefined, 0.05);
    expect(m.dead).toBe(false);
    g.hitMonster(m, 5, g.actor.ref);
    const xp = g.p.xp.combat;
    const gold = g.p.gold;
    g.loot.length = 0;
    const away = () => ((g.p.x = m.x + WAKE_NEAR + 12), (g.p.y = m.y));
    away();
    tick(g, WAKE_STAY - 2, away, 0.05);
    expect(m.dead).toBe(false);
    tick(g, 3, away, 0.05);
    expect(wokenAt(g, ID)).toBeUndefined();
    expect([g.p.xp.combat, g.p.gold, g.loot.length]).toEqual([xp, gold, 0]);
  });

  it("is each player's own: one's visit spends nobody else's, and one tenant is up at a time", () => {
    const { g } = stage();
    const ch = newGame('Bryn', 7).player;
    ch.x = g.p.x;
    ch.y = g.p.y;
    ch.hp = 1e6;
    ch.xp.combat = xpForLevel(24);
    ch.inv.fill(null);
    const b = g.addActor('bryn', 'p:Bryn', ch);
    expect(enter(g, 'tenant')).toBe(true);
    const m = wokenAt(g, ID)!;
    g.withActor(b, () => {
      // (the day is still theirs: they are asked to wait, whatever is behind the door)
      expect(wildLook(g, ID, 'sett')).toBe('open');
      for (const room of ROOMS) expect(enter(g, room)).toBe('Somebody has the tenant out already. Let them settle it first.');
      expect(placeSpent(g, ID)).toBe(false);
    });
    expect(g.monsters.filter((x) => x.woken).length).toBe(1);
    g.hitMonster(m, 1e7, g.actor.ref);
    g.withActor(b, () => expect(enter(g, 'tenant')).toBe(true));
    expect(wokenAt(g, ID)).not.toBe(m);
    expect(g.monsters.filter((x) => x.woken && !x.dead).length).toBe(1);
  });

  it('saved with the tenant up and loaded: the day stays spent, the tenant is gone', () => {
    const { g, site } = stage();
    enter(g, 'tenant');
    const json = saveJson(g.s);
    expect(json).not.toContain('woken');
    const cfg = harnessRealm();
    const again = new Game(migrate(JSON.parse(json)), 7, cfg, buildHarnessWorld(cfg));
    again.p.x = site.x + 0.5;
    again.p.y = site.y + 1.5;
    again.world.follow?.(again.p.x, again.p.y, 99);
    expect(wokenAt(again, ID)).toBeUndefined();
    expect(settRooms(again)).toEqual(settRooms(g));
    expect(landAct(again, ID, 'door1')).toBe('Stopped up from inside. Tomorrow.');
  });

  it('whoever is by says so, once a visit; nobody does on a page of the server', () => {
    const { g } = stage();
    const saw = vi.spyOn(g.sim.chatter, 'saw');
    const near = { name: 'Near' } as AgentState;
    vi.spyOn(g.sim.chatter, 'onlooker').mockReturnValue(near);
    enter(g, 'empty');
    enter(g, 'empty');
    expect(saw.mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([['wild.door', near, { p: g.p.name }]]);
    g.remoteOp = () => undefined;
    g.s.time += RUIN_DAY;
    enter(g, 'empty');
    expect(saw).toHaveBeenCalledTimes(1);
  });

  it('the solo world has none', () => {
    const g = new Game(newGame('T', 7), 7);
    expect((g.world.places ?? []).some((p) => p.id === ID)).toBe(false);
    expect(landAct(g, ID, 'door1')).toBe('Go closer first.');
  });
});
