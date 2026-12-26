// The posted hunt of a server realm (docs/design/wild2.md, "Release 2, slice 1"; src/game/realm/wildhunt.ts).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { MONSTER } from '../src/data/monsters';
import { HUNT_HEAD_START, HUNT_SLOT } from '../src/data/wildlands';
import { mine, refOf } from '../src/game/actor';
import { contractsOf } from '../src/game/contracts';
import { Game, type Monster } from '../src/game/game';
import { geoMix } from '../src/game/realm/geo';
import type { BigWorld } from '../src/game/realm/bigworld';
import { chooseHunt, collectHunt, huntErrand, huntKind, huntTick, openHunt, sanitizeHunt, takeHunt } from '../src/game/realm/wildhunt';
import { PILFER_GEAR } from '../src/game/wild/pilfer';
import type { AgentState } from '../src/game/state';
import { newGame } from '../src/game/save';

import { peopled } from './r2live-kit';
import { BRYN, WICK, as, layOut, open, v1, type Opened } from './s36-kit';

const big = (g: Game) => (g.world as unknown as { big: BigWorld }).big;
/** A look of the realm's tick, now. */
const look = (g: Game) => {
  g.s.time += 1.01;
  huntTick(g);
};
const beastOf = (g: Game): Monster | undefined => g.monsters.find((m) => !m.dead && m.name === g.s.contracts.hunt?.name);
const goTo = (g: Game, x: number, y: number) => {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
};
const toHub = (g: Game, id: string) => {
  const h = big(g).plan.hub(id)!;
  goTo(g, h.x, h.y);
};
/** The acting player goes there and slays it by their own blow. */
function slay(g: Game): void {
  const h = openHunt(g)!;
  goTo(g, h.x + 6, h.y);
  look(g);
  const m = beastOf(g)!;
  expect(m, 'raised').toBeTruthy();
  g.hitMonster(m, 1e9, refOf(g));
}

describe('the choice', () => {
  const g = peopled(0, { shared: true });
  it('is the same twice, each kind has its turn, on its own ground, and pays for its level and its road', () => {
    const b = big(g);
    for (let block = 0; block < 4; block++) {
      const kinds = [0, 1, 2].map((i) => huntKind(7, block * 3 + i));
      expect(new Set(kinds).size).toBe(3);
      for (let i = 0; i < 3; i++) {
        const h = chooseHunt(b, 7, block * 3 + i)!;
        expect(h, `slot ${block * 3 + i}`).toBeTruthy();
        expect(chooseHunt(b, 7, block * 3 + i)).toEqual(h);
        const def = MONSTER[h.kind];
        expect(b.plan.regions()[b.plan.regionAt(h.x, h.y)].id).toBe(def.region);
        expect(h.level).toBeGreaterThanOrEqual(def.band![0]);
        expect(h.level).toBeLessThanOrEqual(def.band![1]);
        expect(b.walkable(h.x, h.y) && !b.safeAt(h.x, h.y)).toBe(true);
        expect(h.from).not.toBe(h.to);
        expect(b.plan.hub(h.to)!.woven).toBe(true);
        expect(h.gold).toBeGreaterThan(22 * h.level);
        expect(h.gold).toBeLessThanOrEqual(33 * h.level);
      }
    }
  });

  it('a solo game has none, whatever its board says', () => {
    const s = new Game(newGame('T', 5), 5);
    for (let i = 0; i < 40; i++) s.update(0.1);
    expect(s.s.contracts.hunt).toBeUndefined();
    expect(takeHunt(s)).toBe('gone');
    expect(collectHunt(s)).toBe('gone');
  });
});

