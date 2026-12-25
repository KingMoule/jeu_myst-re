// QA of the last four quests of the three threads (docs/design/quests4.md, release B): on a host, by the ops and clicks a page
// sends, the server started again between every two steps; what is done out of order or before the quest was taken counts for
// nothing, a refused hand-over takes nothing, a reward is paid once.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { QUEST } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import type { Monster } from '../src/game/game';
import { applyElite } from '../src/game/elites';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat, countMat } from '../src/game/inventory';
import { noteBeast } from '../src/game/beastlore';
import { lampHung } from '../src/game/places';
import { handOverTo, newQuestSave, questStatus } from '../src/game/quests';
import type { DayPart } from '../src/render/daylight';
import { at as clockAt, hear, hero, setPart } from './questkit';
import { WICK, as, open, put, type Opened } from './s36-kit';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const LIMIT = 120_000;
const DONE = ['q_feathers_opinion', 'q_pot_with_a_lid', 'q_not_even_the_smell', 'q_held_to_straw'];

/** One player on a host that can be started again. */
async function table(level: number, done: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'hm-qaweb-'));
  dirs.push(dir);
  let o: Opened = await open(dir);
  let part: DayPart = 'Day';
  const h = () => o.host;
  const me = <T>(fn: Parameters<typeof as<T>>[2]) => as(h(), WICK, fn);
  const ticks = (n: number) => {
    for (let i = 0; i < n; i++) h().tick();
  };
  const hour = (p: DayPart) => void ((part = p), (h().game.wallClock = () => clockAt(p)));
  hour('Day');
  await h().join(WICK, 'Wick');
  me((g) => {
    g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
    for (const k in g.p.xp) g.p.xp[k as keyof typeof g.p.xp] = xpForLevel(level);
    g.p.quests = { ...newQuestSave(), d: [...done] };
    g.p.inv = g.p.inv.map(() => null);
    g.p.beasts = {};
    g.recalc();
    g.p.hp = g.stats.maxHp;
  });
  const beside = (x: number, y: number) => {
    const [ax, ay] = h().game.world.approachTile(x, y, x, y + 3) ?? [x, y];
    put(h(), WICK, ax, ay);
    ticks(60);
  };
  const t = {
    me,
    ticks,
    hour,
    beside,
    op: (name: string, ...args: unknown[]) => h().op(WICK, name, args),
    step: (id: string) => me((g) => g.p.quests!.a[id]?.s ?? questStatus(g, id)),
    give: (mats: Record<string, number>) => me((g) => { for (const id in mats) expect(addMat(g.p.inv, id, mats[id]), id).toBe(0); }),
    has: (id: string) => me((g) => countMat(g.p.inv, id)),
    station: (id: string) => {
      const hub = h().world.big.plan.hub('brindlehollow')!;
      put(h(), WICK, hub.musterX, hub.musterY);
      ticks(60);
      const st = h().game.world.stationNear!(id, hub.x, hub.y)!;
      beside(st.x, st.y);
    },
    place: (id: string) => {
      const s = h().game.world.placeSpot!(id, true)!;
      beside(s.x, s.y);
      expect(h().intent(WICK, { t: 'use', x: s.x, y: s.y } as never)).toBeNull();
      ticks(40);
    },
    /** To this resident, where they are now. */
    person: (key: string) => {
      t.station('contracts');
      const at = me((g) => g.residentAt(key))!;
      put(h(), WICK, Math.floor(at.x), Math.floor(at.y));
      ticks(2);
    },
    /** Drunk or rubbed in, as a click in the bags sends it. */
    use: (id: string) => {
      const slot = me((g) => g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === id));
      expect(h().intent(WICK, { t: 'item', slot } as never)).toBeNull();
      ticks(4);
    },
    craft: (id: string, n: number, sec: number) => {
      expect(t.op('craftStart', id, n), id).toEqual({ err: null });
      ticks(sec * h().hz);
    },
    /** A beast beside the player, made what the test wants, falls to their real blow. */
    slay: (kind: string, how?: 'elite' | 'leader') => {
      const m = h().game.monsters.find((x) => !x.dead && x.def.id === kind && !x.elite && !x.leader && !x.boss)!;
      expect(m, `${kind} near by`).toBeTruthy();
      if (how === 'elite') applyElite(m, ['hardened'], 'Old Tusk');
      if (how === 'leader') m.leader = true;
      put(h(), WICK, Math.floor(m.x), Math.floor(m.y));
      for (let i = 0; i < 30 && !m.dead; i++) {
        me((g) => void (g.p.hp = g.stats.maxHp));
        m.hp = 1;
        h().intent(WICK, { t: 'atk', id: m.id } as never);
        ticks(h().hz);
      }
      expect(m.dead).toBe(true);
    },
    /** The server stops and starts; the same player, at the same step with the same bags. */
    restart: async () => {
      const before = me((g) => JSON.stringify([g.p.quests, g.p.inv]));
      await o.close();
      expect(o.errors).toEqual([]);
      o = await open(dir);
      hour(part);
      await h().join(WICK, 'Wick');
      expect(me((g) => JSON.stringify([g.p.quests, g.p.inv]))).toBe(before);
    },
    /** Paid once. */
    claim: (id: string) => {
      const gold = me((g) => g.p.gold);
      expect(t.op('questClaim', id)).toEqual({ err: null });
      t.op('questClaim', id);
      expect(t.op('questAccept', id).err).not.toBeNull();
      expect(me((g) => g.p.gold) - gold).toBe(QUEST[id].reward.gold);
      expect(t.step(id)).toBe('done');
    },
    close: async () => {
      await o.close();
      expect(o.errors).toEqual([]);
    },
    host: h,
  };
  return t;
}

