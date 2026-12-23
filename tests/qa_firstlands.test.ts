// QA of the first lands (docs/design/first-lands.md, ticket K): what the places put in the realm in a day, asked for as a
// greedy page would ask: from afar, by the hundred, with words that mean nothing, again after leaving, after a restart, by
// a second character. And what an old save, a damaged one and the solo game see of them.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BOWL_FINDS, FIRST_LANDS, GAUGE_LOADS, ROWS, WEIR_GIVES } from '../src/data/firstlands';
import { MAT } from '../src/data/items';
import { mine } from '../src/game/actor';
import { useFirstLand } from '../src/game/firstlands';
import { Game } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { mailboxOf } from '../src/game/mail';
import { ensurePlaces } from '../src/game/places';
import { migrate, newGame, saveJson } from '../src/game/save';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import { BRYN, WICK, as, open, type Opened } from './s36-kit';

const home = mkdtempSync(join(tmpdir(), 'hm-qafl-'));
let o: Opened;
let wall = 1_800_000_000_000;
const start = async () => {
  o = await open(home);
  o.host.game.wallClock = () => wall;
  for (const [pid, name] of [[WICK, 'Wick'], [BRYN, 'Bryn']]) await o.host.join(pid, name);
};
afterAll(async () => {
  await o?.close();
  rmSync(home, { recursive: true, force: true });
});
const me = <T>(pid: string, fn: (g: Game) => T): T => as(o.host, pid, fn);
const by = (pid: string, id: string) =>
  me(pid, (g) => {
    const p = id === 'marten' ? g.residentAt('weirkeeper')! : g.world.placeSpot!(id, true)!;
    [g.p.x, g.p.y, g.path, g.action] = id === 'marten' ? [p.x, p.y, [], null] : [p.x + 0.5, p.y + 1.5, [], null];
    g.world.follow?.(g.p.x, g.p.y, 99);
  });
/** All a character holds, at base value: bags, purse, and what waits in the mail. */
const worth = (pid: string) =>
  me(pid, (g) => {
    const box = Object.entries(mailboxOf(g).mats).reduce((n, [id, q]) => n + MAT[id].baseValue * q, 0);
    return g.p.gold + box + g.p.inv.reduce((n, e) => n + (e?.kind === 'mat' ? MAT[e.id].baseValue * e.qty : 0), 0);
  });
/** Everything pressed, twenty times over. */
function greed(pid: string) {
  for (const [id, acts] of [['fl_bowl', ['wash']], ['fl_rows', ['pull', 'seed']], ['fl_weir', ['lift', 'stone']], ['fl_gauge', ['load10', 'load20']], ['fl_knock', ['knock']], ['fl_rub', ['read']], ['fl_sack', ['step']]] as const) {
    by(pid, id);
    for (let i = 0; i < 20; i++) for (const act of acts) o.host.op(pid, 'landAct', [id, act]);
  }
  by(pid, 'marten');
  for (let i = 0; i < 20; i++) o.host.op(pid, 'waysideSwap', []);
}

