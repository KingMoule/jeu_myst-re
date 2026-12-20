// S2.4 (docs/design/s24-ops.md "Build plan" §1, §5): Thistledown Croft's actions as ops, part 1 (claim, rest, build,
// storehouse, smokehouse, carter). For each op: the server's shape and place checks (`serverCheck`), the server's
// reading of its answers (`verdict`), and solo parity (`act` is exactly the old plain call).
import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { CLAIM_COST, RACK_SIZE, STRUCT, UPGRADE } from '../src/data/homestead';
import { xpForLevel } from '../src/data/skills';
import { addMat, countMat } from '../src/game/inventory';
import {
  build,
  buildUpgrade,
  claimCroft,
  hangRack,
  homefire,
  sendToPost,
  storeAll,
  takeDown,
  takeMat,
} from '../src/game/homestead';
import type { HomeStructId } from '../src/data/homestead';
import { act } from '../src/game/ops';
import { parity, serverCheck, verdict } from './s24-opcheck';

const T0 = 1_700_000_000_000;

/** A fresh game, the player at the croft's yard (or left in town), 5000 gold; claimed when asked. */
function croftGame(o: { at?: boolean; claimed?: boolean } = {}): Game {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  g.wallClock = () => T0;
  const c = g.world.croft!;
  if (o.at !== false) {
    g.p.x = c.bx + 4.5;
    g.p.y = c.by + 4.5;
  }
  g.path = [];
  g.p.gold = 5000;
  if (o.claimed) expect(claimCroft(g)).toBe(true);
  return g;
}

/** The goods and gold the next stage of a structure costs, put in the bags. */
function stockFor(g: Game, id: HomeStructId, stage = 0): void {
  for (const m of STRUCT[id].levels[stage].mats) addMat(g.p.inv, m.id, m.qty);
}

/** A claimed croft with `id` raised to its first stage. */
function raised(id: HomeStructId, o: { at?: boolean } = {}): Game {
  const g = croftGame({ claimed: true, ...o });
  stockFor(g, id);
  expect(build(g, id)).toBe(true);
  return g;
}

