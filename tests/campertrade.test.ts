import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { WORLD_SEED, newGame } from '../src/game/save';
import { campSites, pitchCamp, seatPos, type RoadCamp } from '../src/game/roadcamps';
import { BARTER_ASK, BARTER_BID, barterBook, barterBuy, barterSell, campFireAt } from '../src/game/campbarter';
import { addMat, countMat } from '../src/game/inventory';
import { RIVAL, affinity } from '../src/game/bonds';
import { DAY_CYCLE_MS } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';

const BASE = 1_797_000_000_000 - (1_797_000_000_000 % DAY_CYCLE_MS);
const at = (phase: number) => BASE + phase * DAY_CYCLE_MS;

function setup() {
  const g = new Game(newGame('Tester', WORLD_SEED), WORLD_SEED);
  const clock = { ms: at(0.63) };
  g.wallClock = () => clock.ms;
  g.s.time = 5000;
  const keep = g.s.agents.slice(0, 3);
  for (const a of g.s.agents) {
    a.toggleAt = g.now + 1e9;
    a.quitAt = Infinity;
    a.online = keep.includes(a);
  }
  g.s.nextAgentAt = Infinity;
  for (const a of keep) {
    (g.sim as any).runtime(a);
    a.task = { kind: 'idle', until: g.now + 1e6 };
    a.bag = {};
    a.gold = 1000;
    a.bonds = {};
  }
  const c: RoadCamp = pitchCamp(g, 0, keep, true)!;
  for (const a of keep) [a.x, a.y] = seatPos(c, c.seats.get(a.id)!);
  c.lit = g.now;
  c.raidAt = Infinity;
  [g.p.x, g.p.y] = [c.x + 1.5, c.y + 1];
  return { g, c, campers: keep as AgentState[], clock };
}

const total = (g: Game, list: AgentState[]) => g.p.gold + list.reduce((s, a) => s + a.gold, 0);

describe('Adventurers × map 5: campfire barter', () => {
  it('a click on a lit fire finds the camp; the book lists what campers carry and want, at their own beliefs', () => {
    const { g, c, campers } = setup();
    expect(campSites(g.world).length).toBeGreaterThan(0);
    expect(campFireAt(g, c.x, c.y)).toBe(c);
    const [a, b] = campers;
    a.bag.ore_copper = 12;
    a.beliefs.ore_copper = 10;
    addMat(g.p.inv, 'ore_copper', 6);
    b.beliefs.ore_copper = 20;
    const book = barterBook(g, c.site)!;
    const sell = book.sells.find((o) => o.mat === 'ore_copper')!;
    expect(sell.agent).toBe(a);
    expect(sell.unit).toBe(Math.ceil(10 * BARTER_ASK));
    expect(sell.max).toBe(6);
    const buy = book.buys.find((o) => o.mat === 'ore_copper')!;
    expect(buy.agent).toBe(b);
    expect(buy.unit).toBe(Math.floor(20 * BARTER_BID));
  });

  it('buying and selling move goods and gold between the player and the camper only, and the camper speaks of it', () => {
    const { g, c, campers } = setup();
    const [a, b] = campers;
    a.bag.ore_copper = 12;
    a.beliefs.ore_copper = 10;
    b.beliefs.ore_copper = 20;
    g.p.gold = 500;
    const sum0 = total(g, campers);
    const led0 = JSON.stringify(g.s.ledger);
    const bond0 = affinity(a, 'player');
    expect(barterBuy(g, c.site, a.id, 'ore_copper', 5)).toBe('ok');
    expect(countMat(g.p.inv, 'ore_copper')).toBe(5);
    expect(a.bag.ore_copper).toBe(7);
    expect(g.p.gold).toBe(500 - 5 * 12);
    expect(a.gold).toBe(1000 + 60);
    expect(affinity(a, 'player')).toBeGreaterThan(bond0);
    const unit = barterBook(g, c.site)!.buys.find((o) => o.mat === 'ore_copper')!.unit;
    expect(barterSell(g, c.site, b.id, 'ore_copper', 3)).toBe('ok');
    expect(countMat(g.p.inv, 'ore_copper')).toBe(2);
    expect(b.bag.ore_copper).toBe(3);
    expect(b.gold).toBe(1000 - 3 * unit);
    expect(total(g, campers)).toBe(sum0);
    expect(JSON.stringify(g.s.ledger)).toBe(led0);
    // the lines come from the trades themselves
    const lines: string[] = [];
    g.on('chat', (m: any) => lines.push(`${m.from}: ${m.text}`));
    for (let i = 0; i < 40; i++) g.update(0.1);
    expect(lines.some((l) => l.startsWith(a.name) && l.includes('Copper') && l.includes('60g'))).toBe(true);
    expect(lines.some((l) => l.startsWith(b.name) && l.includes(`${3 * unit}g`))).toBe(true);
  });

  it('refuses when the player cannot pay, asks too much, has nothing, is too far, or it is day', () => {
    const { g, c, campers, clock } = setup();
    const [a, b] = campers;
    a.bag.ore_copper = 12;
    a.beliefs.ore_copper = 10;
    b.beliefs.ore_copper = 20;
    g.p.gold = 20;
    const sum0 = total(g, campers);
    expect(barterBuy(g, c.site, a.id, 'ore_copper', 5)).toBe('gold');
    expect(barterBuy(g, c.site, a.id, 'ore_copper', 7)).toBe('stock');
    expect(barterBuy(g, c.site, b.id, 'ore_copper', 1)).toBe('gone');
    expect(barterSell(g, c.site, b.id, 'ore_copper', 1)).toBe('gone');
    expect(total(g, campers)).toBe(sum0);
    // a camper with a thin purse buys only what they can pay for
    addMat(g.p.inv, 'ore_copper', 50);
    b.gold = 60;
    const sum1 = total(g, campers);
    for (const x of campers) if (x !== b) x.beliefs.ore_copper = 0;
    const o = barterBook(g, c.site)!.buys.find((x) => x.mat === 'ore_copper')!;
    expect(o.agent).toBe(b);
    expect(o.max).toBe(1);
    expect(o.unit * o.max).toBeLessThanOrEqual(60 * 0.4);
    expect(barterSell(g, c.site, b.id, 'ore_copper', o.max + 1)).toBe('stock');
    // a rival will not trade
    b.bonds = { player: RIVAL - 1 } as any;
    expect(barterBook(g, c.site)!.buys.some((x) => x.agent === b)).toBe(false);
    // too far
    g.p.x += 10;
    expect(barterBook(g, c.site)).toBeNull();
    g.p.x -= 10;
    // daylight: no fire
    clock.ms = at(0.2);
    expect(barterBook(g, c.site)).toBeNull();
    expect(campFireAt(g, c.x, c.y)).toBeNull();
    expect(total(g, campers)).toBe(sum1);
  });

  it('a click on the fire walks over and opens the barter', () => {
    const { g, c } = setup();
    let opened = -1;
    g.on('campBarter', (s: number) => (opened = s));
    g.clickWorld(c.x, c.y);
    for (let i = 0; i < 30 && opened < 0; i++) g.update(0.1);
    expect(opened).toBe(c.site);
  });
});
