// The launch gate (2026-12-22): a new character's first hours on the server's realm with its adventurers, driven by
// intents and ops only as a page would (time and levels are helped along where solo asks for hours); what two players and
// the adventurers trade; a machine that dies; what one player's page is told of another. Defects are `it.fails`.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { RealmHost } from '../server/realm';
import { RECIPES } from '../src/data/recipes';
import { MAT } from '../src/data/items';
import { WARE } from '../src/data/kiln';
import { xpForLevel, type SkillId } from '../src/data/skills';
import { BANK_BY_PERSONALITY } from '../src/data/chatbank';
import { CLOSED_TALK } from '../src/data/realmclosed';
import type { Game } from '../src/game/game';
import { COOP_COST, HIVE_COST, STRUCT } from '../src/data/homestead';
import { currentGoal } from '../src/game/goalmarker';
import { addMat, countMat } from '../src/game/inventory';
import { clayCut } from '../src/game/kiln';
import { fireAt } from '../src/game/kilnfire';
import { ensureNeeds } from '../src/game/needs';
import { markerSpots } from '../src/game/places';
import { offer } from '../src/game/quests';
import { mailboxOf } from '../src/game/mail';
import { MARKET_TAX } from '../src/game/market';
import { BRYN, WICK, as, open, put, viewer } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-launch-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let dirs = 0;
const fresh = () => join(root, `d${++dirs}`);
const cents = (n: number) => Math.round(n * 100) / 100;

