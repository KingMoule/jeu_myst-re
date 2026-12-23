// Crowds C2 (docs/design/town/crowds.md §3 "Its fire"): on the realm a fallen player wakes at the nearest town whose
// ground they have explored, the capital if none. Setup as tests/s33-explored.test.ts.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { respawnPoint } from '../src/game/outpost';
import { CN } from '../src/game/realm/chunkstore';
import { markExplored } from '../src/game/realm/explored';
import { harnessRealm, harnessState, type RealmGameWorld } from '../src/game/realm/harness';
import type { HubInfo } from '../src/game/realm/plan';
import { insideTown, townOf } from '../src/game/realm/town';
import { newGame } from '../src/game/save';

const CAPITAL = 'brindlehollow';
const LANDING = 'lampwrights_landing';

const realm = () => {
  const g = new Game(harnessState('Faller', 7), 7, harnessRealm());
  const w = g.world as RealmGameWorld;
  return { g, w, hub: (id: string) => w.big.plan.hub(id)! };
};
/** Mark `h`'s ground as walked, in `who`'s mask. */
const know = (who: Parameters<typeof markExplored>[0], h: HubInfo) => markExplored(who, h.musterX, h.musterY);
/** Stand the acting player a little way off `h` (the muster chunk not walked by this). */
const near = (g: Game, h: HubInfo) => {
  g.p.x = h.musterX + 60.5;
  g.p.y = h.musterY + 0.5;
};
/** A tile to wake on: open, safe, within the walls of a drawn town, close to its arrival point (no plan: its muster point). */
const goodWake = (w: RealmGameWorld, h: HubInfo, at: { x: number; y: number }) => {
  const [tx, ty] = [Math.floor(at.x), Math.floor(at.y)];
  const town = townOf(h.id);
  expect(w.walkable(tx, ty), h.id).toBe(true);
  expect(w.safeAt(tx, ty), h.id).toBe(true);
  if (town) expect(insideTown(town, tx - h.x, ty - h.y), h.id).toBe(true);
  const [ax, ay] = town ? [h.x + town.plan.arrive[0], h.y + town.plan.arrive[1]] : [h.musterX, h.musterY];
  expect(Math.max(Math.abs(tx - ax), Math.abs(ty - ay)), h.id).toBeLessThanOrEqual(3);
};

describe('wake at the nearest fire', () => {
  it('dead by the Landing, its ground explored: wakes there, the message names it, a tenth of the gold gone', () => {
    const { g, w, hub } = realm();
    const landing = hub(LANDING);
    know(g.s, landing);
    near(g, landing);
    g.p.gold = 500;
    g.playerDie('a test');
    goodWake(w, landing, g.p);
    expect(g.p.gold).toBe(450);
    expect(g.p.hp).toBe(g.stats.maxHp);
    expect(g.chat.some((m) => m.text.includes(`woke up in ${landing.name}.`))).toBe(true);
  }, 60_000);

  it('never been there: the capital, however near the other town is', () => {
    const { g, w, hub } = realm();
    near(g, hub(LANDING));
    const wake = respawnPoint(g);
    // the drawn capital: where newcomers arrive, not its muster point by the Stair
    expect(wake).toEqual(w.startAt);
    goodWake(w, hub(CAPITAL), wake);
  }, 60_000);

  it('two players, two masks: each wakes by what they themselves walked', () => {
    const { g, w, hub } = realm();
    const landing = hub(LANDING);
    const a = g.actor;
    const ch = harnessState('Bryn', 7).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    g.withActor(b, () => (know(b.mine, landing), near(g, landing)));
    near(g, landing);
    expect(respawnPoint(g).where).toBe(hub(CAPITAL).name);
    g.withActor(b, () => {
      const wake = respawnPoint(g);
      expect(wake.where).toBe(landing.name);
      goodWake(w, landing, wake);
    });
    expect(g.actor).toBe(a);
  }, 60_000);

  it('every woven town, once explored, is woken in on open ground; an unwoven one never', () => {
    const { w } = realm();
    for (const h of w.big.plan.hubs()) {
      const who = {};
      know(who, h);
      const wake = w.wakeAt(h.musterX, h.musterY, who);
      if (!h.woven) expect(wake.where, h.id).not.toBe(h.name);
      else {
        expect(wake.where, h.id).toBe(h.name);
        goodWake(w, h, wake);
      }
    }
  }, 60_000);

  it('the muster tile no longer walkable: the next tile', () => {
    const { w, hub } = realm();
    const landing = hub(LANDING);
    const who = {};
    know(who, landing);
    const real = w.big.walkable.bind(w.big);
    w.big.walkable = (x, y) => !(x === landing.musterX && y === landing.musterY) && real(x, y);
    const wake = w.wakeAt(landing.musterX, landing.musterY, who);
    w.big.walkable = real;
    expect([Math.floor(wake.x), Math.floor(wake.y)]).not.toEqual([landing.musterX, landing.musterY]);
    expect(wake.where).toBe(landing.name);
    goodWake(w, landing, wake);
  }, 60_000);

  it('looking for a town makes no chunk: only the chosen town\'s', () => {
    const { w } = realm();
    const chunk = (h: HubInfo) => (h.musterY >> 6) * CN + (h.musterX >> 6);
    const towns = w.big.plan.hubs().filter((h) => h.woven && h.id !== CAPITAL);
    const who = {};
    for (const h of towns) know(who, h);
    const cold = towns.filter((h) => !w.big.store.has(chunk(h)));
    expect(cold.length).toBeGreaterThan(2);
    const chosen = cold[0];
    expect(w.wakeAt(chosen.musterX, chosen.musterY, who).where).toBe(chosen.name);
    for (const h of cold.slice(1)) if (chunk(h) !== chunk(chosen)) expect(w.big.store.has(chunk(h)), h.id).toBe(false);
  }, 60_000);

  it('solo: the town as before, a tenth of the gold', () => {
    const g = new Game(newGame('Wick', 3303), 3303);
    expect(g.world.wakeAt).toBeUndefined();
    g.p.gold = 500;
    g.p.x += 40;
    g.playerDie('a test');
    expect(g.p.gold).toBe(450);
    expect(g.chat.some((m) => m.text.includes('woke up in Brindlehollow.'))).toBe(true);
  }, 60_000);
});