describe('played on a host, the server started again between the steps', () => {
  it('The Shell Side Out', async () => {
    const id = 'q_shell_side_out';
    const t = await table(60, DONE);
    const scorch = t.host().world.big.plan.hub('scorchwell')!;
    // all of it done before it is taken, or before its turn: nothing counts
    t.station('alembic');
    t.give({ soot_scute: 20, herb_emberthistle: 10 });
    t.craft('brew_scutehide', 1, 8);
    expect(t.has('pot_emberhide')).toBe(1);
    expect(t.op('questAccept', id)).toEqual({ err: null });
    t.craft('brew_scutehide', 1, 8);
    expect([t.step(id), t.has('pot_emberhide')]).toEqual([0, 2]);
    expect(t.op('questHandOver', id).err).not.toBeNull();
    await t.restart();
    t.me((g) => { for (let i = 0; i < 15; i++) noteBeast(g, { def: MONSTER.sootshell } as Monster); });
    t.ticks(60);
    expect(t.step(id)).toBe(1);
    await t.restart();
    t.station('alembic');
    t.craft('brew_scutehide', 4, 30);
    expect([t.step(id), t.has('pot_emberhide')]).toEqual([2, 6]);
    // (in the town: used up, not counted)
    t.use('pot_emberhide');
    expect([t.step(id), t.has('pot_emberhide')]).toEqual([2, 5]);
    t.beside(scorch.musterX, scorch.musterY);
    t.use('pot_emberhide');
    expect([t.step(id), t.has('pot_emberhide')]).toEqual([3, 4]);
    await t.restart();
    const big = t.host().world.big;
    const imps = big.spawnersIn(scorch.x - 220, scorch.y - 220, scorch.x + 220, scorch.y + 220).filter((s) => s.def.id === 'imp');
    expect(imps.length).toBeGreaterThan(2);
    for (let i = 0; i < 40 && t.step(id) === 3; i++) {
      const s = imps[i % imps.length];
      t.beside(Math.floor(s.x), Math.floor(s.y));
      if (t.host().game.monsters.some((x) => !x.dead && x.def.id === 'imp' && !x.elite && !x.leader)) t.slay('imp');
    }
    expect(t.step(id)).toBe(4);
    // at the wrong hour, with no flask, with one: nothing is taken
    t.person('gate_warden_1');
    const refused = () => (expect(t.op('questHandOver', id).err).not.toBeNull(), expect([t.step(id), t.has('pot_emberhide')]).toEqual([4, 4]));
    refused();
    t.give({ ware_flask_glazed: 1 });
    refused();
    t.give({ ware_flask_glazed: 1 });
    refused();
    await t.restart();
    t.hour('Dusk');
    t.person('gate_warden_1');
    expect(t.op('questHandOver', id)).toEqual({ err: null });
    expect([t.has('pot_emberhide'), t.has('ware_flask_glazed')]).toEqual([1, 0]);
    expect(t.op('questHandOver', id).err).not.toBeNull();
    await t.restart();
    t.claim(id);
    await t.close();
  }, LIMIT);

  it('The Cold Note, then Star Under the Hammer', async () => {
    const t = await table(60, DONE);
    t.hour('Dusk');
    t.give({ herb_rimebell: 1 });
    t.place('gw_lookout');
    expect(t.has('herb_rimebell')).toBe(1);
    t.station('contracts');
    expect(t.op('questAccept', 'q_cold_note')).toEqual({ err: null });
    t.hour('Night');
    t.place('gw_lookout');
    expect([t.step('q_cold_note'), t.has('herb_rimebell')]).toEqual([0, 1]);
    await t.restart();
    t.hour('Dusk');
    t.place('gw_lookout');
    expect([t.step('q_cold_note'), t.has('herb_rimebell')]).toEqual([1, 0]);
    t.claim('q_cold_note');

    const id = 'q_star_under_hammer';
    t.station('forge');
    expect(t.op('questAccept', id)).toEqual({ err: null });
    t.give({ bar_star: 2 });
    expect(t.op('questHandOver', id).err).not.toBeNull();
    t.give({ ore_star: 8 });
    t.ticks(60);
    expect(t.step(id)).toBe(1);
    await t.restart();
    t.station('forge');
    const need = t.me((g) => countMat(g.p.inv, 'ore_star'));
    t.craft('smelt_4', 4, 40);
    expect([need, t.has('ore_star'), t.has('bar_star'), t.step(id)]).toEqual([8, 0, 6, 2]);
    expect(t.op('questHandOver', id).err).not.toBeNull();
    expect(t.has('bar_star')).toBe(6);
    // a named beast of the ash has a name of its own too: it counts as an elite does
    const scorch = t.host().world.big.plan.hub('scorchwell')!;
    t.beside(scorch.musterX, scorch.musterY);
    t.me((g) => g.act('kill', 'ashbanner_vell', 1, 'regional'));
    expect(t.step(id)).toBe(3);
    await t.restart();
    t.hour('Night');
    t.station('forge');
    expect(t.op('questHandOver', id)).toEqual({ err: null });
    expect(t.has('bar_star')).toBe(4);
    t.claim(id);
    await t.close();
  }, LIMIT);

  it('A Light Past the Wall', async () => {
    const id = 'q_light_past_the_wall';
    const t = await table(60, [...DONE, 'q_shell_side_out', 'q_cold_note', 'q_star_under_hammer']);
    t.station('contracts');
    t.give({ pot_heal_4: 2 });
    expect(t.op('questAccept', id)).toEqual({ err: null });
    t.ticks(40);
    expect(t.step(id)).toBe(1);
    // (one step at a time: the philters are not taken yet)
    expect(t.op('questHandOver', id).err).not.toBeNull();
    t.me((g) => { for (const x of ['regional', 'elite'] as const) g.act('kill', x === 'elite' ? 'wolf' : 'hackthorn', 1, x); });
    await t.restart();
    expect(t.step(id)).toBe(1);
    t.me((g) => g.act('kill', 'wolf', 1, 'leader'));
    expect(t.step(id)).toBe(2);
    // (a fall on the road costs no step and no goods)
    const held = () => t.me((g) => JSON.stringify([g.p.quests!.a[id].s, g.p.inv]));
    const before = held();
    t.me((g) => g.playerDie('a wolf'));
    t.ticks(200);
    expect([held(), t.me((g) => g.p.stats.deaths > 0)]).toEqual([before, true]);
    // one drunk on the way: refused, and the other is not taken
    t.me((g) => void (g.p.hp = 1));
    t.use('pot_heal_4');
    t.person('gate_warden_1');
    expect(t.op('questHandOver', id).err).not.toBeNull();
    expect(t.has('pot_heal_4')).toBe(1);
    t.give({ pot_heal_4: 1, ware_flask_glazed: 4 });
    // (at the board too, as the card says, wherever they are)
    t.station('contracts');
    expect(t.op('questHandOver', id)).toEqual({ err: null });
    expect([t.has('pot_heal_4'), t.step(id)]).toEqual([0, 4]);
    await t.restart();
    t.give({ bar_star: 2 });
    t.hour('Night');
    t.place('gw_cairn');
    expect([t.has('bar_star'), t.has('ware_flask_glazed'), t.me(lampHung)]).toEqual([2, 4, false]);
    t.place('gw_lookout');
    expect([t.has('bar_star'), t.has('ware_flask_glazed'), t.me(lampHung)]).toEqual([0, 0, true]);
    await t.restart();
    expect(t.me(lampHung)).toBe(true);
    t.claim(id);
    await t.restart();
    expect(t.me(lampHung)).toBe(true);
    await t.close();
  }, LIMIT);
});