describe('the hunt, by the realm\'s own loop', () => {
  it('is posted, raised when somebody comes near, put away behind them, and closes on its slot', () => {
    const g = peopled(0, { shared: true });
    g.update(0.1);
    const h = openHunt(g)!;
    expect(h).toBeTruthy();
    expect(beastOf(g)).toBeUndefined();
    goTo(g, h.x + 20, h.y);
    g.invuln = 1e9;
    for (let i = 0; i < 25 && !beastOf(g); i++) g.update(0.1);
    const m = beastOf(g)!;
    expect(m.level).toBe(h.level);
    expect(m.def).toBe(MONSTER[h.kind]);
    expect(m.elite).toBeTruthy();
    m.target = null;
    toHub(g, h.to);
    look(g);
    expect(beastOf(g)).toBeUndefined();
    // expiry: the next goes up, the one who took it is free
    expect(takeHunt(g)).toBe('ok');
    g.s.time = (h.slot + 1) * HUNT_SLOT + 1;
    look(g);
    const next = openHunt(g)!;
    expect(next.slot).toBe(h.slot + 1);
    expect(g.s.contracts.wildHunt?.took).not.toBe(next.slot);
    expect(takeHunt(g)).toBe('ok');
  });

  it('a posted pilferer with a second hole and gear in its jaws leaves what gleamed, and pays its reward', () => {
    const g = peopled(0, { shared: true });
    g.s.time = [0, 1, 2].find((i) => huntKind(g.s.seed, i) === 'filchbrock')! * HUNT_SLOT + 10;
    look(g);
    const h = openHunt(g)!;
    expect(h.kind).toBe('filchbrock');
    expect(takeHunt(g)).toBe('ok');
    goTo(g, h.x + 6, h.y);
    look(g);
    const m = beastOf(g)!;
    g.invuln = 1e9;
    m.den = m.find = undefined;
    while (geoMix(m.id, Math.floor((g.now + 0.05) / 60)) % 100 < 100 - PILFER_GEAR) m.id++;
    g.update(0.05);
    expect([m.carrying, m.gleam]).toEqual([true, true]);
    m.den2 ??= [m.den![0], m.den![1] + 5];
    // (struck away from both, it runs, and is killed on its way)
    m.x = m.den![0] - 4;
    g.p.x = m.x - 3;
    g.hitMonster(m, 1, refOf(g));
    g.update(0.05);
    expect(m.runTo).toBeDefined();
    g.loot.length = 0;
    g.hitMonster(m, 1e9, refOf(g));
    expect(m.dead).toBe(true);
    expect(g.loot.some((l) => l.entry?.kind === 'item' && l.entry.item.ilvl === m.level && l.entry.item.rarity >= 2)).toBe(true);
    look(g);
    expect(g.s.contracts.wildHunt?.due).toBeTruthy();
    toHub(g, h.to);
    const gold = g.p.gold;
    expect(collectHunt(g)).toBe('ok');
    expect(g.p.gold).toBe(gold + h.gold);
  });

  it('one who walks away with it after them holds neither the beast nor the board', () => {
    const g = peopled(0, { shared: true });
    g.update(0.1);
    const h = openHunt(g)!;
    goTo(g, h.x + 6, h.y);
    look(g);
    const m = beastOf(g)!;
    m.target = refOf(g);
    goTo(g, h.x + 75, h.y);
    look(g);
    expect(beastOf(g)).toBeUndefined();
    // and at the turn of the slot
    goTo(g, h.x + 6, h.y);
    look(g);
    beastOf(g)!.target = refOf(g);
    goTo(g, h.x + 75, h.y);
    g.s.time = (h.slot + 1) * HUNT_SLOT + 1;
    look(g);
    expect(openHunt(g)?.slot).toBe(h.slot + 1);
  });

  it('a fight begun in time goes on past the slot though the beast has no quarry, ten minutes at most', () => {
    const g = peopled(0, { shared: true });
    g.update(0.1);
    const h = openHunt(g)!;
    goTo(g, h.x + 4, h.y);
    look(g);
    const m = beastOf(g)!;
    g.hitMonster(m, 1, refOf(g));
    m.target = null;
    g.s.time = (h.slot + 1) * HUNT_SLOT + 1;
    look(g);
    expect(beastOf(g)).toBe(m);
    g.s.time += 600;
    look(g);
    expect(m.dead).toBe(true);
    expect(openHunt(g)?.slot).toBe(h.slot + 1);
  });

  it('kills beyond a full list grow a sum, not the list, and all of it is paid', () => {
    const g = peopled(0, { shared: true });
    g.update(0.1);
    let owed = 0;
    for (let i = 0; i < 30; i++) {
      const h = openHunt(g);
      if (h) {
        goTo(g, h.x + 6, h.y);
        look(g);
        const m = beastOf(g)!;
        m.heaped = false; // (a heap takes no blow past its floor)
        g.hitMonster(m, 1e9, refOf(g));
        expect([h.by, m.dead], `slot ${h.slot}`).toEqual([g.p.name, true]);
        owed += h.gold;
      }
      g.s.time = (Math.floor(g.s.time / HUNT_SLOT) + 1) * HUNT_SLOT + 1;
      look(g);
    }
    const due = g.s.contracts.wildHunt!.due!;
    expect(due.length).toBeLessThan(10);
    expect(due.reduce((n, d) => n + d.gold, 0)).toBe(owed);
  });

  it('a town the map no longer has: any board pays what it owed; one it has still pays its own alone', () => {
    const g = peopled(0, { shared: true });
    look(g);
    const { from, to } = openHunt(g)!;
    const kept = { slot: 2, name: 'B', to, toName: 'There', gold: 40 };
    contractsOf(mine(g)).wildHunt = { due: [{ slot: 1, name: 'A', to: 'gone_town', toName: 'Gone', gold: 30 }, kept] };
    const purse = g.p.gold;
    toHub(g, from);
    expect(collectHunt(g)).toBe('ok');
    expect([g.p.gold - purse, g.s.contracts.wildHunt]).toEqual([30, { due: [kept] }]);
    expect(collectHunt(g)).toBe('elsewhere');
  });

  it('take, slay, collect at the far end alone, once', () => {
    const g = peopled(0, { shared: true });
    look(g);
    const h = openHunt(g)!;
    toHub(g, h.from);
    expect(takeHunt(g)).toBe('ok');
    slay(g);
    expect(g.s.contracts.hunt!.by).toBe(g.p.name);
    expect(g.s.contracts.wildHunt).toEqual({ due: [{ slot: h.slot, name: h.name, to: h.to, toName: h.toName, gold: h.gold }] });
    // (one a posting: it does not come back)
    look(g);
    expect(beastOf(g)).toBeUndefined();
    toHub(g, h.from);
    const purse = g.p.gold;
    expect(collectHunt(g)).toBe('elsewhere');
    toHub(g, h.to);
    // (owed for as long as it takes)
    g.s.time += HUNT_SLOT * 2;
    look(g);
    expect(collectHunt(g)).toBe('ok');
    expect(g.p.gold).toBe(purse + h.gold);
    expect(collectHunt(g)).toBe('gone');
    expect(g.p.gold).toBe(purse + h.gold);
  });
});

