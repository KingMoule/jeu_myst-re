// Q11b H2: a click on old-realm ruins is a `use` first, then a search (src/game/ruins.ts searchRuin). docs/design/quests3b-build.md §1 and §5.
import { describe, expect, it, vi } from 'vitest';
import { MAT } from '../src/data/items';
import { PLACE } from '../src/data/places';
import { QUEST } from '../src/data/quests';
import { dist, fmtGold } from '../src/core/util';
import type { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { abandon, accept, questStatus } from '../src/game/quests';
import { newGame } from '../src/game/save';
import { RUIN_DAY, RUIN_REACH, SHARD_SURE, ensureRuins, realmDay, rollRuin, ruinKey, ruinSearched, searchRuin, untilNextDay } from '../src/game/ruins';
import { agentSearchRuin } from '../src/game/ruinwalks';
import { SEED, clickPlace, hear, hero, setPart, standAt } from './questkit';

const Q = 'q_looping_hand';
const DONE_TODAY = /searched these ruins today|picked over today/;
/** The riddle taken, standing at ruin 0 at this hour. */
function atRuin(part: 'Day' | 'Dusk' = 'Dusk', i = 0): Game {
  const g = hero(40);
  expect(accept(g, Q)).toBe(true);
  setPart(g, part);
  standAt(g, g.world.ruins[i].x, g.world.ruins[i].y);
  return g;
}

const MISS = QUEST[Q].steps[0].miss!;
const SHARD = 'ruin_relic';
/** Every good in the bags, by id. */
const goods = (g: Game) => {
  const out: Record<string, number> = {};
  for (const e of g.p.inv) if (e?.kind === 'mat') out[e.id] = (out[e.id] ?? 0) + e.qty;
  return out;
};
/** What ruin `i` rolls today at this dry count. */
const roll = (g: Game, i: number, dry: number) => rollRuin(g.s.seed, i, realmDay(g.now), g.world.ruins[i].z, dry);
/** Move on to a day when ruin `i` rolls no shard at any of these dry counts. */
function bareDay(g: Game, i: number, ...dry: number[]) {
  let day = realmDay(g.now) + 1;
  while (dry.some((d) => rollRuin(g.s.seed, i, day, g.world.ruins[i].z, d).relic)) day++;
  g.s.time = day * RUIN_DAY;
}

describe('the riddle at the ruins', () => {
  it('ruins already searched today still take the answer, and the click is not told it came for nothing', () => {
    const g = atRuin('Day');
    searchRuin(g, 0);
    expect(ruinSearched(g, 0)).toBe(true);
    addMat(g.p.inv, 'ruin_relic', 1);
    setPart(g, 'Dusk');
    const n = countMat(g.p.inv, 'ruin_relic');
    const heard = hear(g);
    expect(searchRuin(g, 0)).toBe('done');
    expect(questStatus(g, Q)).toBe('ready');
    expect(countMat(g.p.inv, 'ruin_relic')).toBe(n - 1);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toEqual([]);
    // the next click is an ordinary one again
    searchRuin(g, 0);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toHaveLength(1);
  });

  it('a first search with no shard in the bags answers miss.items, then searches; even when that very search finds a shard (dry SHARD_SURE) the step is not done; a second click at the same ruins is, and gives nothing else (gold and goods unchanged)', () => {
    const g = atRuin('Dusk');
    ensureRuins(g.s).dry = SHARD_SURE;
    const heard = hear(g);
    expect(countMat(g.p.inv, SHARD)).toBe(0);
    expect(searchRuin(g, 0)).toBe('relic');
    expect(heard[0]).toBe(MISS.items);
    expect(heard.some((l) => l.includes(MAT[SHARD].name))).toBe(true);
    expect(questStatus(g, Q)).toBe('active');
    expect(countMat(g.p.inv, SHARD)).toBe(1);
    const gold = g.p.gold;
    const { [SHARD]: _shard, ...rest } = goods(g);
    heard.length = 0;
    expect(searchRuin(g, 0)).toBe('done');
    expect(questStatus(g, Q)).toBe('ready');
    expect(g.p.gold).toBe(gold);
    expect(goods(g)).toEqual(rest);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toEqual([]);
  });

  it('a click that answers nothing at ruins done today is told so as ever, riddle or not: no shard at Dusk, a shard by Day', () => {
    for (const [part, shard, word] of [['Dusk', 0, MISS.items], ['Day', 1, MISS.time]] as const) {
      const g = atRuin('Day');
      bareDay(g, 0, ensureRuins(g.s).dry);
      searchRuin(g, 0);
      if (shard) addMat(g.p.inv, SHARD, shard);
      setPart(g, part);
      const heard = hear(g);
      expect(searchRuin(g, 0)).toBe('done');
      expect(heard[0]).toBe(word);
      expect(heard.filter((l) => DONE_TODAY.test(l))).toHaveLength(1);
      expect(questStatus(g, Q)).toBe('active');
      expect(countMat(g.p.inv, SHARD)).toBe(shard);
    }
  });

  it('by Day with a shard: miss.time, the shard is kept, the search goes on as ever; from too far (standAt 5 tiles off): "far", no act, no toast', () => {
    const g = atRuin('Day');
    addMat(g.p.inv, SHARD, 1);
    const site = g.world.ruins[0];
    const off = 5;
    expect(off).toBeGreaterThan(RUIN_REACH);
    standAt(g, site.x + off, site.y);
    expect(dist(g.p.x, g.p.y, site.x + 0.5, site.y + 0.5)).toBe(off);
    const heard = hear(g);
    const act = vi.spyOn(g, 'act');
    expect(searchRuin(g, 0)).toBe('far');
    expect(act).not.toHaveBeenCalled();
    expect(heard).toEqual([]);

    standAt(g, site.x, site.y);
    const res = roll(g, 0, ensureRuins(g.s).dry);
    const gold = g.p.gold;
    expect(searchRuin(g, 0)).toBe(res.relic ? 'relic' : 'found');
    expect(heard[0]).toBe(MISS.time);
    expect(questStatus(g, Q)).toBe('active');
    expect(countMat(g.p.inv, SHARD)).toBe(res.relic ? 2 : 1);
    expect(g.p.gold).toBe(gold + res.gold);
    expect(ruinSearched(g, 0)).toBe(true);
  });

  it('ruins someone else picked over today (rs.today, as tests/landmarks4.test.ts stages it) answer too', () => {
    const g = atRuin('Dusk');
    const agent = g.s.agents[0];
    expect(agentSearchRuin(g, agent, 0)).not.toBe('none');
    expect(g.s.ruins!.by?.['0']).toBe(agent.name);
    addMat(g.p.inv, SHARD, 1);
    const n = countMat(g.p.inv, SHARD);
    const heard = hear(g);
    expect(searchRuin(g, 0)).toBe('done');
    expect(questStatus(g, Q)).toBe('ready');
    expect(countMat(g.p.inv, SHARD)).toBe(n - 1);
    expect(heard.filter((l) => DONE_TODAY.test(l))).toEqual([]);
  });

  it('the Drowned Shrine and the Stilt Lantern at Dusk with a shard: miss.place, nothing is taken', () => {
    for (const id of ['mf_shrine', 'mf_lantern']) {
      const g = atRuin('Dusk');
      addMat(g.p.inv, SHARD, 1);
      const heard = hear(g);
      clickPlace(g, id);
      expect(heard).toContain(MISS.place);
      expect(countMat(g.p.inv, SHARD)).toBe(1);
      expect(questStatus(g, Q)).toBe('active');
    }
  });
});

describe('the shard comes at the latest on the fourth search', () => {
  it('with the riddle running and no shard, a search at dry === SHARD_SURE finds one ("relic") where rollRuin says none, at every ruin of the realm; gold, goods and quantities are the roll\'s own; dry goes back to 0', () => {
    const count = hero(40).world.ruins.length;
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const g = atRuin('Dusk', i);
      bareDay(g, i, SHARD_SURE);
      const save = ensureRuins(g.s);
      save.dry = SHARD_SURE;
      const res = roll(g, i, SHARD_SURE);
      expect(res.relic).toBe(false);
      const gold = g.p.gold;
      const before = goods(g);
      expect(searchRuin(g, i)).toBe('relic');
      expect(g.p.gold).toBe(gold + res.gold);
      expect(goods(g)).toEqual({ ...before, [res.mat]: (before[res.mat] ?? 0) + res.qty, [SHARD]: 1 });
      expect(save.dry).toBe(0);
    }
  });

  it('at dry SHARD_SURE - 1, or without the riddle, or with it set aside (abandon), or with a shard already carried, the search gives exactly what rollRuin says', () => {
    const plain = (part: 'Day' | 'Dusk' = 'Dusk') => {
      const g = hero(40);
      setPart(g, part);
      standAt(g, g.world.ruins[0].x, g.world.ruins[0].y);
      return g;
    };
    const aside = atRuin();
    expect(abandon(aside, Q)).toBe(true);
    const carried = atRuin('Day');
    addMat(carried.p.inv, SHARD, 1);
    const cases: [Game, number][] = [
      [atRuin(), SHARD_SURE - 1],
      [plain(), SHARD_SURE],
      [aside, SHARD_SURE],
      [carried, SHARD_SURE],
    ];
    for (const [g, dry] of cases) {
      bareDay(g, 0, dry);
      const save = ensureRuins(g.s);
      save.dry = dry;
      const res = roll(g, 0, dry);
      const gold = g.p.gold;
      const before = goods(g);
      expect(searchRuin(g, 0)).toBe('found');
      expect(g.p.gold).toBe(gold + res.gold);
      expect(goods(g)).toEqual({ ...before, [res.mat]: (before[res.mat] ?? 0) + res.qty });
      expect(save.dry).toBe(dry + 1);
    }
  });
});

