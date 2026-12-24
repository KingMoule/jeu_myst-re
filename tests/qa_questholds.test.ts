// QA of "Something That Holds" (data/questweb.ts): what tests/questholds.test.ts does not play. Bare seed over a whole field is
// told once; set aside and taken again, a death, the flasks sold, full bags; two players of one realm at once, over a restart.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { QUEST } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import type { Game } from '../src/game/game';
import { GOAL_ORDER } from '../src/game/goals';
import { addMat, countMat, removeMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { newQuestSave, questStatus, questView } from '../src/game/quests';
import { at, clickPlace, hear, hero, reload, setPart, standAt } from './questkit';
import { BRYN, WICK, as, open, put } from './s36-kit';

const ID = 'q_holds_water';
const { steps, reward } = QUEST[ID];
const DISH = 'food_eelcrock';

function ready(g: Game, combat = 1) {
  g.p.goalsDone = GOAL_ORDER.map((x) => x.id);
  g.p.xp.combat = xpForLevel(combat);
  g.p.xp.kilncraft = xpForLevel(10);
  g.p.xp.fishing = xpForLevel(11);
  g.p.xp.cooking = xpForLevel(12);
  g.p.quests = { ...newQuestSave(), d: ['q_pot_with_a_lid'] };
  g.p.plots = [];
  g.p.inv = g.p.inv.map(() => null);
  g.recalc();
  g.p.hp = g.stats.maxHp;
}
const at_ = (g: Game) => g.p.quests!.a[ID]?.s ?? questStatus(g, ID);
/** Taken, and brought to step `s` as a save has it. */
function on(g: Game, s: number) {
  expect(act(g, 'questAccept', ID)).toBe(true);
  g.p.quests!.a[ID].s = s;
}
const field = (g: Game) => { const f = g.world.station('field'); standAt(g, f.x, f.y); };

describe('solo', () => {
  it('a whole field sown bare is told why once; again when it is done again', () => {
    const g = hero(1);
    ready(g);
    on(g, 2);
    field(g);
    addMat(g.p.inv, 'seed_hearthroot', 6);
    const heard = hear(g);
    const told = () => heard.splice(0).filter((x) => x === steps[2].miss!.some).length;
    expect(act(g, 'plantAll', 'seed_hearthroot')).toBe(3);
    expect(told()).toBe(1);
    expect([at_(g), questView(g, ID)!.nudges.length]).toEqual([2, 1]);
    g.p.plots = [];
    g.update(1 / 30);
    expect(act(g, 'plant', 0, 'seed_hearthroot')).toBe(true);
    expect(told()).toBe(1);
    // one pot in the bags for three rows: one counts, the rest are told once
    g.p.plots = [];
    g.update(1 / 30);
    addMat(g.p.inv, 'seed_hearthroot', 3);
    addMat(g.p.inv, 'ware_seedpot', 1);
    expect(act(g, 'plantAll', 'seed_hearthroot', true)).toBe(3);
    expect([told(), g.p.quests!.a[ID].c, countMat(g.p.inv, 'ware_seedpot')]).toEqual([1, 1, 0]);
  });

  it('set aside and taken again it goes on where it was, and the flasks are not asked for twice', () => {
    const g = hero(1);
    ready(g);
    on(g, 0);
    g.act('craft', 'ware_flask', 8);
    addMat(g.p.inv, 'ware_flask', 8);
    const a = g.world.station('alembic');
    standAt(g, a.x, a.y);
    expect(act(g, 'questHandOver', ID)).toBe(true);
    expect([at_(g), countMat(g.p.inv, 'ware_flask')]).toEqual([2, 4]);
    expect(act(g, 'questAbandon', ID)).toBe(true);
    // (nothing counts while it is set aside)
    g.act('plant', 'seed_hearthroot', 2, 'pot');
    expect(act(g, 'questHandOver', ID)).not.toBe(true);
    const b = reload(g);
    expect(act(b, 'questAccept', ID)).toBe(true);
    expect([at_(b), b.p.quests!.a[ID].c, countMat(b.p.inv, 'ware_flask')]).toEqual([2, 0, 4]);
  });

  it('flasks fired before it was taken do not count, and flasks sold are fired again', () => {
    const g = hero(1);
    ready(g);
    g.act('craft', 'ware_flask', 10);
    addMat(g.p.inv, 'ware_flask', 10);
    on(g, 0);
    g.update(1);
    expect(at_(g)).toBe(0);
    g.act('craft', 'ware_flask', 8);
    removeMat(g.p.inv, 'ware_flask', 10);
    const a = g.world.station('alembic');
    standAt(g, a.x, a.y);
    expect(act(g, 'questHandOver', ID)).not.toBe(true);
    expect(at_(g)).toBe(1);
    addMat(g.p.inv, 'ware_flask', 4);
    expect(act(g, 'questHandOver', ID)).toBe(true);
    expect(at_(g)).toBe(2);
  });

  it('a death on the way to the cairn costs neither the dishes nor the step', () => {
    const g = hero(1);
    ready(g);
    on(g, 5);
    addMat(g.p.inv, DISH, 3);
    setPart(g, 'Dusk');
    const c = g.world.places!.find((p) => p.id === 'gw_cairn')!;
    standAt(g, c.x, c.y + 3);
    g.actor.rt.invuln = 0;
    g.hurtPlayer(99999, 60, 'a wolf');
    expect(g.p.stats.deaths).toBe(1);
    expect([at_(g), countMat(g.p.inv, DISH)]).toEqual([5, 3]);
    clickPlace(g, 'gw_cairn');
    expect([questStatus(g, ID), countMat(g.p.inv, DISH)]).toEqual(['ready', 0]);
    // (the stone of the day was laid by the same click: another dish is not taken)
    addMat(g.p.inv, DISH, 3);
    clickPlace(g, 'gw_cairn');
    expect(countMat(g.p.inv, DISH)).toBe(3);
  });

  it('the day\'s stone already laid does not shut the cairn, and Dawn and Day are refused', () => {
    const g = hero(1);
    ready(g);
    clickPlace(g, 'gw_cairn');
    on(g, 5);
    addMat(g.p.inv, DISH, 3);
    for (const p of ['Dawn', 'Day'] as const) {
      setPart(g, p);
      clickPlace(g, 'gw_cairn');
      expect([p, at_(g), countMat(g.p.inv, DISH)]).toEqual([p, 5, 3]);
    }
    setPart(g, 'Night');
    clickPlace(g, 'gw_cairn');
    expect(questStatus(g, ID)).toBe('ready');
  });

  it('with full bags it is paid once, the chest not lost, and never again after a reload', () => {
    const g = hero(1);
    ready(g);
    on(g, steps.length);
    g.p.inv = g.p.inv.map((_, i) => ({ kind: 'mat', id: i % 2 ? 'log_pine' : 'clay_red', qty: 1000 }) as never);
    const [gold, xp] = [g.p.gold, { ...g.p.xp }];
    const heard = hear(g);
    expect(act(g, 'questClaim', ID)).toBe(true);
    expect(g.p.gold - gold).toBe(reward.gold);
    for (const { skill, n } of reward.xp!) expect(g.p.xp[skill] - xp[skill], skill).toBe(n);
    // (the piece waits in the mailbox)
    const piece = heard.find((x) => /^Reward chest: (?!.*\[)/.test(x))!.slice('Reward chest: '.length);
    expect(JSON.stringify(g.s.market)).toContain(JSON.stringify(piece));
    const b = reload(g);
    expect([act(b, 'questClaim', ID), act(b, 'questAccept', ID), questStatus(b, ID), b.p.gold]).toEqual([false, expect.any(String), 'done', g.p.gold]);
  });
});

const root = mkdtempSync(join(tmpdir(), 'hm-qaholds-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('on a host', () => {
  it('two players at the same steps: each their own pots, their own dishes, their own pay, over a restart', async () => {
    let o = await open(root);
    const both = [WICK, BRYN];
    const ticks = (n: number) => { for (let i = 0; i < n; i++) o.host.tick(); };
    const step = () => both.map((pid) => as(o.host, pid, at_));
    const count = (id: string) => both.map((pid) => as(o.host, pid, (g) => countMat(g.p.inv, id)));
    const stand = (x: number, y: number) => {
      const [ax, ay] = o.host.game.world.approachTile(x, y, x, y + 3) ?? [x, y];
      for (const pid of both) put(o.host, pid, ax, ay);
      ticks(60);
    };
    o.host.game.wallClock = () => at('Dusk');
    for (const pid of both) (await o.host.join(pid, pid === WICK ? 'Wick' : 'Bryn'), as(o.host, pid, (g) => ready(g)));
    for (const pid of both) expect(o.host.op(pid, 'questAccept', [ID]).err).toBeNull();

    // one fires, the other's step stays; then both hand over at the same bench
    as(o.host, WICK, (g) => g.act('craft', 'ware_flask', 8));
    expect(step()).toEqual([1, 0]);
    as(o.host, BRYN, (g) => g.act('craft', 'ware_flask', 8));
    for (const pid of both) as(o.host, pid, (g) => (addMat(g.p.inv, 'ware_flask', 5), addMat(g.p.inv, 'seed_hearthroot', 3), addMat(g.p.inv, 'ware_seedpot', 2)));
    const hub = o.host.world.big.plan.hub('brindlehollow')!;
    for (const pid of both) put(o.host, pid, hub.musterX, hub.musterY);
    ticks(60);
    const station = (id: string) => { const s = o.host.game.world.stationNear!(id, hub.x, hub.y)!; stand(s.x, s.y); };
    station('alembic');
    for (const pid of both) expect(o.host.op(pid, 'questHandOver', [ID]).err).toBeNull();
    expect([step(), count('ware_flask')]).toEqual([[2, 2], [1, 1]]);

    station('field');
    expect(o.host.op(WICK, 'plantAll', ['seed_hearthroot', true]).err).toBeNull();
    expect(o.host.op(BRYN, 'plantAll', ['seed_hearthroot', false]).err).toBeNull();
    expect([step(), count('ware_seedpot')]).toEqual([[3, 2], [0, 2]]);

    await o.close();
    expect(o.errors).toEqual([]);
    o = await open(root);
    o.host.game.wallClock = () => at('Dusk');
    for (const pid of both) await o.host.join(pid, pid === WICK ? 'Wick' : 'Bryn');
    expect(step()).toEqual([3, 2]);

    // both at the cairn in one breath
    for (const pid of both) as(o.host, pid, (g) => ((g.p.quests!.a[ID].s = 5), (g.p.quests!.a[ID].c = 0), addMat(g.p.inv, DISH, 4)));
    const c = o.host.game.world.placeSpot!('gw_cairn', true)!;
    stand(c.x, c.y);
    for (const pid of both) expect(o.host.intent(pid, { t: 'use', x: c.x, y: c.y } as never)).toBeNull();
    ticks(40);
    expect([step(), count(DISH)]).toEqual([[6, 6], [1, 1]]);
    for (const pid of both) {
      const gold = as(o.host, pid, (g) => g.p.gold);
      expect(o.host.op(pid, 'questClaim', [ID]).err).toBeNull();
      expect(o.host.op(pid, 'questClaim', [ID]).err).not.toBeNull();
      expect(as(o.host, pid, (g) => g.p.gold) - gold).toBe(reward.gold);
    }
    expect(step()).toEqual(['done', 'done']);
    await o.close();
    expect(o.errors).toEqual([]);
  }, 180_000);
});
