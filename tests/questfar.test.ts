// The late thread, release C, on the server's realm (docs/design/quests5.md, data/questfar.ts): the four quests from their
// offer to their claim by two players (tests/landkit.ts), in the manner of tests/questvale.test.ts. The levels that open
// them and the solo game: tests/questfar-solo.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { QUEST, QUESTS, taughtLine, type StepDef } from '../src/data/quests';
import { RECIPE, RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { mine } from '../src/game/actor';
import { agentKnowsRecipe, knowsRecipe } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { canReach, findTarget } from '../src/game/goalmarker';
import { GOAL_ORDER } from '../src/game/goals';
import { thirdLight } from '../src/game/places';
import { markerSpec, pinQuest, questView } from '../src/game/quests';
import { newGame } from '../src/game/save';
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
realm('hm-qfr-');

/** Ticks past the quests' once-a-second look at the bags. */
const look = () => tick(40);
const empty = (h: Hand) => h.me((g) => void g.p.inv.fill(null));
/** Nothing in the bags but these. */
function carry(h: Hand, goods: Record<string, number>) {
  empty(h);
  for (const [mat, n] of Object.entries(goods)) if (n) h.give(mat, n);
}
const held = (h: Hand, ...mats: string[]) => mats.map((m) => h.has(m));

/** Everything told from now on, to whoever is acting: toasts and lines with no speaker. */
function listen(): string[] {
  const out: string[] = [];
  wick.me((g) => {
    g.on('toast', (t: string) => out.push(t));
    g.on('chat', (m: { from: string; text: string }) => void (m.from || out.push(m.text)));
  });
  return out;
}
/** What this hand is told on a click on the place. */
function says(heard: string[], h: Hand, place: string) {
  heard.length = 0;
  h.visit(place);
  return [...heard];
}
/** Which of the step's miss lines are among these. */
const missed = (lines: string[], st: StepDef) => Object.entries(st.miss!).flatMap(([why, line]) => (lines.includes(line) ? [why] : []));

/** What the quest teaches is refused until its end, in words that name it. */
function refusedUntilDone(heard: string[], id: string) {
  const taught = RECIPE[QUEST[id].reward.teaches!];
  for (const h of both) {
    carry(h, Object.fromEntries(taught.inputs.map((i) => [i.id, i.qty])));
    heard.length = 0;
    expect(h.op('craftStart', taught.id, 1)).toMatchObject({ err: 'said' });
    expect(heard).toEqual([taughtLine(id)]);
    expect(h.me((g) => knowsRecipe(g, taught))).toBe(false);
  }
}
/** And theirs after it, before and after the realm is opened again. */
async function taughtAfter(id: string) {
  const taught = RECIPE[QUEST[id].reward.teaches!];
  const out = taught.outMat!;
  const craft = (h: Hand) => {
    carry(h, Object.fromEntries(taught.inputs.map((i) => [i.id, i.qty])));
    h.craft(out.id, 1, taught.id);
    expect([h.has(out.id), ...held(h, ...taught.inputs.map((i) => i.id))]).toEqual([out.qty, ...taught.inputs.map(() => 0)]);
  };
  both.forEach(craft);
  await restart();
  both.forEach(craft);
}

/** `n` Rimebell cut where they grow, along the Kilnback Ridges (land H of data/realm2.ts). */
function pickRimebell(h: Hand, n: number) {
  const big = (o.host.game.world as unknown as { big: { nodesIn(a: number, b: number, c: number, d: number): { def: { yields: string }; x: number; y: number }[] } }).big;
  for (const x of big.nodesIn(832, 704, 1920, 768)) {
    if (h.has('herb_rimebell') >= n) break;
    if (x.def.yields !== 'herb_rimebell') continue;
    // (a patch with no tile to stand on beside it is passed over)
    const spot = h.me((g) => g.world.approachTile(x.x, x.y, x.x, x.y + 1));
    if (!spot) continue;
    h.put(spot[0] + 0.5, spot[1] + 0.5);
    tick(3);
    const ripe = () => h.me((g) => g.world.nodes.some((y) => y.x === x.x && y.y === x.y && y.charges > 0 && y.respawnAt <= g.now));
    while (h.has('herb_rimebell') < n && ripe()) h.gather('herb_rimebell');
  }
  expect(h.has('herb_rimebell'), 'Rimebell grows in the Ridges').toBeGreaterThanOrEqual(n);
}

describe('played whole, by two: the far hand', () => {
  it('The Far Hand: each wrong answer by Bryn has its own miss line and costs nothing; one’s answer moves nothing in the other’s book', () => {
    const id = 'q_far_hand';
    const [watch, leave] = QUEST[id].steps;
    const goods = () => held(bryn, 'pot_heal_4', 'log_iron');
    begin(id);
    const heard = listen();
    hour('Night');
    expect(says(heard, wick, 'gw_lookout')).toContain(watch.said);
    steps(id, 1, 0);
    carry(wick, { pot_heal_4: 2, log_iron: 1 });
    says(heard, wick, 'gw_lookout');
    expect(held(wick, 'pot_heal_4', 'log_iron')).toEqual([0, 0]);
    steps(id, 2, 0);

    expect(says(heard, bryn, 'gw_lookout')).toContain(watch.said);
    steps(id, 2, 1);
    carry(bryn, { pot_heal_4: 2, log_iron: 1 });
    hour('Day');
    expect(missed(says(heard, bryn, 'gw_lookout'), leave)).toEqual(['time']);
    expect(goods()).toEqual([2, 1]);
    hour('Night');
    carry(bryn, { pot_heal_4: 1 });
    expect(missed(says(heard, bryn, 'gw_lookout'), leave)).toEqual(['items']);
    expect(goods()).toEqual([1, 0]);
    carry(bryn, { pot_heal_4: 1, log_iron: 2 });
    expect(missed(says(heard, bryn, 'gw_lookout'), leave)).toEqual(['some']);
    expect(goods()).toEqual([1, 2]);
    carry(bryn, { pot_heal_4: 2, log_iron: 1 });
    expect(missed(says(heard, bryn, 'gw_cairn'), leave)).toEqual(['place']);
    expect(goods()).toEqual([2, 1]);
    steps(id, 2, 1);
    says(heard, bryn, 'gw_lookout');
    expect(goods()).toEqual([0, 0]);
    steps(id, 2, 2);
    claims(id);
  }, 60_000);

  it('Enough for Three: Rimebell picked or owned, 3 philters, refused without the flasks; The Third Dose before and after the claim', async () => {
    const id = 'q_enough_for_three';
    const give = QUEST[id].steps[2];
    const brew = RECIPES.find((r) => r.outMat?.id === 'pot_sage' && !r.patron)!;
    begin(id);
    for (const h of both) {
      const text = h.me((g) => questView(g, id)!.steps[0].text);
      expect(text).toContain('Kilnback Ridges');
      expect(text).not.toContain('Whitewold');
    }
    // Wick picks the twelve; Bryn has them already (bought, or his own)
    wick.me((g) => (g.p.xp.herbalism = xpForLevel(45)));
    pickRimebell(wick, 12);
    bryn.give('herb_rimebell', 11);
    look();
    steps(id, 1, 0);
    bryn.give('herb_rimebell', 1);
    look();
    steps(id, 1, 1);
    for (const h of both) {
      empty(h);
      for (const i of brew.inputs) h.give(i.id, i.qty);
      h.craft('pot_sage', 1);
      expect([h.has('pot_sage'), h.s(id)]).toEqual([1, 1]);
      h.give('pot_sage', 2);
    }
    look();
    steps(id, 2, 2);
    for (const h of both) {
      expect(h.press('apothecary', id)).toBe('refused');
      expect(h.op('questHandOver', id)).toMatchObject({ err: 'refused', msg: give.miss!.items });
      expect([...held(h, 'pot_sage', 'ware_flask_glazed'), h.s(id)]).toEqual([3, 0, 2]);
      h.give('ware_flask_glazed', 2);
      expect(h.press('apothecary', id)).toBeNull();
      expect(held(h, 'pot_sage', 'ware_flask_glazed')).toEqual([0, 0]);
    }
    refusedUntilDone(listen(), id);
    claims(id);
    await taughtAfter(id);
  }, 120_000);

  it('A Longer Wick: the bars are warmed at a forge read already, and kept; 4 and the planks go and one stays; Far Pour before and after', async () => {
    const id = 'q_longer_wick';
    const warm = QUEST[id].steps[2];
    hour('Day');
    // (Hilde's card offers one thing at a time: what else she has is behind them)
    const older = QUESTS.filter((d) => d.id !== id && 'person' in d.giver && d.giver.person === 'smith').map((d) => d.id);
    for (const h of both) {
      h.me((g) => {
        fit(g, id);
        g.p.quests!.d.push(...older);
        g.p.inv.fill(null);
        delete mine(g).places;
      });
      expect([h.status(id), h.press('smith', id), h.s(id)]).toEqual(['available', null, 0]);
    }
    const heard = listen();
    // Wick reads the embers before he has anything to warm
    says(heard, wick, 'ar_forge');
    expect(wick.s(id)).toBe(0);
    for (const h of both) {
      h.give('bar_star', 5);
      h.give('plank_iron', 3);
    }
    look();
    steps(id, 2, 2);
    for (const h of both) {
      carry(h, { bar_star: 4, plank_iron: 3 });
      expect(missed(says(heard, h, 'ar_forge'), warm)).toEqual(['items']);
      expect([h.has('bar_star'), h.s(id)]).toEqual([4, 2]);
      h.give('bar_star', 1);
      // the day's reading is had: the click is for the quest, and is not told it came for nothing
      expect(says(heard, h, 'ar_forge')).toContain(warm.said);
      expect([...held(h, 'bar_star', 'plank_iron'), h.s(id)]).toEqual([5, 3, 3]);
      expect(heard.filter((x) => x.includes('coals'))).toEqual([]);
      expect(h.press('smith', id)).toBeNull();
      expect(held(h, 'bar_star', 'plank_iron')).toEqual([1, 0]);
    }
    refusedUntilDone(heard, id);
    claims(id);
    await taughtAfter(id);
  }, 120_000);

  it('the signal once watched outlives a restart: on the card, and at the lookout by Night; one’s watching is not the other’s', async () => {
    for (const id of ['q_far_hand', 'q_three_lights']) {
      const [watch, answer] = QUEST[id].steps;
      const kept = (h: Hand) => h.me((g) => questView(g, id)!.steps.map((s) => s.said));
      begin(id);
      hour('Night');
      says(listen(), wick, 'gw_lookout');
      await restart();
      steps(id, 1, 0);
      expect([kept(wick), kept(bryn)]).toEqual([[watch.said, undefined], [undefined, undefined]]);
      empty(wick);
      const heard = listen();
      const again = says(heard, wick, 'gw_lookout');
      expect(again).toContain(watch.said);
      expect(missed(again, answer)).toEqual(['items']);
      hour('Day');
      expect(says(heard, wick, 'gw_lookout')).not.toContain(watch.said);
    }
  }, 120_000);

  it('Three Lights: each sign misread is refused and nothing is taken; the right goods pay chest, title and keepsake; the third light is the solver’s alone', () => {
    const id = 'q_three_lights';
    const [watch, leave] = QUEST[id].steps;
    const goods = (h: Hand) => held(h, 'bar_star', 'pot_sage', 'log_iron');
    const misread: [number, number, number, string][] = [
      [2, 0, 3, 'some'], // two slows, no flicker
      [1, 1, 3, 'some'], // one flicker
      [1, 2, 2, 'some'], // two shorts
      [0, 1, 0, 'items'],
    ];
    begin(id);
    const heard = listen();
    hour('Night');
    for (const h of both) {
      expect(says(heard, h, 'gw_lookout')).toContain(watch.said);
      for (const [bar, sage, log, why] of misread) {
        carry(h, { bar_star: bar, pot_sage: sage, log_iron: log });
        expect(missed(says(heard, h, 'gw_lookout'), leave), `${bar} ${sage} ${log}`).toEqual([why]);
        expect([...goods(h), h.s(id)]).toEqual([bar, sage, log, 1]);
      }
      carry(h, { bar_star: 1, pot_sage: 2, log_iron: 3 });
      expect(says(heard, h, 'gw_lookout')).toContain(leave.said);
      expect([...goods(h), h.s(id)]).toEqual([0, 0, 0, 2]);
      // (Wick has answered first: Bryn sees no third light until he has)
      expect(both.map((x) => x.me(thirdLight))).toEqual([true, h === bryn]);
      empty(h);
    }
    claims(id);
    expect(both.map((h) => h.me(thirdLight))).toEqual([true, true]);
  }, 60_000);

  it('Enough for Three: the arrow for the Rimebell never leads to a patch in a closed land', () => {
    begin('q_enough_for_three');
    wick.me((g) => {
      g.p.goalsDone = GOAL_ORDER.map((x) => x.id); // (a guided goal's mark goes before the pinned quest's)
      pinQuest(g, 'q_enough_for_three');
      expect(markerSpec(g)!.spec).toEqual({ node: 'herb_rimebell' });
    });
    let shut = 0;
    // (the west of the Ridges, along a land still closed: many a nearest patch grew where nobody can walk)
    for (let y = 444; y < 560; y += 24)
      for (let x = 1100; x < 1260; x += 24) {
        if (!o.host.game.world.walkable(x, y)) continue;
        wick.put(x + 0.5, y + 0.5);
        tick();
        wick.me((g) => {
          const find = (reach?: (x: number, y: number) => boolean) => findTarget(markerSpec(g)!.spec, { px: g.p.x, py: g.p.y, nodes: g.world.nodes, stations: [], monsters: [], reach });
          const beside = (t: { x: number; y: number }) => g.world.approachTile(Math.floor(t.x), Math.floor(t.y), x, y);
          const nearest = find();
          if (nearest && !beside(nearest)) shut++;
          const shown = find((a, b) => canReach(g.world, a, b));
          if (shown) expect(beside(shown), `${x}, ${y}`).toBeTruthy();
        });
      }
    expect(shut, 'spots whose nearest patch is out of reach').toBeGreaterThan(0);
  });

  it('no adventurer learns what the thread teaches', () => {
    const agents = new Game(newGame('T', 4242), 4242).s.agents;
    expect(agents.length).toBeGreaterThan(0);
    for (const id of ['q_enough_for_three', 'q_longer_wick']) {
      const taught = RECIPE[QUEST[id].reward.teaches!];
      expect(taught.quest).toBe(id);
      expect(RECIPES).not.toContain(taught);
      expect(agents.filter((a) => agentKnowsRecipe(a, taught))).toEqual([]);
    }
  });
});