describe('the adventurers', () => {
  const hunter = (g: Game, cl: number): AgentState => {
    const a = g.s.agents[0];
    a.xp.combat = xpForLevel(cl);
    a.quitAt = 1e12;
    g.sim.schedule(a, g.now + 1e9);
    g.sim.setOnline(a, true);
    g.sim.rt.delete(a.id);
    return a;
  };
  it('one of the right level goes, after the head start, unless a player has taken it; the kill is theirs', () => {
    const g = peopled(3, { shared: true });
    look(g);
    const h = openHunt(g)!;
    const a = hunter(g, h.level + 6);
    g.s.time = h.slot * HUNT_SLOT + 10;
    expect(huntErrand(g, a.id, h.level + 6)).toBeNull();
    g.s.time = h.slot * HUNT_SLOT + HUNT_HEAD_START + 10;
    expect(huntErrand(g, a.id, h.level)).toBeNull();
    takeHunt(g);
    expect(huntErrand(g, a.id, h.level + 6)).toBeNull();
    delete g.s.contracts.wildHunt;
    expect(huntErrand(g, a.id, h.level + 6)).toBe(g.s.contracts.hunt);
    // (one at a time)
    expect(huntErrand(g, g.s.agents[1].id, h.level + 6)).toBeNull();
    const said: string[] = [];
    g.on('chat', (c: any) => said.push(`${c.from}|${c.text}`));
    goTo(g, h.x + 6, h.y);
    look(g);
    const purse = a.gold;
    g.killMonster(beastOf(g)!, a.id);
    expect(g.s.contracts.hunt!.by).toBe(a.name);
    expect(a.gold).toBeGreaterThanOrEqual(purse + h.gold);
    // beaten to it: not held, and nothing owed
    expect(takeHunt(g)).toBe('gone');
    expect(g.s.contracts).not.toHaveProperty('wildHunt.due');
  });

  it('on sleeping ground one has a single try a posting: about half are slain, paid and told once; a player who took it keeps it', () => {
    const g = peopled(2, { shared: true });
    let won = 0;
    let tried = 0;
    const events: string[] = [];
    const say = g.say.bind(g);
    g.say = ((from: string, text: string, ...rest: [any]) => (events.push(`${from}|${text}`), say(from, text, ...rest))) as typeof g.say;
    toHub(g, 'brindlehollow');
    for (let slot = 0; slot < 60; slot++) {
      g.s.time = slot * HUNT_SLOT + HUNT_HEAD_START + 10;
      look(g);
      const h = openHunt(g);
      if (!h || Math.hypot(h.x - g.p.x, h.y - g.p.y) < 200) continue;
      const a = hunter(g, h.level + 6);
      if (!huntErrand(g, a.id, h.level + 6)) continue; // (a cairn, by day)
      [a.x, a.y] = [h.x + 40, h.y];
      look(g);
      expect(h.by).toBeUndefined();
      const mine = slot % 5 === 0;
      if (mine) takeHunt(g);
      [a.x, a.y] = [h.x + 5, h.y];
      const purse = a.gold;
      events.length = 0;
      for (let i = 0; i < 5; i++) look(g);
      expect(beastOf(g)).toBeUndefined();
      if (mine) {
        expect(h.by).toBeUndefined();
        delete g.s.contracts.wildHunt;
        continue;
      }
      tried++;
      if (h.by) won++;
      expect([undefined, a.name]).toContain(h.by);
      expect(a.gold).toBe(purse + (h.by ? h.gold : 0));
      expect(events.filter((l) => l.startsWith('|') && l.includes(h.name))).toHaveLength(h.by ? 1 : 0);
      expect(huntErrand(g, g.s.agents[1].id, h.level + 6)).toBeNull();
    }
    expect(tried).toBeGreaterThan(20);
    expect(won / tried).toBeGreaterThan(0.25);
    expect(won / tried).toBeLessThan(0.75);
  });

  it('sent by the choice of a fight, one finds it on ground a player keeps awake, slays it and says so once', () => {
    const g = peopled(1, { shared: true });
    // (a hare or a brock: a cairn lies in its stones at this hour, and nobody is sent)
    g.s.time = [0, 1, 2].find((i) => huntKind(g.s.seed, i) === 'filchbrock')! * HUNT_SLOT + HUNT_HEAD_START + 10;
    look(g);
    const h = openHunt(g)!;
    expect(h.kind).toBe('filchbrock');
    const a = hunter(g, h.level + 10);
    const folk = g.sim.folk as any;
    const said: string[] = [];
    const say = g.say.bind(g);
    g.say = ((from: string, text: string, ...rest: [any]) => (said.push(`${from}|${text}`), say(from, text, ...rest))) as typeof g.say;
    goTo(g, h.x + 25, h.y);
    g.invuln = 1e9;
    g.update(0.1);
    const at = folk.fightGround(a, h.level + 10);
    expect(Math.hypot(at.at[0] - h.x, at.at[1] - h.y)).toBeLessThan(6);
    a.x = h.x + 8;
    a.y = h.y;
    g.sim.grid.move(a);
    folk.send(a, 'fight', at.at, '');
    for (let i = 0; i < 3000 && !h.by; i++) {
      g.invuln = 1e9;
      g.p.hp = 1e6;
      a.hp = 1e6;
      g.update(0.1);
    }
    expect(h.by).toBe(a.name);
    expect(said.filter((l) => l.startsWith(`${a.name}|`) && l.includes(h.name)).length).toBeLessThanOrEqual(1);
    expect(said.filter((l) => l.startsWith('|') && l.includes(h.name))).toHaveLength(1);
  });
});