/** A player's hands on a host: what they see, and their walks, clicks and ops, each until it is over. */
function hands(h: RealmHost, pid: string) {
  const v = viewer(h, pid);
  v.snap();
  const me = <T>(f: (g: Game) => T): T => as(h, pid, f);
  const D = (x: number, y: number) => me((g) => Math.hypot(x - g.p.x, y - g.p.y));
  const heal = () => {
    if (me((g) => g.p.hp / g.stats.maxHp) < 0.5) h.intent(pid, { t: 'eat' });
  };
  /** Frames (a tenth of a second each) until `f`, at most `sec`. */
  const until = (f: () => boolean, sec: number) => {
    for (let i = 0; i < sec * 10 && !f(); i++) {
      heal();
      v.frame();
    }
    return f();
  };
  const idle = (sec: number) => until(() => me((g) => !g.action), sec);
  const go = (x: number, y: number, near = 3) => {
    for (let k = 0; k < 5 && D(x, y) > near; k++) {
      const [tx, ty] = h.world.walkable(x, y) ? [x, y] : h.world.approachTile(x, y, ...me((g) => [g.p.x, g.p.y] as [number, number]))!;
      expect(h.intent(pid, { t: 'walk', x: tx, y: ty })).toBeNull();
      v.frame();
      until(() => D(x, y) <= near || me((g) => !g.path.length), 400);
    }
    expect(D(x, y), `walk to ${x},${y}`).toBeLessThanOrEqual(near + 1);
  };
  const station = (id: string) => {
    const s = h.world.stations.filter((q) => q.id === id).sort((a, b) => D(a.x, a.y) - D(b.x, b.y))[0];
    expect(s, id).toBeTruthy();
    if (D(s.x, s.y) > 40) go(s.x, s.y, 8);
    expect(h.intent(pid, { t: 'use', x: s.bx + 0.5, y: s.by + 0.5 })).toBeNull();
    expect(until(() => me((g) => g.openStation?.id) === id, 60), `${id} opens`).toBe(true);
  };
  const op = (name: string, ...args: unknown[]) => {
    const r = h.op(pid, name, args);
    v.frame();
    return r.err;
  };
  const have = (id: string) => me((g) => countMat(g.p.inv, id));
  const gather = (node: string, mat: string, n: number) => {
    const want = have(mat) + n;
    for (let k = 0; k < 60 && have(mat) < want; k++) {
      const [x, y] = me((g) => [g.p.x, g.p.y]);
      const near = () => h.world.nodesIn(Math.floor(x - 90), Math.floor(y - 90), Math.ceil(x + 90), Math.ceil(y + 90)).filter((q) => q.def.id === node && q.charges > 0);
      // (the few there may all be spent at once, adventurers work them too: they come back within half a minute)
      until(() => near().length > 0, 45);
      const q = near().sort((a, b) => D(a.x, a.y) - D(b.x, b.y))[0];
      expect(q, `a ${node} near ${x},${y}`).toBeTruthy();
      if (D(q.x, q.y) > 40) go(q.x, q.y, 4);
      expect(h.intent(pid, { t: 'gather', x: q.x, y: q.y })).toBeNull();
      until(() => have(mat) >= want || me((g) => !g.action), 90);
    }
    expect(have(mat), mat).toBeGreaterThanOrEqual(want);
  };
  /**
   * Red clay, from the nearest cut in the bank with nothing over level 4 living beside it. (The very nearest may lie in a
   * bandits' den, as the one at 653,1083: who digs does not fight back, and a newcomer falls there within ten seconds, each
   * time. Which of the two is nearer hangs on where the errands before it end; the goal's own mark does not look at it yet.)
   */
  const dig = (n: number) => {
    const [x, y] = me((g) => [g.p.x, g.p.y]);
    const near = h.world.nodesIn(Math.floor(x - 90), Math.floor(y - 90), Math.ceil(x + 90), Math.ceil(y + 90));
    const cut = near.map((q) => clayCut(h.world, q)).filter((c) => c?.clay === 'clay_red' && !h.world.spawnersIn(c.x - 14, c.y - 14, c.x + 15, c.y + 15).some((q) => q.level > 4)).sort((a, b) => D(a!.x, a!.y) - D(b!.x, b!.y))[0]!;
    expect(cut, `a cut near ${x},${y}`).toBeTruthy();
    if (D(cut.x, cut.y) > 40) go(cut.x, cut.y, 4);
    expect(h.intent(pid, { t: 'dig', x: cut.x, y: cut.y })).toBeNull();
    until(() => have('clay_red') >= n || me((g) => !g.action), 200);
    expect(have('clay_red')).toBeGreaterThanOrEqual(n);
  };
  const kill = (id: number) => {
    const m = h.game.monsters.find((q) => q.id === id)!;
    until(() => {
      if (me((g) => !g.action) && !m.dead && D(m.x, m.y) < 47) h.intent(pid, { t: 'atk', id });
      return m.dead;
    }, 90);
    return m.dead;
  };
  const hunt = (n: number, max = 6) => {
    for (let k = 0, got = 0; got < n; k++) {
      expect(k, 'hunts').toBeLessThan(n * 8);
      const m = h.game.monsters.filter((q) => !q.dead && !q.boss && !q.elite && q.level <= max && D(q.x, q.y) < 46).sort((a, b) => D(a.x, a.y) - D(b.x, b.y))[0];
      if (!m) go(580, 1010 + (k % 3) * 8, 4);
      else if (kill(m.id)) got++;
      until(() => me((g) => g.p.hp > g.stats.maxHp * 0.8), 60);
    }
  };
  const craft = (id: string, n: number) => {
    const r = RECIPES.find((q) => q.id === id)!;
    station(r.station);
    expect(op('craftStart', id, n), id).toBeNull();
    idle(120);
  };
  const place = (kind: string) => {
    const s = markerSpots(h.world).filter((p) => p.kind === kind)[0];
    expect(s, kind).toBeTruthy();
    go(Math.floor(s.x), Math.floor(s.y), 6);
    const at = markerSpots(h.world).filter((p) => p.kind === kind)[0]; // (its chunk is awake now: where it really is)
    expect(h.intent(pid, { t: 'use', x: at.x, y: at.y }), kind).toBeNull();
    idle(40);
  };
  const level = (sk: SkillId, l: number) => me((g) => ((g.p.xp[sk] = Math.max(g.p.xp[sk], xpForLevel(l))), g.recalc()));
  const give = (id: string, q: number) => me((g) => addMat(g.p.inv, id, q));
  return { v, me, D, until, go, station, op, have, gather, dig, kill, hunt, craft, place, level, give };
}
const making = (mat: string) => RECIPES.find((r) => r.outMat?.id === mat)!.id;