describe('nobody else notices', () => {
  it('without the riddle a search gives the same toasts, chat, bags, gold, save.dry and `search` act as before: for 8 ruins on one day, the result is rollRuin\'s, and the acts heard by a spy on g.act are ["use","ruin"] then ["search","ruin",1,<i>] (only the `use` when the ruins were done today)', () => {
    // (a realm has fewer than 8 ruins: the ruins of two realm seeds, on the same day)
    const searched: string[] = [];
    for (const seed of [SEED, SEED + 1]) {
      const g = hero(40, newGame('Q', seed));
      const ruins = g.world.ruins;
      const heard = hear(g);
      const act = vi.spyOn(g, 'act');
      for (let i = 0; i < ruins.length; i++) {
        standAt(g, ruins[i].x, ruins[i].y);
        const dry = ensureRuins(g.s).dry;
        const res = roll(g, i, dry);
        const gold = g.p.gold;
        const before = goods(g);
        heard.length = 0;
        act.mockClear();
        expect(searchRuin(g, i)).toBe(res.relic ? 'relic' : 'found');
        searched.push(`${seed}|${i}|${realmDay(g.now)}`);
        expect(heard).toEqual(
          res.relic
            ? [`Under a fallen lintel: a ${MAT[SHARD].name}!`, `You unearth a [${MAT[SHARD].name}] in the old-realm ruins.`]
            : [`You search the ruins: ${fmtGold(res.gold)} and ${res.qty} ${MAT[res.mat].name}.`],
        );
        expect(g.p.gold).toBe(gold + res.gold);
        const want: Record<string, number> = { ...before, [res.mat]: (before[res.mat] ?? 0) + res.qty };
        if (res.relic) want[SHARD] = (before[SHARD] ?? 0) + 1;
        expect(goods(g)).toEqual(want);
        expect(ensureRuins(g.s).dry).toBe(res.relic ? 0 : dry + 1);
        expect(act.mock.calls).toEqual([
          ['use', 'ruin'],
          ['search', 'ruin', 1, ruinKey(ruins[i], i)],
        ]);
        // done today: only the use
        heard.length = 0;
        act.mockClear();
        expect(searchRuin(g, i)).toBe('done');
        expect(heard).toEqual([`You have already searched these ruins today. Come back in ${Math.ceil(untilNextDay(g.now) / 3600)}h.`]);
        expect(act.mock.calls).toEqual([['use', 'ruin']]);
      }
    }
    expect(new Set(searched).size).toBe(8);
    expect(new Set(searched.map((x) => x.split('|')[2])).size).toBe(1);
  });

  it('with q_twice_lost running (a `guess` riddle) a click on ruins says nothing about the riddle: the ruins are no named place (PLACE["ruin"] is undefined)', () => {
    expect(PLACE['ruin']).toBeUndefined();
    const riddle = 'q_twice_lost';
    const g = hero(40);
    expect(accept(g, riddle)).toBe(true);
    const step = QUEST[riddle].steps[0];
    expect(step.guess).toBe(true);
    for (const h of step.holding!) addMat(g.p.inv, h.id, h.qty);
    setPart(g, 'Dawn');
    standAt(g, g.world.ruins[0].x, g.world.ruins[0].y);
    const heard = hear(g);
    searchRuin(g, 0);
    searchRuin(g, 0);
    for (const word of Object.values(step.miss!)) expect(heard).not.toContain(word);
    // the search's own word, then "done today": nothing else
    expect(heard.filter((l) => DONE_TODAY.test(l))).toHaveLength(1);
    expect(heard.filter((l) => l.startsWith('You search the ruins') || l.includes(MAT[SHARD].name) || DONE_TODAY.test(l))).toEqual(heard);
    for (const h of step.holding!) expect(countMat(g.p.inv, h.id)).toBeGreaterThanOrEqual(h.qty);
    expect(questStatus(g, riddle)).toBe('active');
  });

  it('two players, one Game: one answers the riddle at ruins the other searched today; each has their own run, shard and dry count (g.withActor, as tests/s33-ruins.test.ts)', () => {
    const g = atRuin('Day');
    const a = g.actor;
    const ch = newGame('Bryn', SEED).player;
    const b = g.addActor('bryn', 'p:Bryn', ch);
    ch.goalsDone = [...g.p.goalsDone];
    ch.xp.combat = g.p.xp.combat;
    bareDay(g, 0, 0, 1);
    // a searches by Day, carrying a shard: kept
    ensureRuins(g.s).dry = 1;
    addMat(g.p.inv, SHARD, 1);
    expect(searchRuin(g, 0)).toBe('found');
    // b takes the riddle and answers at the same ruins, which are still fresh to b
    g.withActor(b, () => {
      expect(accept(g, Q)).toBe(true);
      addMat(g.p.inv, SHARD, 1);
      setPart(g, 'Dusk');
      standAt(g, g.world.ruins[0].x, g.world.ruins[0].y);
      expect(searchRuin(g, 0)).toBe('found');
      expect(questStatus(g, Q)).toBe('ready');
      expect(countMat(g.p.inv, SHARD)).toBe(0);
    });
    expect(g.actor).toBe(a);
    expect(questStatus(g, Q)).toBe('active');
    expect(countMat(g.p.inv, SHARD)).toBe(1);
    expect(g.s.ruins!.dry).toBe(1 + 1);
    expect(b.mine.ruins!.dry).toBe(1);
  });
});
