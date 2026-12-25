// Round the walls, release B (docs/design/quests5.md, data/questvale2.ts): the wardens' two quests, 9 and 11, from their offer
// to their claim by two players on the server's realm (tests/landkit.ts), in the manner of the worked example,
// tests/questvale.test.ts. The solo game: tests/questvale2-solo.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { QUEST, taughtLine } from '../src/data/quests';
import { RECIPE } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { refOf } from '../src/game/actor';
import { roleNeed } from '../src/game/needs';
import { STAND_IN, questView, roleHolder } from '../src/game/quests';
import { startFolk } from '../src/game/realm/folk';
import type { AgentState } from '../src/game/state';
import { type Hand, begin, both, bryn, claims, fit, hour, o, realm, restart, steps, tick, wick } from './landkit';

// (one drawn world for every host of this file: making its chunks is most of a boot's time)
vi.mock('../src/game/realm/bigworld', async (load) => {
  const real = await load<typeof import('../src/game/realm/bigworld')>();
  const made = new Map<string, InstanceType<typeof real.BigWorld>>();
  const BigWorld = new Proxy(real.BigWorld, {
    construct(T, [plan, cfg]: ConstructorParameters<typeof real.BigWorld>) {
      const key = JSON.stringify([plan.state(), cfg?.seed]);
      if (!made.has(key)) made.set(key, new T(plan, cfg));
      return made.get(key)!;
    },
  });
  return { ...real, BigWorld };
});
realm('hm-qvw-');

/** Ticks past the quests' once-a-second look at the bags and at who holds a role. */
const look = () => tick(40);
const stepText = (h: Hand, id: string, i: number) => h.me((g) => questView(g, id)!.steps[i].text);
const holder = (h: Hand, id: string) => h.me((g) => roleHolder(g, id));

/** Beside one of the capital's stations. */
function atStation(h: Hand, kind: string) {
  h.by('trader');
  const t = o.host.game.world.towns![0];
  const s = o.host.game.world.stations.find((x) => x.id === kind && Math.hypot(x.x - t.x, x.y - t.y) < 60)!;
  h.put(s.x + 0.5, s.y + 0.5);
  tick();
}

/** Every adventurer goes offline for good, but `on`: in the quests' band, purse full, at ease. */
function cast(on?: AgentState) {
  wick.me((g) => {
    for (const a of g.s.agents) {
      g.sim.setOnline(a, false);
      g.sim.schedule(a, g.now + 1e9);
      a.quitAt = Infinity;
    }
    g.s.nextAgentAt = Infinity;
    if (!on) return;
    g.sim.setOnline(on, true);
    on.xp.combat = xpForLevel(14);
    on.gold = 9000;
    on.task = { kind: 'idle', until: g.now + 1e6 };
    (g.sim as any).runtime(on);
    (g.sim as any).restat(on);
    on.hp = g.sim.stats(on).maxHp;
    delete on.bag.gift_pasty;
  });
}