describe('saves', () => {
  it('mends what is broken and leaves an old save alone', () => {
    const old = { contracts: { open: [] } };
    sanitizeHunt(old);
    expect(old).toEqual({ contracts: { open: [] } });
    const bad: any = { contracts: { hunt: { kind: 'nobody', slot: 1 }, wildHunt: { took: 'x', due: [{ slot: 1 }, { slot: 1, name: 'A', to: 'gullwick', toName: 'Gullwick', gold: 5 }] } } };
    sanitizeHunt(bad);
    expect(bad.contracts).toEqual({ wildHunt: { due: [{ slot: 1, name: 'A', to: 'gullwick', toName: 'Gullwick', gold: 5 }] } });
    for (const junk of [null, 3, [], 'x']) {
      const raw: any = { contracts: { hunt: junk, wildHunt: junk } };
      sanitizeHunt(raw);
      expect(raw.contracts).toEqual({});
    }
  });
});

describe('two players on a host', () => {
  let dir = '';
  const opened: Opened[] = [];
  afterEach(async () => {
    for (const o of opened.splice(0)) await o.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  it('an old realm posts one; each has their own part; a reload in the middle keeps it; the beaten one is free', async () => {
    dir = mkdtempSync(join(tmpdir(), 'hunt-'));
    await layOut(dir, v1());
    let o = await open(dir, { maxPlayers: 2 });
    opened.push(o);
    await o.host.join(WICK);
    await o.host.join(BRYN);
    look(o.host.game);
    const h = { ...openHunt(o.host.game)! };
    expect(as(o.host, WICK, takeHunt)).toBe('ok');
    expect(as(o.host, BRYN, takeHunt)).toBe('ok');
    const seen = (o.host as any).mirrorState(BRYN).contracts;
    expect(seen.hunt).toEqual(h);
    expect(seen.wildHunt).toEqual({ took: h.slot });

    // the host stops mid-hunt
    opened.pop();
    await o.close();
    o = await open(dir, { maxPlayers: 2 });
    opened.push(o);
    await o.host.join(WICK);
    await o.host.join(BRYN);
    expect(openHunt(o.host.game)).toEqual(h);
    as(o.host, BRYN, (g) => toHub(g, h.to));
    as(o.host, WICK, slay);
    const wick = (o.host as any).mirrorState(WICK).contracts;
    const bryn = (o.host as any).mirrorState(BRYN).contracts;
    expect(wick.wildHunt.due).toHaveLength(1);
    expect(wick.wildHunt.took).toBeUndefined();
    expect(bryn.hunt.by).toBe(as(o.host, WICK, (g) => g.p.name));
    expect(bryn.wildHunt.due).toBeUndefined();
    expect(as(o.host, BRYN, collectHunt)).toBe('gone');

    // and again before the pay is collected
    opened.pop();
    await o.close();
    o = await open(dir, { maxPlayers: 2 });
    opened.push(o);
    await o.host.join(WICK);
    const got = as(o.host, WICK, (g) => {
      const purse = g.p.gold;
      toHub(g, h.to);
      expect(collectHunt(g)).toBe('ok');
      return g.p.gold - purse;
    });
    expect(got).toBe(h.gold);
    expect(o.errors).toEqual([]);
  });
});
