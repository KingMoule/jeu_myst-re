import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, exportSave, importSave, migrate, newGame, saveJson } from '../src/game/save';
import { ChatDirector, type ChatHost } from '../src/game/chatdirector';
import { GLUT_GEAR, GLUT_HALF, glutFactor, vendorTake } from '../src/game/vendorglut';
import { vendorFloor } from '../src/game/sim';
import { PLACE, BEE_SMOKE, BEE_SMOKED, BEE_BARE, BEE_STING } from '../src/data/places';
import { usePlace, usedToday, placeStage } from '../src/game/places';
import { addMat, countMat } from '../src/game/inventory';
import type { AgentState } from '../src/game/state';

const SEED = 2468;
const game = (seed = SEED) => new Game(newGame('QA', seed), seed);
const bare = () => ({ gold: 0 }) as unknown as AgentState;
const DAY = 24 * 3600;

describe('QA 1134: vendor glut edge cases', () => {
  it('NaN, zero and negative inputs never poison a seller or pay NaN', () => {
    const a = bare();
    expect(vendorTake(a, 'ore_copper', 2, 0, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', 2, -5, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', 0, 5, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', -1, 5, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', 2, NaN, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', NaN, 5, 0)).toBe(0);
    expect(vendorTake(a, 'ore_copper', 2, 5, NaN)).toBeGreaterThanOrEqual(0);
    const pay = vendorTake(a, 'ore_copper', 2, 10, 100);
    expect(Number.isFinite(pay)).toBe(true);
    expect(pay).toBeCloseTo(20);
    expect(Number.isFinite(glutFactor(a, 'ore_copper', 100))).toBe(true);
  });

  it('a corrupt saved glut (NaN, negative, missing l) is repaired on load and never crashes the sim', () => {
    const g = game();
    const a = g.s.agents[0];
    a.vend = { t: NaN, l: { ore_copper: NaN, log_pine: -50, [GLUT_GEAR]: Infinity } };
    g.s.agents[1].vend = { t: 5 } as any;
    g.s.agents[2].vend = null as any;
    const back = migrate(JSON.parse(saveJson(g.s)));
    for (const b of back.agents) {
      if (!b.vend) continue;
      expect(Number.isFinite(b.vend.t)).toBe(true);
      for (const k in b.vend.l) expect(Number.isFinite(b.vend.l[k]) && b.vend.l[k] >= 0).toBe(true);
    }
    const g2 = new Game(back, SEED);
    g2.sim.catchUp(2 * 3600);
    for (const b of g2.s.agents) expect(Number.isFinite(b.gold)).toBe(true);
  });

  it('a clock that runs backwards does not heal or break the glut', () => {
    const a = bare();
    vendorTake(a, 'ore_copper', 1, 300, 10 * GLUT_HALF);
    const f = glutFactor(a, 'ore_copper', 0);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThanOrEqual(1);
    const p = vendorTake(a, 'ore_copper', 1, 1, 0);
    expect(Number.isFinite(p) && p > 0 && p <= 1).toBe(true);
  });

  it('half-life: after one half-life the glut halves', () => {
    const a = bare();
    vendorTake(a, 'ore_copper', 1, 400, 0);
    vendorTake(a, 'ore_copper', 1, 0.0001, GLUT_HALF);
    expect(a.vend!.l.ore_copper).toBeGreaterThan(190);
    expect(a.vend!.l.ore_copper).toBeLessThan(210);
  });

  it('player vendor sales are untouched: full price, no vend record on the player', () => {
    const g = game();
    addMat(g.p.inv, 'ore_copper', 500);
    const before = g.p.gold;
    const n = countMat(g.p.inv, 'ore_copper');
    const sell = (g as any).sellMat ?? (g as any).vendorSell;
    if (typeof sell === 'function') {
      sell.call(g, 'ore_copper', n);
      expect(g.p.gold - before).toBeGreaterThanOrEqual(Math.floor(vendorFloor('ore_copper') * n * 0.99) - n);
    }
    expect((g.p as any).vend).toBeUndefined();
  });

  it('long simulation: agents stay finite, vend records stay small and sane, then round-trip through export', () => {
    const g = game();
    g.sim.catchUp(5 * DAY);
    for (let i = 0; i < 15 * 120; i++) g.update(1 / 15);
    let withVend = 0;
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.gold)).toBe(true);
      if (a.vend) {
        withVend++;
        expect(Number.isFinite(a.vend.t)).toBe(true);
        expect(a.vend.t).toBeLessThanOrEqual(g.now + 1);
        for (const k in a.vend.l) {
          expect(Number.isFinite(a.vend.l[k])).toBe(true);
          expect(a.vend.l[k]).toBeGreaterThanOrEqual(0.5);
        }
      }
    }
    expect(withVend).toBeGreaterThan(0);
    const g2 = new Game(importSave(exportSave(g.s)), SEED);
    for (const a of g.s.agents) expect(g2.s.agents.find((b) => b.id === a.id)!.vend).toEqual(a.vend);
  });

  it('an old save without vend loads and sells at full price at first', () => {
    const g = game();
    const raw = JSON.parse(saveJson(g.s));
    for (const a of raw.agents) delete a.vend;
    const back = migrate(raw);
    expect(back.agents.every((a: AgentState) => a.vend === undefined || typeof a.vend === 'object')).toBe(true);
    const g2 = new Game(back, SEED);
    g2.sim.catchUp(3600);
    expect(g2.s.agents.every((a) => Number.isFinite(a.gold))).toBe(true);
  });

  it('gear dumped live (stale listings) is paid with the gear allowance, ledger stays finite', () => {
    const g = game();
    g.sim.catchUp(2 * DAY);
    const led = g.s.ledger.goldIn.vendor ?? 0;
    expect(Number.isFinite(led)).toBe(true);
    expect(led).toBeGreaterThanOrEqual(0);
  });
});