describe('what the places put in the realm', () => {
  it('a day is worth less than an hour of a beginner, once a day, whatever is pressed, left or started again', async () => {
    await start();
    for (const pid of [WICK, BRYN])
      me(pid, (g) => {
        g.p.inv.fill(null);
        for (const [id, n] of [['log_pine', 60], ['st_fieldstone', 9], ['seed_hearthroot', 9], ['fish_minnow', 9]] as const) addMat(g.p.inv, id, n);
      });
    greed(WICK);
    wall += DAY_CYCLE_MS; // (a Dawn: the weir fills)
    const before = worth(WICK);
    greed(WICK);
    // (the second round of the day: the weir's one lift, less the stones that shut it again)
    expect(worth(WICK) - before).toBeLessThanOrEqual(WEIR_GIVES.qty * MAT[WEIR_GIVES.id].baseValue);

    const most = Math.max(...BOWL_FINDS.map((f) => f.qty[1] * (f.id ? MAT[f.id].baseValue : 1))) + ROWS.most * MAT[ROWS.crop].baseValue + WEIR_GIVES.qty * MAT[WEIR_GIVES.id].baseValue + MAT.food_minnow.baseValue;
    expect(most).toBeLessThan(80);

    // left and back, the realm shut and opened, some Dawns later in the same realm day: nothing more
    for (const again of ['leave', 'restart'] as const) {
      const held = worth(WICK);
      if (again === 'leave') await o.host.leave(WICK).then(() => o.host.join(WICK, 'Wick'));
      else await o.close().then(start);
      wall += DAY_CYCLE_MS;
      expect(worth(WICK)).toBe(held);
      greed(WICK);
      expect(worth(WICK), again).toBeLessThanOrEqual(held);
    }
    // the second character has a day of their own, and no more than one
    const held = worth(BRYN);
    greed(BRYN);
    greed(BRYN);
    expect(worth(BRYN) - held).toBeLessThanOrEqual(most);
    expect(o.host.game.s.ledger.goldIn.firstlands ?? 0).toBeLessThanOrEqual(12);
    expect(o.host.game.s.ledger.matOut!.firstlands).toBeGreaterThan(GAUGE_LOADS[0].qty * MAT.log_pine.baseValue);
    expect(o.errors).toEqual([]);
  }, 60_000);

  it('from afar, by the hundred, with words that mean nothing: refused, nothing taken, nobody thrown out', () => {
    me(WICK, (g) => ([g.p.x, g.p.y] = [g.world.towns![0].x + 0.5, g.world.towns![0].y + 0.5]));
    const held = me(WICK, (g) => JSON.stringify([g.p.inv, g.p.gold, mine(g).places]));
    const bad: unknown[][] = [[], ['fl_weir'], ['fl_weir', 7], ['fl_weir', 'x'.repeat(5000)], [null, 'lift'], ['__proto__', 'lift'], ['fl_nowhere', 'lift'], ['fl_weir', '__proto__'], ['fl_weir', 'constructor'], [{}, []], ['fl_weir', 'lift', 'more']];
    for (let i = 0; i < 100; i++) for (const { id } of FIRST_LANDS) expect(o.host.op(WICK, 'landAct', [id, 'wash']).err).toBeTruthy();
    for (const args of bad) expect(o.host.op(WICK, 'landAct', args).err, JSON.stringify(args).slice(0, 60)).toBeTruthy();
    expect(o.host.op(WICK, 'waysideSwap', []).err).toBe('refused');
    expect(me(WICK, (g) => JSON.stringify([g.p.inv, g.p.gold, mine(g).places]))).toBe(held);
    // beside it, a made-up act is refused as well
    by(WICK, 'fl_weir');
    for (const act of ['__proto__', 'constructor', 'pull', '']) expect(o.host.op(WICK, 'landAct', ['fl_weir', act]).err, act).toBeTruthy();
    expect(o.errors).toEqual([]);
  });

  it('weighs next to nothing in the save', () => {
    const own = me(WICK, (g) => mine(g).places!);
    expect(JSON.stringify([own.d, own.n]).length).toBeLessThan(300);
    expect(JSON.stringify(o.host.game.s.places ?? {}).length).toBeLessThan(300);
  });
});

describe('who has none of it', () => {
  it('the solo game: no place, nobody, no act; an old save and a damaged one load', () => {
    const g = new Game(newGame('Old', 4242), 4242);
    expect(g.world.places.filter((p) => p.id.startsWith('fl_'))).toEqual([]);
    expect(['cutter', 'weirkeeper', 'sparrer'].map((id) => g.residentAt(id))).toEqual([null, null, null]);
    expect(['cutter', 'weirkeeper', 'sparrer'].some((id) => g.nearPerson(id as 'cutter'))).toBe(false);
    const raw = JSON.parse(saveJson(g.s));
    delete raw.places;
    expect(migrate(raw).places).toBeUndefined();
    const hurt = { found: ['fl_bowl', 3], seen: ['fl_weir'], d: { fl_bowl: 'x', fl_rows: 2 }, n: { fl_rows: -4, fl_weir: 1e99, fl_sack: null }, stones: 0, best: { n: -1, name: 7 } };
    const s = migrate({ ...JSON.parse(saveJson(g.s)), places: hurt });
    expect(s.places!.best).toBeUndefined();
    expect(s.places!.d.fl_bowl).toBeUndefined();
    const g2 = new Game(s, 4242);
    for (let i = 0; i < 60; i++) g2.update(1 / 30);
    expect(countMat(g2.p.inv, ROWS.crop)).toBe(0);
    expect(ensurePlaces(g2.s).found).toContain('fl_bowl');
    // (a place of the realm in a solo hand does nothing)
    expect(useFirstLand(g2, { id: 'fl_gauge', x: 0, y: 0 })).toBe('card');
  });
});