describe('played whole, by two: the wardens', () => {
  it('Slow to Let Go: the realm’s step 1 names Levels Gate; the wrap without the 6 planks is refused, and the wrap’s own plank is not one of them', () => {
    const id = 'q_slow_to_let_go';
    const miss = QUEST[id].steps[3].miss!.items;
    const bags = (h: Hand) => [h.has('kit_mend_0'), h.has('plank_pine'), h.s(id)];
    begin(id);
    for (const h of both) {
      expect(stepText(h, id, 0)).toContain('south beyond Levels Gate');
      expect(stepText(h, id, 0)).not.toContain('Greenwood');
      expect(h.hunt('snagroot', 5, 'fl_weir')).toBe(5);
    }
    steps(id, 1, 1);
    for (const h of both) {
      h.me((g) => void g.p.inv.fill(null));
      h.give('resin_pine', 2);
      h.give('hide', 1);
      h.give('log_pine', 2);
      h.craft('plank_pine', 1);
      h.craft('kit_mend_0', 1);
      expect([...bags(h), h.me((g) => g.p.quests!.a[id].c)]).toEqual([1, 0, 2, 0]);
      h.give('log_pine', 12);
      h.craft('plank_pine', 5);
      expect(bags(h)).toEqual([1, 5, 2]);
      h.craft('plank_pine', 1);
      expect(bags(h)).toEqual([1, 6, 3]);
      // one of the six put away
      h.me((g) => void (g.p.inv.find((e) => e?.kind === 'mat' && e.id === 'plank_pine') as { qty: number }).qty--);
      h.by('gate_wardens');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss });
      expect(bags(h)).toEqual([1, 5, 3]);
      h.give('plank_pine', 1);
      expect(h.press('gate_wardens', id)).toBeNull();
      expect([h.has('kit_mend_0'), h.has('plank_pine')]).toEqual([0, 0]);
    }
    claims(id);
  }, 60_000);

  it('The Next Pair of Boots: with an adventurer in the role, who eats and thanks; with the cook when nobody is there; half the bag has its own miss line', async () => {
    const id = 'q_next_boots';
    const d = QUEST[id];
    const miss = d.steps[3].miss!;
    const role = d.steps[4].role!;
    const taught = RECIPE[d.reward.teaches!];
    expect(taught.id).toBe('quest_wardens_wrap');
    startFolk(o.host.game, 1);
    cast();

    // 3 tonics and a hone in the bags at the start count at once
    hour('Day');
    for (const h of both) {
      h.me((g) => {
        fit(g, id);
        g.p.inv.fill(null);
      });
      h.give('pot_heal_1', 3);
      h.give('hone_field', 1);
      expect([h.status(id), h.press('gate_wardens', id), h.s(id)]).toEqual(['available', null, 2]);
    }
    for (const h of both) {
      h.give('fish_minnow', 4);
      h.give('crop_hearthroot', 2);
      h.craft('gift_pasty', 2);
    }
    steps(id, 3, 3);

    const bags = (h: Hand) => [h.has('kit_mend_0'), h.has('pot_heal_1'), h.has('hone_field'), h.s(id)];
    for (const h of both) {
      h.give('kit_mend_0', 1);
      h.me((g) => void (g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && e.id === 'hone_field' ? null : e))));
      h.by('gate_wardens');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss.some });
      expect(bags(h)).toEqual([1, 3, 0, 3]);
      h.me((g) => void (g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && e.id === 'pot_heal_1' ? null : e))));
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: miss.items });
      expect(bags(h)).toEqual([1, 0, 0, 3]);
      h.give('pot_heal_1', 3);
      h.give('hone_field', 1);
    }

    // nobody is online: the cook's step, and the cook takes both pasties
    expect(wick.press('gate_wardens', id)).toBeNull();
    expect([...bags(wick), wick.has('gift_pasty')]).toEqual([0, 0, 0, 4, 2]);
    expect([wick.me((g) => g.p.quests!.a[id].who), stepText(wick, id, 4)]).toEqual([STAND_IN, role.alone]);
    expect(holder(wick, id)).toEqual({ name: 'the cook', standIn: true });
    atStation(wick, 'hearth');
    expect([wick.op('questHandOver', id).err, wick.has('gift_pasty'), wick.status(id)]).toEqual([null, 0, 'ready']);

    // one adventurer comes in: the pasties are theirs, through their Need on the board
    const guest = o.host.game.s.agents[0];
    cast(guest);
    expect(bryn.press('gate_wardens', id)).toBeNull();
    look();
    expect(holder(bryn, id)).toEqual({ id: guest.id, name: guest.name, standIn: false });
    expect(stepText(bryn, id, 4)).toBe(d.steps[4].text.replace('{newcomer}', guest.name));
    const need = bryn.me((g) => roleNeed(g.s, id, refOf(g)))!;
    expect(need).toMatchObject({ by: guest.id, mat: 'gift_pasty', qty: 2, why: role.why });
    // (the cook takes nothing while the part is held)
    atStation(bryn, 'hearth');
    expect([bryn.op('questHandOver', id).err, bryn.has('gift_pasty')]).toEqual(['refused', 2]);
    atStation(bryn, 'contracts');
    const said = vi.spyOn(o.host.game.sim, 'queueLine');
    expect(bryn.op('playerFill', need.id).err).toBeNull();
    expect(said.mock.calls.filter((c) => c[0] === guest.name && c[3] === 'whisper')).toHaveLength(1);
    said.mockRestore();
    expect([bryn.has('gift_pasty'), bryn.status(id), guest.bag.gift_pasty]).toEqual([0, 'ready', undefined]);
    expect(guest.deeds!.map((x) => x.text)).toContain('Shared 2 Sharing Pasties with Bryn.');
    expect(bryn.me((g) => roleNeed(g.s, id, refOf(g)))).toBeUndefined();

    // what the wardens teach is refused until the claim, in words that name the quest
    const heard: string[] = [];
    wick.me((g) => g.on('toast', (t: string) => heard.push(t)));
    for (const h of both) {
      h.me((g) => {
        g.p.xp[taught.skill] = xpForLevel(taught.level);
        g.p.gold = Math.floor(g.p.gold); // (a Need's pay may leave a fraction, and `claims` reads the pay to the last digit)
      });
    }
    expect(wick.op('craftStart', taught.id, 1)).toMatchObject({ err: 'said' });
    expect(heard).toEqual([taughtLine(id)]);
    expect(taughtLine(id)).toBe('The wardens teach this: The Next Pair of Boots.');
    claims(id);

    // theirs after it, and after the realm is opened again
    await restart();
    for (const h of both) {
      h.me((g) => void g.p.inv.fill(null));
      h.give('resin_pine', 3);
      h.give('hide', 1);
      h.give('plank_pine', 1);
      h.craft('kit_mend_0', 1, taught.id);
      expect([h.has('kit_mend_0'), h.has('resin_pine'), h.has('hide'), h.has('plank_pine')]).toEqual([2, 0, 0, 0]);
    }
  }, 60_000);
});