describe('S2.4 homestead ops: the croft', () => {
  // the worked example: copy its shape for every other op
  it('homeClaim: no arguments, only at the croft, done or said; solo act is the plain call', () => {
    const g = croftGame();
    expect(serverCheck(g, 'homeClaim', [])).toEqual([]);
    expect(serverCheck(g, 'homeClaim', [1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeClaim', [])).toBe('range');
    const gold = g.p.gold;
    expect(act(g, 'homeClaim')).toBe(true);
    expect(g.s.homestead).toBeTruthy();
    expect(g.p.gold).toBe(gold - CLAIM_COST);
    expect(verdict('homeClaim', true)).toEqual({ err: null });
    expect(act(g, 'homeClaim')).toBe(false); // claimed already
    expect(verdict('homeClaim', false)).toEqual({ err: 'said' });
    parity(() => croftGame(), 'homeClaim', [], (x) => claimCroft(x));
  });

  it('homeRest: no arguments, only at the croft; refused before the cottage (said); solo parity with homefire', () => {
    expect(serverCheck(croftGame(), 'homeRest', [])).toEqual([]);
    expect(serverCheck(croftGame(), 'homeRest', ['x'])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeRest', [])).toBe('range');
    const bare = croftGame({ claimed: true });
    expect(act(bare, 'homeRest')).toBe(false); // no cottage yet
    expect(verdict('homeRest', false)).toEqual({ err: 'said' });
    const g = raised('cottage');
    expect(act(g, 'homeRest')).toBe(true);
    expect(g.p.tonics?.some((t) => t.id.startsWith('boon_home'))).toBe(true);
    expect(verdict('homeRest', true)).toEqual({ err: null });
    expect(act(g, 'homeRest')).toBe(false); // once a realm day
    parity(() => raised('cottage'), 'homeRest', [], (x) => homefire(x));
  });

  it('homeBuild: only the four structure ids (an unknown id and a number are bad); builds the storehouse; parity with build', () => {
    const g = croftGame({ claimed: true });
    expect(serverCheck(g, 'homeBuild', ['storehouse'])).toEqual(['storehouse']);
    for (const id of ['storehouse', 'cottage', 'smokehouse', 'trophywall']) expect(serverCheck(g, 'homeBuild', [id])).toEqual([id]);
    expect(serverCheck(g, 'homeBuild', ['castle'])).toBe('bad');
    expect(serverCheck(g, 'homeBuild', [3])).toBe('bad');
    expect(serverCheck(g, 'homeBuild', ['storehouse', 1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeBuild', ['storehouse'])).toBe('range');
    expect(act(g, 'homeBuild', 'storehouse')).toBe(false); // no goods yet
    expect(verdict('homeBuild', false)).toEqual({ err: 'said' });
    stockFor(g, 'storehouse');
    const gold = g.p.gold;
    expect(act(g, 'homeBuild', 'storehouse')).toBe(true);
    expect(g.s.homestead!.lv.storehouse).toBe(1);
    expect(g.p.gold).toBe(gold - STRUCT.storehouse.levels[0].gold);
    expect(verdict('homeBuild', true)).toEqual({ err: null });
    parity(
      () => {
        const x = croftGame({ claimed: true });
        stockFor(x, 'storehouse');
        return x;
      },
      'homeBuild',
      ['storehouse'],
      (x) => build(x, 'storehouse'),
    );
  });

  it('homeUpgrade: only the upgrade ids; refused without its structure (said); parity with buildUpgrade', () => {
    const g = croftGame({ claimed: true });
    expect(serverCheck(g, 'homeUpgrade', ['henrun'])).toEqual(['henrun']);
    expect(serverCheck(g, 'homeUpgrade', ['cistern'])).toEqual(['cistern']);
    expect(serverCheck(g, 'homeUpgrade', ['moat'])).toBe('bad');
    expect(serverCheck(g, 'homeUpgrade', [1])).toBe('bad');
    expect(serverCheck(g, 'homeUpgrade', ['henrun', 1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeUpgrade', ['henrun'])).toBe('range');
    for (const m of UPGRADE.henrun.mats) addMat(g.p.inv, m.id, m.qty);
    g.p.xp.cultivation = xpForLevel(UPGRADE.henrun.level);
    expect(act(g, 'homeUpgrade', 'henrun')).toBe(false); // no hen coop
    expect(verdict('homeUpgrade', false)).toEqual({ err: 'said' });
    // the rain cistern needs only gold, goods and Cultivation
    const ready = () => {
      const x = croftGame({ claimed: true });
      for (const m of UPGRADE.cistern.mats) addMat(x.p.inv, m.id, m.qty);
      x.p.xp.cultivation = xpForLevel(UPGRADE.cistern.level);
      return x;
    };
    const c = ready();
    const gold = c.p.gold;
    expect(act(c, 'homeUpgrade', 'cistern')).toBe(true);
    expect(c.s.homestead!.up).toEqual(['cistern']);
    expect(c.p.gold).toBe(gold - UPGRADE.cistern.gold);
    expect(verdict('homeUpgrade', true)).toEqual({ err: null });
    parity(ready, 'homeUpgrade', ['cistern'], (x) => buildUpgrade(x, 'cistern'));
  });

  it('homeStoreAll and homeTake: take is (mat, all), null means everything, `constructor` is bad; a stored stack comes back; parity', () => {
    const g = croftGame({ claimed: true });
    expect(serverCheck(g, 'homeStoreAll', [])).toEqual([]);
    expect(serverCheck(g, 'homeStoreAll', ['x'])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeStoreAll', [])).toBe('range');
    expect(serverCheck(g, 'homeTake', ['plank_pine', 10])).toEqual(['plank_pine', 10]);
    expect(serverCheck(g, 'homeTake', ['plank_pine', null])).toEqual(['plank_pine', Infinity]);
    expect(serverCheck(g, 'homeTake', ['plank_pine'])).toEqual(['plank_pine', Infinity]);
    expect(serverCheck(g, 'homeTake', ['constructor', 1])).toBe('bad');
    expect(serverCheck(g, 'homeTake', ['no_such_mat', 1])).toBe('bad');
    expect(serverCheck(g, 'homeTake', [7, 1])).toBe('bad');
    expect(serverCheck(g, 'homeTake', ['plank_pine', 0])).toBe('bad');
    expect(serverCheck(g, 'homeTake', ['plank_pine', 1, 2])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeTake', ['plank_pine', 1])).toBe('range');
    // no storehouse: nothing stored, nothing to take (the game says so or nothing; the server reads both as refused)
    expect(act(g, 'homeStoreAll')).toBe(0);
    expect(verdict('homeStoreAll', 0)).toEqual({ err: 'said' });
    expect(act(g, 'homeTake', 'plank_pine', Infinity)).toBe(0);
    expect(verdict('homeTake', 0)).toEqual({ err: 'said' });
    // with a storehouse: the bags go in, a stack comes back
    const shed = () => {
      const x = raised('storehouse');
      addMat(x.p.inv, 'plank_pine', 20);
      return x;
    };
    const s = shed();
    const had = countMat(s.p.inv, 'plank_pine');
    expect(act(s, 'homeStoreAll')).toBeGreaterThan(0);
    expect(verdict('homeStoreAll', 5)).toEqual({ err: null });
    expect(s.s.homestead!.store.plank_pine).toBe(had);
    expect(countMat(s.p.inv, 'plank_pine')).toBe(0);
    expect(act(s, 'homeTake', 'plank_pine', 5)).toBe(5);
    expect(countMat(s.p.inv, 'plank_pine')).toBe(5);
    expect(act(s, 'homeTake', 'plank_pine', Infinity)).toBe(had - 5);
    expect(s.s.homestead!.store.plank_pine).toBeUndefined();
    expect(verdict('homeTake', 5)).toEqual({ err: null });
    parity(shed, 'homeStoreAll', [], (x) => storeAll(x));
    const stored = () => {
      const x = shed();
      storeAll(x);
      return x;
    };
    parity(stored, 'homeTake', ['plank_pine', 7], (x) => takeMat(x, 'plank_pine', 7));
    parity(stored, 'homeTake', ['plank_pine', Infinity], (x) => takeMat(x, 'plank_pine', Infinity));
  });

  it('homeHang and homeTakeDown: hang takes a material id; refused without a smokehouse (said); parity with hangRack and takeDown', () => {
    const g = croftGame({ claimed: true });
    addMat(g.p.inv, 'fish_minnow', 5);
    expect(serverCheck(g, 'homeHang', ['fish_minnow'])).toEqual(['fish_minnow']);
    expect(serverCheck(g, 'homeHang', ['constructor'])).toBe('bad');
    expect(serverCheck(g, 'homeHang', ['no_such_mat'])).toBe('bad');
    expect(serverCheck(g, 'homeHang', [4])).toBe('bad');
    expect(serverCheck(g, 'homeHang', ['fish_minnow', 1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeHang', ['fish_minnow'])).toBe('range');
    expect(serverCheck(g, 'homeTakeDown', [])).toEqual([]);
    expect(serverCheck(g, 'homeTakeDown', ['x'])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeTakeDown', [])).toBe('range');
    expect(act(g, 'homeHang', 'fish_minnow')).toBe(0); // no smokehouse
    expect(verdict('homeHang', 0)).toEqual({ err: 'said' });
    expect(act(g, 'homeTakeDown')).toBe(0);
    expect(verdict('homeTakeDown', 0)).toEqual({ err: 'said' });
    const smoke = () => {
      const x = raised('smokehouse');
      addMat(x.p.inv, 'fish_minnow', 5);
      return x;
    };
    const s = smoke();
    expect(act(s, 'homeHang', 'fish_minnow')).toBe(5);
    expect(s.s.homestead!.rack!.n).toBe(5);
    expect(countMat(s.p.inv, 'fish_minnow')).toBe(0);
    expect(verdict('homeHang', 5)).toEqual({ err: null });
    parity(smoke, 'homeHang', ['fish_minnow'], (x) => hangRack(x, 'fish_minnow'));
    // a day later what hung is smoked: take it down
    const done = () => {
      const x = smoke();
      hangRack(x, 'fish_minnow');
      x.wallClock = () => T0 + 86400_000;
      return x;
    };
    const d = done();
    const food = countMat(d.p.inv, 'food_minnow');
    expect(act(d, 'homeTakeDown')).toBe(5);
    expect(countMat(d.p.inv, 'food_minnow')).toBe(food + 5);
    expect(verdict('homeTakeDown', 5)).toEqual({ err: null });
    expect(RACK_SIZE[1]).toBeGreaterThanOrEqual(5);
    parity(done, 'homeTakeDown', [], (x) => takeDown(x));
  });

  it('homeCart: done when the carter sold or listed something, else said; parity with sendToPost', () => {
    const g = croftGame({ claimed: true });
    expect(serverCheck(g, 'homeCart', [])).toEqual([]);
    expect(serverCheck(g, 'homeCart', [1])).toBe('bad');
    expect(serverCheck(croftGame({ at: false }), 'homeCart', [])).toBe('range');
    expect(verdict('homeCart', { sold: 0, listed: 0, gold: 0 })).toEqual({ err: 'said' });
    expect(act(g, 'homeCart')).toEqual({ sold: 0, listed: 0, gold: 0 }); // nothing ready
    const loaded = () => {
      const x = raised('smokehouse');
      x.s.homestead!.ready = { food_minnow: 12 };
      return x;
    };
    const c = loaded();
    const r = act(c, 'homeCart');
    expect(r.sold + r.listed).toBe(12);
    expect(c.s.homestead!.ready).toEqual({});
    expect(verdict('homeCart', r)).toEqual({ err: null });
    expect(verdict('homeCart', { sold: 0, listed: 3, gold: 0 })).toEqual({ err: null });
    parity(loaded, 'homeCart', [], (x) => sendToPost(x));
  });

  it('storeMat and swapWall (S2.3 ops) now need the croft too: range from town', () => {
    expect(serverCheck(croftGame(), 'storeMat', ['plank_pine'])).toEqual(['plank_pine']);
    expect(serverCheck(croftGame({ at: false }), 'storeMat', ['plank_pine'])).toBe('range');
    expect(serverCheck(croftGame(), 'storeMat', [4])).toBe('bad');
    expect(serverCheck(croftGame(), 'swapWall', ['a', 'b'])).toEqual(['a', 'b']);
    expect(serverCheck(croftGame({ at: false }), 'swapWall', ['a', 'b'])).toBe('range');
    expect(serverCheck(croftGame(), 'swapWall', ['a'])).toBe('bad');
  });
});