describe('a new character on the realm', () => {
  it('every goal the panel shows, in its order, is done by doing what it says; no error, nothing refused', async () => {
    const o = await open(fresh(), { folk: 60 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    const p = hands(h, WICK);
    p.until(() => false, 2);
    const later = (secs: number) => {
      const t = h.game.wallClock() + secs * 1000;
      h.game.wallClock = () => t;
    };
    /** What each goal says, done, and no more: up to the forge, what one goal gathers is enough for the bench of the next. */
    const DO: Record<string, () => void> = {
      chop: () => p.gather('tree_pine', 'log_pine', 6),
      slime: () => p.hunt(3),
      post: () => {
        p.station('market');
        p.until(() => false, 3);
        expect(p.me((g) => g.p.goalsDone), 'the Post open is not yet a price looked at').not.toContain('post');
        expect(p.op('lookPrice', 'plank_pine')).toBeNull();
      },
      sell: () => (p.station('vendor'), expect(p.op('sellToVendor', p.me((g) => g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'plank_pine')), false)).toBeNull()),
      plank: () => p.craft(making('plank_pine'), 3),
      lore: () => { while (p.me((g) => g.p.lore?.n.tree_pine ?? 0) < 30) p.gather('tree_pine', 'log_pine', 4); }, // (harvests, not logs: a harvest may give two)
      fish: () => p.gather('fish_minnow', 'fish_minnow', 5),
      cook: () => p.craft(making('food_minnow'), 5),
      steel: () => p.hunt(9, 2), // (the slimes the hint speaks of; three were won before)
      lookout: () => p.place('gw_lookout'),
      cache: () => p.place('gw_cache'),
      cairn: () => p.place('gw_cairn'),
      seeds: () => {
        p.station('vendor');
        if (!p.have('seed_hearthroot')) expect(p.op('buyFromVendor', 'seed_hearthroot', 1)).toBeNull();
        p.station('field');
        expect(p.op('plant', 0, 'seed_hearthroot')).toBeNull();
      },
      herbs: () => p.gather('herb_dawnpetal', 'herb_dawnpetal', 5),
      brew: () => p.craft(making('pot_heal_1'), 1),
      fire: () => {
        p.dig(8);
        p.gather('tree_pine', 'log_pine', 8);
        p.station('kiln');
        expect(p.op('kilnSet', 'ware_flask')).toBeNull();
        // (by the words alone: a log whenever it is low or sinking)
        const rung = p.until(() => {
          const f = p.me((g) => fireAt(g.p.kiln!, WARE.ware_flask, g.level('kilncraft'), g.now));
          if (!f.done && !f.burning && (f.cue === 'low' || f.cue === 'sinking')) expect(p.op('kilnFeed', 'log_pine')).toBeNull();
          return f.done;
        }, 200);
        expect(rung, 'the ware rings').toBe(true);
        expect(p.op('kilnDraw')).toBeNull();
      },
      quaff: () => (p.me((g) => (g.p.hp = 20)), h.intent(WICK, { t: 'quaff' })),
      mine: () => p.gather('rock_copper', 'ore_copper', 20),
      smelt: () => (p.craft(making('bar_copper'), 10), p.craft('smith_sword_1', 1)),
      rootgrubber: () => {
        p.level('combat', 9);
        p.place('gw_den');
        const boar = h.game.monsters.find((m) => m.place === 'gw_den' && !m.dead)!;
        expect(boar, 'the boar wakes').toBeTruthy();
        p.me((g) => (g.p.hp = g.stats.maxHp));
        boar.hp = 40; // (a character in starter gear: the fight is shortened, the last blows are theirs)
        expect(p.kill(boar.id)).toBe(true);
      },
      talisman: () => (p.give('hide', 2), p.craft(RECIPES.find((r) => r.station === 'lodge' && /Hidebound/.test(r.name))!.id, 1)),
      virtue: () => expect(p.op('equip', p.me((g) => g.p.inv.findIndex((e) => e?.kind === 'item' && !!e.item.virtue)))).toBeNull(),
      tan: () => (p.give('hide', 24), p.give('log_pine', 8), p.craft(making('leather_barktan'), 8)),
      satchel: () => (p.give('plank_pine', 2), p.level('leatherwork', 2), p.craft('tan_pack_1', 1)),
      firstcourse: () => (p.give('st_fieldstone', 20), p.craft('mason_block_1', 10), expect(p.op('deliverBlocks', 'wk_brindle_way', 10)).toBeNull()),
      // (three pinions, and gear for five slots, are an hour's luck: given)
      pinion: () => p.give('kite_pinion', 3),
      gear: () =>
        p.me((g) => {
          for (const slot of ['head', 'chest', 'feet'] as const) g.p.equip[slot] ??= { ...g.p.equip.weapon!, uid: `qa_${slot}` };
        }),
      disenchant: () => {
        p.me((g) => {
          const i = g.p.inv.findIndex((e) => !e);
          g.p.inv[i] = { kind: 'item', item: { ...g.p.equip.weapon!, uid: 'qa_break' } };
          g.p.xp.enchanting = xpForLevel(2) - 1;
        });
        p.station('runestone');
        expect(p.op('playerDisenchant', p.me((g) => g.p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === 'qa_break')))).toBeNull();
      },
      repair: () => {
        p.me((g) => ((g.p.gold += 200), (g.p.equip.weapon!.dur = 5)));
        p.station('vendor');
        expect(p.op('playerRepairAll')).toBeNull();
      },
      c10: () => p.level('combat', 10),
      // S3.5b: the walk out to the croft, and its ops (the purse, the goods and the days are given)
      claim: () => (p.station('homestead'), p.me((g) => (g.p.gold += 2000)), expect(p.op('homeClaim')).toBeNull()),
      raise: () => {
        for (const m of STRUCT.storehouse.levels[0].mats) p.give(m.id, m.qty);
        p.station('homestead');
        expect(p.op('homeBuild', 'storehouse')).toBeNull();
      },
      kitchen: () => {
        p.give('seed_hearthroot', 1);
        p.station('homestead');
        expect(p.op('homeSow', 0, 'seed_hearthroot')).toBeNull();
        later(3600);
        expect(p.op('homeHarvest', 0)).toBeNull();
      },
      skep: () => {
        for (const m of HIVE_COST.mats) p.give(m.id, m.qty);
        p.level('cultivation', 8);
        p.station('homestead');
        expect(p.op('homeHive')).toBeNull();
        later(3600);
        expect(p.op('homeHoney')).toBeNull();
      },
      coop: () => {
        for (const m of COOP_COST.mats) p.give(m.id, m.qty);
        p.level('cultivation', 10);
        p.station('homestead');
        expect(p.op('homeCoop')).toBeNull();
        later(86_400);
        expect(p.op('homeEggs')).toBeNull();
      },
      mire: () => {
        p.level('combat', 15);
        // (the way there on foot is a test of its own, below: here they are set down inside the second land's town)
        const c = h.world.big.plan.hub('sallowmere')!;
        put(h, WICK, c.musterX, c.musterY);
        p.until(() => false, 3);
      },
    };
    const done: string[] = [];
    for (;;) {
      const goal = currentGoal(p.me((g) => g.p.goalsDone), true)!;
      if (!DO[goal.id]) break;
      expect(done, `${goal.id} is still asked after it was done`).not.toContain(goal.id);
      done.push(goal.id);
      DO[goal.id]();
      p.me((g) => g.checkGoals());
      p.until(() => false, 1);
      expect(p.me((g) => g.p.goalsDone), goal.id).toContain(goal.id);
    }
    // the first path to its end, and to the second land; what is left is far places, a purse and levels
    // (three pinions may come of the kites met on the way, by the hour's luck: that goal is then paid before it is asked)
    const early = done.includes('pinion') ? '' : 'pinion';
    expect(done).toEqual(['chop', 'slime', 'plank', 'post', 'sell', 'fish', 'cook', 'herbs', 'brew', 'quaff', 'mine', 'smelt', 'steel', 'fire', 'lookout', 'cairn', 'cache', 'seeds', 'lore', 'rootgrubber', 'talisman', 'virtue', 'tan', 'satchel', 'firstcourse', 'pinion', 'gear', 'disenchant', 'repair', 'c10', 'claim', 'raise', 'kitchen', 'skep', 'coop', 'mire'].filter((id) => id !== early));
    expect(currentGoal(p.me((g) => g.p.goalsDone), true)!.id).toBe('ferryman');
    // the Questbook opened on the way, with something on offer
    expect(p.me((g) => offer(g)).length).toBeGreaterThan(0);
    // the second land's town: each of its windows opens
    const c = h.world.big.plan.hub('sallowmere')!;
    for (const s of h.world.stations.filter((q) => Math.hypot(q.x - c.x, q.y - c.y) < 40)) p.station(s.id);
    expect(o.errors).toEqual([]);
    await o.close();
  }, 180_000);

  it('a click on a tree right after a fight is never lost: the wood comes, or the character fell on the way', async () => {
    // (scripts/realmshot.mjs once waited 20 s for nothing: a tree 30 tiles off can be 80 steps away, 18 s of walking; and a
    // character who dies on the way wakes in town without their errand, as in the solo game)
    const o = await open(fresh(), { folk: 60 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    const p = hands(h, WICK);
    p.go(580, 1012, 4);
    const ends: Record<string, number> = {};
    for (let k = 0; k < 40; k++) {
      p.me((g) => (g.p.hp = g.stats.maxHp));
      const m = h.game.monsters.filter((q) => !q.dead && !q.boss && !q.elite && q.level < 6 && p.D(q.x, q.y) < 40).sort((a, b) => p.D(a.x, a.y) - p.D(b.x, b.y))[0];
      if (m) p.kill(m.id);
      const [x, y] = p.me((g) => [g.p.x, g.p.y]);
      const trees = h.world.nodesIn(Math.floor(x - 34), Math.floor(y - 34), Math.ceil(x + 34), Math.ceil(y + 34)).filter((n) => n.def.id === 'tree_pine' && n.charges > 0 && p.D(n.x, n.y) > 22);
      const tree = trees[k % Math.max(1, trees.length)];
      if (!tree) {
        p.go(580, 1012, 4);
        continue;
      }
      const [had, deaths] = p.me((g) => [g.p.stats.gathered, g.p.stats.deaths]);
      expect(h.intent(WICK, { t: 'gather', x: tree.x, y: tree.y })).toBeNull();
      p.until(() => p.me((g) => !g.action || g.p.stats.gathered > had), 120);
      const end = p.me((g) => (g.p.stats.gathered > had ? 'wood' : g.p.stats.deaths > deaths ? 'died' : tree.charges <= 0 ? 'felled by another' : 'lost'));
      ends[end] = (ends[end] ?? 0) + 1;
    }
    expect(ends.lost).toBeUndefined();
    expect(ends.wood).toBeGreaterThan(10);
    await o.close();
  }, 120_000);

  it('death: a tenth of the purse, nothing of the bags; awake in the capital, whole, and able to act', async () => {
    const o = await open(fresh(), { folk: 40 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    const p = hands(h, WICK);
    p.go(580, 1012, 4);
    p.me((g) => (g.p.gold = 500));
    p.give('log_oak', 30);
    const bags = p.me((g) => JSON.stringify(g.p.inv));
    p.me((g) => g.hurtPlayer(1e9, 1, 'a test'));
    expect(p.me((g) => [cents(g.p.gold), g.p.stats.deaths, g.p.hp === g.stats.maxHp])).toEqual([450, 1, true]);
    expect(p.me((g) => JSON.stringify(g.p.inv))).toBe(bags);
    expect(p.me((g) => h.world.safeAt(g.p.x, g.p.y))).toBe(true);
    p.station('vendor');
    await o.close();
  }, 60_000);
});

describe('the road to another town', () => {
  /** How many of `n` walks from the capital's square to a hub arrive (starter gear, ten minnows, nobody fought). */
  const walks = async (hub: string, combat: number, n: number) => {
    const o = await open(fresh(), { folk: 40 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    const p = hands(h, WICK);
    const c = h.world.big.plan.hub(hub)!;
    let arrived = 0;
    for (let k = 0; k < n; k++) {
      put(h, WICK, 528, 1000);
      p.level('combat', combat);
      p.me((g) => ((g.p.hp = g.stats.maxHp), (g.p.inv[0] = { kind: 'mat', id: 'food_minnow', qty: 10 })));
      const deaths = p.me((g) => g.p.stats.deaths);
      expect(h.intent(WICK, { t: 'walk', x: c.x, y: c.y })).toBeNull();
      if (p.until(() => p.D(c.x, c.y) < 8 || p.me((g) => g.p.stats.deaths) > deaths, 450) && p.D(c.x, c.y) < 8) arrived++;
    }
    await o.close();
    return arrived;
  };

  it('Hollin Cross, the near one: a character of combat 12 gets there', async () => {
    expect(await walks('hollin_cross', 12, 3)).toBeGreaterThanOrEqual(2);
  }, 60_000);

  // (was a defect: the fen's hunters stood at the road's very edge, and 20 of 20 died on the way; content.ts clearVerges)
  it('Sallowmere: a character of combat 10, the middle of its land, gets there nearly every time', async () => {
    expect(await walks('sallowmere', 10, 6)).toBeGreaterThanOrEqual(5);
  }, 60_000);
});

describe('value on the realm with its adventurers', () => {
  it('two players trade through the book; one contract and one Need pay one of them, once; a stop and a start change none of it', async () => {
    const d = fresh();
    const o = await open(d, { folk: 60 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    await h.join(BRYN, 'Bryn');
    for (let i = 0; i < 400; i++) h.tick();
    const at = (pid: string, id: string) => {
      const s = h.world.stations.find((q) => q.id === id)!;
      put(h, pid, s.x, s.y);
    };
    const purse = (pid: string) => as(h, pid, (g) => cents(g.p.gold + mailboxOf(g).gold));
    // a price no adventurer asks or bids (they believe in three times a good's worth at most): the two meet each other
    at(WICK, 'market');
    at(BRYN, 'market');
    const mat = Object.keys(MAT).find((id) => !h.game.s.market.orders.some((x) => x.mat === id) && !id.startsWith('food') && MAT[id].baseValue * 3 < 400)!;
    as(h, WICK, (g) => ((g.p.gold = 100), addMat(g.p.inv, mat, 10)));
    as(h, BRYN, (g) => (g.p.gold = 4000));
    expect(h.op(WICK, 'marketSell', [mat, 400, 10])).toEqual({ err: null });
    expect(h.op(BRYN, 'marketBuy', [mat, 400, 4])).toEqual({ err: null });
    const got = (pid: string) => as(h, pid, (g) => countMat(g.p.inv, mat) + (mailboxOf(g).mats[mat] ?? 0));
    expect([got(WICK), got(BRYN), purse(BRYN)]).toEqual([0, 4, 2400]);
    expect(purse(WICK)).toBeCloseTo(100 + 1600 * (1 - MARKET_TAX), 1);
    // a contract both can fill
    at(WICK, 'contracts');
    at(BRYN, 'contracts');
    const c = h.game.s.contracts.open.find((x) => !x.forYou && x.expiresAt > h.game.s.time + 60)!; // (one past its time stays on the list until the board is next tidied)
    for (const pid of [WICK, BRYN]) as(h, pid, (g) => addMat(g.p.inv, c.mat, c.qty));
    const before = [purse(WICK), purse(BRYN)];
    expect([h.op(WICK, 'playerHandIn', [c.id]).err, h.op(BRYN, 'playerHandIn', [c.id]).err, h.op(WICK, 'playerHandIn', [c.id]).err]).toEqual([null, 'gone', 'gone']);
    expect(purse(WICK)).toBeGreaterThan(before[0]);
    expect(purse(BRYN)).toBe(before[1]);
    // an adventurer's Need: their coin goes to the one who fills it, their goods come
    // (who is on follows the real clock, and so does what stands on the board: wait for one if it must be)
    const need = () => ensureNeeds(h.game.s).open.find((x) => x.kind !== 'gear' && !x.q && x.mat && h.game.sim.byId(x.by));
    for (let i = 0; i < 40 && !need(); i++) for (let k = 0; k < 100; k++) h.tick();
    const n = need();
    expect(n, 'a Need on the board').toBeTruthy();
    if (n) {
      for (const pid of [WICK, BRYN]) as(h, pid, (g) => addMat(g.p.inv, n.mat!, n.qty!));
      // (who is on, and so whose Need comes first, follows the clock: its poster may be short of the coin)
      h.game.sim.byId(n.by)!.gold += 10_000;
      const b = purse(BRYN);
      expect([h.op(BRYN, 'playerFill', [n.id]).err, h.op(WICK, 'playerFill', [n.id]).err]).toEqual([null, 'gone']);
      expect(purse(BRYN)).toBeGreaterThan(b);
    }
    const mine = (x: RealmHost, pid: string) => as(x, pid, (g) => JSON.stringify([g.p.gold, g.p.inv, g.p.equip, mailboxOf(g)]));
    const kept = [mine(h, WICK), mine(h, BRYN)];
    const book = (x: RealmHost) => x.game.s.market.orders.filter((q) => q.mat === mat).map((q) => [q.owner, q.price, q.qty] as const);
    expect(book(h)).toEqual([['p:1', 400, 6]]);
    await o.close();
    const left = book(h); // (the stop books what the adventurers in town still had to do: one may put the same good up)
    expect(left[0]).toEqual(['p:1', 400, 6]);
    const back = await open(d, { folk: 60 });
    await back.host.join(WICK);
    await back.host.join(BRYN);
    expect([mine(back.host, WICK), mine(back.host, BRYN)]).toEqual(kept);
    expect(book(back.host)).toEqual(left);
    await back.close();
  }, 120_000);

  it('the machine dies (the folder as it lies, nothing closed): everyone, the book and the adventurers are at the last save', async () => {
    const d = fresh();
    const o = await open(d, { folk: 60 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    await h.join(BRYN, 'Bryn');
    for (let i = 0; i < 200; i++) h.tick();
    const s = h.world.stations.find((q) => q.id === 'market')!;
    for (const pid of [WICK, BRYN]) put(h, pid, s.x, s.y);
    as(h, WICK, (g) => addMat(g.p.inv, 'log_oak', 40));
    expect(h.op(WICK, 'marketSell', ['log_oak', 90_000, 10])).toEqual({ err: null });
    const all = (x: RealmHost) =>
      JSON.stringify([
        [WICK, BRYN].map((pid) => as(x, pid, (g) => [cents(g.p.gold), g.p.inv, g.p.equip, mailboxOf(g)])),
        x.game.s.market.orders.map((q) => [q.id, q.owner, q.mat, q.price, q.qty]),
        x.game.s.market.listings.map((l) => [l.id, l.item.uid, l.seller]),
        x.game.s.agents.map((a) => [a.id, cents(a.gold), a.bag]),
      ]);
    await h.save('periodic');
    const saved = all(h);
    // after the save: trades and a minute's life, lost with the machine
    expect(h.op(WICK, 'marketSell', ['log_oak', 90_000, 20])).toEqual({ err: null });
    for (let i = 0; i < 600; i++) h.tick();
    expect(all(h)).not.toBe(saved);
    const dead = fresh();
    cpSync(d, dead, { recursive: true, filter: (f) => !f.endsWith('server.lock') }); // (this process lives and holds the lock)
    const back = await open(dead, { folk: 60 });
    await back.host.join(WICK);
    await back.host.join(BRYN);
    expect(all(back.host)).toBe(saved);
    expect(back.errors).toEqual([]);
    await back.close();
    await o.close();
  }, 120_000);
});

describe('what a page is told', () => {
  it('beside another player: a figure and a name, never an adventurer; nothing of their purse, bags, mail or id', async () => {
    const o = await open(fresh(), { folk: 40 });
    const h = o.host;
    await h.join(WICK, 'Wick');
    await h.join(BRYN, 'Bryn');
    for (let i = 0; i < 40; i++) h.tick();
    as(h, BRYN, (g) => ((g.p.gold = 7_654_321), addMat(g.p.inv, 'log_oak', 98_765), (mailboxOf(g).gold = 5_432_198)));
    const v = viewer(h, WICK);
    let told = JSON.stringify(v.snap());
    for (let i = 0; i < 300; i++) told += JSON.stringify(v.frame());
    expect(told).toContain('"Bryn"');
    for (const no of [BRYN, WICK, '7654321', '98765', '5432198', 'hm1_']) expect(told.includes(no), no).toBe(false);
    const roster = (v.snap() as unknown as { gs: { folk: unknown[][] } }).gs.folk;
    expect(roster.length).toBe(h.game.s.agents.length);
    expect(roster.some((r) => r[1] === 'Bryn' || r[1] === 'Wick')).toBe(false);
    await o.close();
  }, 60_000);

  it('no idle line promises a boss on a realm that has none', () => {
    const said = Object.values(BANK_BY_PERSONALITY.idle!).flat().filter((l) => /\bboss\b/.test(l));
    expect(said.length).toBeGreaterThan(0);
    for (const line of said) expect(CLOSED_TALK.test(line), line).toBe(true);
  });
});