describe('what a player is told', () => {
  it('where the wardens take goods, for a world where they do not live', () => {
    for (const id of ['q_shell_side_out', 'q_light_past_the_wall']) expect(QUEST[id].gloss!.join(' '), id).toMatch(/wardens.*Contract Board/);
  });
  it('a stand-in offers to take goods only when the hand-over would go through, one or several', () => {
    const say = (rivets: number, pots: number, c = 0) => {
      const g = hero(60);
      g.p.inv.fill(null);
      if (rivets) g.p.inv[0] = { kind: 'mat', id: 'kit_mend_1', qty: rivets };
      if (pots) g.p.inv[1] = { kind: 'mat', id: 'ware_crucible_blue', qty: pots };
      g.p.quests = { ...newQuestSave(), a: { q_held_to_straw: { s: QUEST.q_held_to_straw.steps.length - 1, c, t: 0 } } };
      const st = g.world.stations.find((x) => x.id === 'forge')!;
      [g.p.x, g.p.y] = [st.x + 0.5, st.y + 0.5];
      const heard = hear(g);
      g.act('use', st.id);
      const told = heard.filter((t) => t.includes('can take your'));
      return [told, handOverTo(g, 'q_held_to_straw') === true];
    };
    expect(say(3, 0)).toEqual([[], false]);
    expect(say(3, 1)).toEqual([[], false]);
    expect(say(3, 2)).toEqual([['Hilde can take your 3 Rivet Pouches: hand them over from the Questbook.'], true]);
    expect(say(3, 2, 2)).toEqual([['Hilde can take your Rivet Pouch: hand it over from the Questbook.'], true]);
  });
  it('two wardens wait, one smith waits', () => {
    const say = (qid: string, s: number) => {
      const g = hero(60);
      g.p.inv.fill(null);
      g.p.quests = { ...newQuestSave(), a: { [qid]: { s, c: 0, t: 0 } } };
      const st = g.world.stations.find((x) => x.id === (qid === 'q_star_under_hammer' ? 'forge' : 'contracts'))!;
      g.p.x = st.x + 40;
      const a = handOverTo(g, qid);
      [g.p.x, g.p.y] = [st.x + 0.5, st.y + 0.5];
      const b = handOverTo(g, qid);
      const heard = hear(g);
      setPart(g, 'Dusk');
      g.act('use', st.id);
      return [a, b, ...heard];
    };
    expect(say('q_shell_side_out', 4)).toEqual([
      'The wardens wait at the Contract Board. Go there first.',
      'The wardens are waiting for 3 Emberhide Salves.',
      'The wardens are waiting for 3 Emberhide Salves.',
    ]);
    expect(say('q_star_under_hammer', 3)[1]).toMatch(/^Hilde is waiting for 2 /);
  });
});