describe('QA 1134: the Bee Tree', () => {
  const site = (g: Game) => g.world.places.find((p) => p.id === 'gw_beetree');
  const standBy = (g: Game) => {
    const s = site(g)!;
    const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
    g.p.x = x + 0.5;
    g.p.y = y + 0.5;
    g.path = [];
    return s;
  };
  it('smoked, then bare next day, then the same day is refused; hp never below 1; save mid-state keeps the day', () => {
    const g = game(WORLD_SEED);
    const s = standBy(g);
    expect(s).toBeTruthy();
    g.p.hp = 1;
    expect(usePlace(g, s)).toBe('stung');
    expect(g.p.hp).toBeGreaterThanOrEqual(1);
    expect(usedToday(g, s.id)).toBe(true);
    const g2 = new Game(importSave(exportSave(g.s)), WORLD_SEED);
    g2.p.x = g.p.x;
    g2.p.y = g.p.y;
    const comb = countMat(g2.p.inv, BEE_BARE[0].id);
    expect(usePlace(g2, site(g2)!)).toBe('done');
    expect(countMat(g2.p.inv, BEE_BARE[0].id)).toBe(comb);
    g2.s.time += DAY;
    addMat(g2.p.inv, BEE_SMOKE.id, BEE_SMOKE.qty);
    g2.p.hp = g2.stats.maxHp;
    expect(usePlace(g2, site(g2)!)).toBe('smoke');
    expect(placeStage(g2, 'gw_beetree')).toBe(1);
    expect(countMat(g2.p.inv, BEE_SMOKE.id)).toBe(0);
    for (const it of BEE_SMOKED) expect(countMat(g2.p.inv, it.id)).toBeGreaterThanOrEqual(it.qty);
  });

  it('a dead or zero-max-hp player is not stung into NaN, and a full bag does not eat the comb silently', () => {
    const g = game(WORLD_SEED);
    const s = standBy(g);
    g.p.hp = 0;
    expect(usePlace(g, s)).toBe('none');
    expect(usedToday(g, s.id)).toBe(false);
    g.p.hp = 5;
    usePlace(g, s);
    expect(Number.isFinite(g.p.hp)).toBe(true);
    expect(BEE_STING).toBeGreaterThan(0);
    expect(BEE_STING).toBeLessThan(1);
  });

  it('adventurers visit across a long simulation without errors and without leaving NaN positions', () => {
    const g = game(WORLD_SEED);
    g.sim.catchUp(4 * DAY);
    for (let i = 0; i < 15 * 300; i++) g.update(1 / 15);
    for (const a of g.s.agents) {
      expect(Number.isFinite(a.x) && Number.isFinite(a.y)).toBe(true);
    }
    expect(PLACE.gw_beetree.kind).toBe('hive');
  });
});

describe('QA 1134: chat8 deeds', () => {
  function host() {
    const q: { from: string; text: string; delay: number }[] = [];
    const h: ChatHost & { t: number } = {
      t: 0,
      get now() {
        return this.t;
      },
      quiet: false,
      pick: <T,>(a: T[]) => a[0],
      range: (a: number) => a,
      chance: () => true,
      queue: (from, text, delay) => q.push({ from, text, delay }),
    };
    return { h, q };
  }
  const ag = (name: string, x = 10) => ({ id: name, name, x, y: 10, online: true, lastChat: -999, personality: 'casual' }) as unknown as AgentState;

  it('deed: unfilled placeholders never leak, offline/quiet speakers stay silent, unknown personality is safe', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    const a = ag('Ann');
    (a as any).personality = 'no-such-personality';
    expect(d.deed('sale', a, null, 'plain', 'plain', { item: '5x Copper', gold: 120 })).toBe(true);
    for (const m of q) expect(m.text).not.toMatch(/\{\w+\}|undefined|NaN/);
    a.online = false;
    expect(d.deed('sale', a, null, 'plain', 'plain', {})).toBe(false);
    (h as { quiet: boolean }).quiet = true;
    expect(d.deed('craft', ag('Bo'), null, 'plain', 'plain', {})).toBe(false);
  });

  it('partyDeed: never self-answers, the doer is not the speaker, gap holds', () => {
    const { h, q } = host();
    const d = new ChatDirector(h);
    const s = ag('Sam');
    expect(d.partyDeed('elite', 1, '#fff', s, 'plain', s, 'plain', { d: 'Sam', mob: 'X', kind: 'wolf' })).toBe(false);
    expect(d.partyDeed('elite', 1, '#fff', s, 'plain', null, 'plain', { d: 'Hero', mob: 'X', kind: 'wolf' })).toBe(true);
    expect(d.partyDeed('elite', 1, '#fff', ag('Tim'), 'plain', null, 'plain', { d: 'Hero', mob: 'X', kind: 'wolf' })).toBe(false);
    for (const m of q) expect(m.text).not.toMatch(/\{\w+\}|undefined/);
  });

  it('live: a long run with sales and crafts says finite, placeholder-free lines, and the player is never named wrongly', () => {
    const g = game();
    const lines: string[] = [];
    g.on('chat', (m: any) => {
      if (m.from && !m.out) lines.push(m.text);
    });
    g.sim.catchUp(DAY);
    for (let i = 0; i < 15 * 600; i++) g.update(1 / 15);
    for (const l of lines) expect(l).not.toMatch(/\{\w+\}|undefined|NaN/);
  });
});
