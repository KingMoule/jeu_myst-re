// The posted hunt played for real (src/game/realm/wildhunt.ts): the realm's own loop, the player's own blows, somebody who
// can be hurt and die, two who share it, one who leaves and comes back, a full bag; and a beast struck from the clearing of
// the Answering Reeds, where nothing starts a fight.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MONSTER } from '../src/data/monsters';
import { xpForLevel } from '../src/data/skills';
import { HUNT_SLOT } from '../src/data/wildlands';
import { charOf, mine, refOf } from '../src/game/actor';
import { contractsOf } from '../src/game/contracts';
import type { Game, Monster } from '../src/game/game';
import type { BigWorld } from '../src/game/realm/bigworld';
import { collectHunt, huntKind, huntTick, openHunt, takeHunt } from '../src/game/realm/wildhunt';
import { bindHuntBoard, huntBoardHtml, repinFallen, repinHunt } from '../src/ui/huntboard';
import { peopled } from './r2live-kit';
import { BRYN, WICK, as, layOut, open, v1, type Opened } from './s36-kit';

const big = (g: Game) => (g.world as unknown as { big: BigWorld }).big;
const look = (g: Game) => {
  g.s.time += 1.01;
  huntTick(g);
};
const beastOf = (g: Game): Monster | undefined => g.monsters.find((m) => !m.dead && m.name === g.s.contracts.hunt?.name);
/** The acting player's own part of the hunt. */
const own = (g: Game) => contractsOf(mine(g)).wildHunt;
const goTo = (g: Game, x: number, y: number) => {
  g.p.x = x + 0.5;
  g.p.y = y + 0.5;
  g.path = [];
  g.action = null;
};
const toHub = (g: Game, id: string) => {
  const h = big(g).plan.hub(id)!;
  goTo(g, h.x, h.y);
};
/** The posting of `kind`, just gone up and taken, and its beast with the player `off` tiles from it. */
function posted(g: Game, kind: string, off = 1) {
  g.s.time = [0, 1, 2].find((i) => huntKind(g.s.seed, i) === kind)! * HUNT_SLOT + 10;
  look(g);
  const h = openHunt(g)!;
  expect(h.kind).toBe(kind);
  expect(takeHunt(g)).toBe('ok');
  goTo(g, h.x + 20, h.y);
  look(g);
  const m = beastOf(g)!;
  goTo(g, Math.floor(m.x) + off, Math.floor(m.y));
  return { m, h };
}
/** The player strikes at it until one of the two falls. */
function fight(g: Game, m: Monster) {
  let deaths = 0;
  let hurt = 0;
  g.on('death', () => (deaths += 1));
  let was = g.p.hp;
  for (let i = 0; i < 9000 && !m.dead && !deaths; i++) {
    if (g.action?.type !== 'attack' && m.dennedUntil === undefined) g.action = { type: 'attack', monster: m };
    g.update(0.1);
    if (g.p.hp < was) hurt += was - g.p.hp;
    was = g.p.hp;
    if (g.p.stats.deaths) deaths = g.p.stats.deaths;
  }
  return { deaths, hurt };
}

describe('a fight that hurts', () => {
  for (const kind of ['whinhare', 'filchbrock', 'cairnback'])
    for (const over of [-4, 6, 25])
    it(`${kind} ${over}: by the player's own blows it ends, one way or the other, and only a kill is owed`, () => {
      const g = peopled(0, { shared: true });
      const { m, h } = posted(g, kind);
      g.p.xp.combat = xpForLevel(Math.max(1, m.level + over));
      g.recalc();
      g.p.hp = g.stats.maxHp;
      fight(g, m);
      if (m.dead) expect(own(g)!.due?.[0].gold).toBe(h.gold);
      else {
        expect(g.p.stats.deaths).toBe(1);
        expect(own(g)).toEqual({ took: h.slot });
        // whoever comes back finds it whole
        g.path = [];
        g.action = null;
        for (let i = 0; i < 300; i++) g.update(0.1);
        goTo(g, h.x + 20, h.y);
        look(g);
        const again = beastOf(g)!;
        expect(again.hp).toBe(again.maxHp);
      }
    }, 60_000);
});

describe('a reload', () => {
  it('leads again to the hunt that was taken, not to one that is over or that nobody took', () => {
    const g = peopled(0, { shared: true });
    const { m, h } = posted(g, 'whinhare');
    const guide = g.world.guide!;
    const fresh = () => {
      guide.setTarget(null);
      guide.setGround!(null);
      repinHunt(g);
      return guide.pin && [guide.pin.name, !!guide.pin.ground];
    };
    toHub(g, h.from);
    expect(fresh()).toEqual([h.name, true]);
    delete g.s.contracts.wildHunt!.took;
    expect(fresh()).toBeNull();
    expect(takeHunt(g)).toBe('ok');
    goTo(g, h.x, h.y);
    expect(fresh()).toEqual([h.toName, false]);
    // slain there, one wakes in a town: the way to it again, but not over another place pinned since
    toHub(g, h.from);
    guide.update(g.p.x, g.p.y, g.now);
    expect([guide.pin!.name, !!guide.pin!.ground]).toEqual([h.toName, false]);
    repinFallen(g);
    expect([guide.pin!.name, !!guide.pin!.ground]).toEqual([h.name, true]);
    guide.setGround!(null);
    guide.setTarget(null);
    repinFallen(g);
    expect(guide.pin).toBeNull();
    g.hitMonster(m, 1e9, refOf(g));
    expect(m.dead).toBe(true);
    expect(fresh()).toBeNull();
  });
});

describe('the button of the board, on a page that hears "ok" before the realm answers', () => {
  it('pins the hunt taken, and not one refused for what is still owed', () => {
    const g = peopled(0, { shared: true });
    const { h } = posted(g, 'whinhare');
    toHub(g, h.from);
    g.remoteOp = (() => 'ok') as typeof g.remoteOp;
    const guide = g.world.guide!;
    const press = () => {
      guide.setTarget(null);
      guide.setGround!(null);
      const b = { dataset: { hunt: 'take' }, onclick: null as null | (() => void) };
      bindHuntBoard({ querySelectorAll: (q: string) => (q === '[data-hunt]' ? [b] : []) } as unknown as HTMLElement, g, () => {});
      b.onclick!();
      return guide.pin?.name;
    };
    expect(press()).toBe(h.name);
    g.s.contracts.wildHunt!.due = [1, 2, 3, 4].map((slot) => ({ slot, name: 'X', to: h.to, toName: h.toName, gold: 1 }));
    expect(press()).toBeUndefined();
  });
});

describe('a full bag', () => {
  it('holds back neither the pay nor what the beast leaves', () => {
    const g = peopled(0, { shared: true });
    const { m, h } = posted(g, 'whinhare');
    const slots = g.p.inv.length;
    for (let i = 0; i < slots; i++) g.p.inv[i] ??= { kind: 'mat', id: 'log1', qty: 1 };
    expect(g.freeSlots()).toBe(0);
    const n = g.loot.length;
    g.hitMonster(m, 1e9, refOf(g));
    expect(g.loot.length).toBeGreaterThan(n);
    toHub(g, h.to);
    const purse = g.p.gold;
    expect(collectHunt(g)).toBe('ok');
    expect(g.p.gold).toBe(purse + h.gold);
  });
});

describe('struck from the clearing of the Answering Reeds', () => {
  const inside = (kind: string) => {
    const g = peopled(0, { shared: true });
    g.update(0.1);
    const at = g.world.placeSpot!('wl_reeds', true)!;
    goTo(g, at.x, at.y);
    for (let i = 0; i < 5; i++) g.update(0.1);
    expect(g.quietGround(g.p.x, g.p.y)).toBe(true);
    g.actor.rt.invuln = 0;
    g.p.xp.combat = xpForLevel(10);
    g.recalc();
    g.p.hp = g.stats.maxHp;
    return { g, m: g.spawnLoose(MONSTER[kind], 14, g.p.x + 1.2, g.p.y) };
  };
  for (const kind of ['wolf', 'whinhare', 'cairnback'])
    it(`${kind}: starts nothing, and strikes back`, () => {
      const { g, m } = inside(kind);
      for (let i = 0; i < 50; i++) g.update(0.1);
      expect([m.target, g.p.hp]).toEqual([null, g.stats.maxHp]);
      expect(fight(g, m).hurt).toBeGreaterThan(0);
    }, 60_000);
});

describe('two players on a host', () => {
  let dir = '';
  const opened: Opened[] = [];
  const start = async () => {
    const o = await open(dir, { maxPlayers: 2 });
    opened.push(o);
    return o;
  };
  afterEach(async () => {
    for (const o of opened.splice(0)) await o.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  it('one struck down in the fight is owed as the one who ends it; each collects their own', async () => {
    dir = mkdtempSync(join(tmpdir(), 'huntplay-'));
    await layOut(dir, v1());
    const o = await start();
    await o.host.join(WICK);
    await o.host.join(BRYN);
    const g = o.host.game;
    look(g);
    const h = { ...openHunt(g)! };
    for (const p of [WICK, BRYN]) as(o.host, p, (g) => goTo(g, h.x + 6, h.y));
    look(g);
    const m = beastOf(g)!;
    m.heaped = false;
    as(o.host, WICK, (g) => g.hitMonster(m, m.maxHp * 0.4, refOf(g)));
    as(o.host, WICK, (g) => {
      (g.actor as any).rt.invuln = 0;
      g.hurtPlayer(1e9, 60, m.name);
    });
    look(g);
    expect(beastOf(g)).toBe(m);
    expect(Math.hypot(as(o.host, WICK, (g) => g.p.x) - h.x, as(o.host, WICK, (g) => g.p.y) - h.y)).toBeGreaterThan(20);
    m.heaped = false;
    as(o.host, BRYN, (g) => g.hitMonster(m, 1e9, refOf(g)));
    expect(m.dead).toBe(true);
    for (const p of [WICK, BRYN])
      as(o.host, p, (g) => {
        expect(own(g)?.due?.map((d) => d.gold), p).toEqual([h.gold]);
        toHub(g, h.to);
        const purse = g.p.gold;
        expect(collectHunt(g)).toBe('ok');
        expect(g.p.gold).toBe(purse + h.gold);
      });
    expect(o.errors).toEqual([]);
  });

  it('one who leaves with the hunt taken comes back after the turn of the slot free of it, and with what they were owed', async () => {
    dir = mkdtempSync(join(tmpdir(), 'huntplay-'));
    await layOut(dir, v1());
    let o = await start();
    await o.host.join(WICK);
    await o.host.join(BRYN);
    let g = o.host.game;
    look(g);
    const first = { ...openHunt(g)! };
    as(o.host, WICK, (g) => {
      takeHunt(g);
      goTo(g, first.x + 6, first.y);
    });
    look(g);
    const m = beastOf(g)!;
    m.heaped = false;
    as(o.host, WICK, (g) => g.hitMonster(m, 1e9, refOf(g)));
    g.s.time = (first.slot + 1) * HUNT_SLOT + 1;
    look(g);
    const second = openHunt(g)!;
    expect(second.slot).toBe(first.slot + 1);
    expect(as(o.host, WICK, takeHunt)).toBe('ok');
    // gone in the middle of the second, its beast raised and struck
    as(o.host, WICK, (g) => goTo(g, second.x + 6, second.y));
    look(g);
    as(o.host, WICK, (g) => g.hitMonster(beastOf(g)!, 1, refOf(g)));
    await o.host.leave(WICK);
    look(g);
    look(g);
    expect(beastOf(g)).toBeUndefined();
    g.s.time = (second.slot + 1) * HUNT_SLOT + 1;
    look(g);
    // and the server starts again meanwhile
    opened.pop();
    await o.close();
    o = await start();
    await o.host.join(WICK);
    g = o.host.game;
    look(g);
    const third = openHunt(g)!;
    expect(third.slot).toBe(second.slot + 1);
    as(o.host, WICK, (g) => {
      expect(own(g)?.took).not.toBe(third.slot);
      expect(own(g)?.due).toHaveLength(1);
      toHub(g, first.to);
      const purse = g.p.gold;
      expect(collectHunt(g)).toBe('ok');
      expect(g.p.gold).toBe(purse + first.gold);
      expect(takeHunt(g)).toBe('ok');
      expect(charOf(g, g.actor).gold).toBe(purse + first.gold);
    });
    expect(o.errors).toEqual([]);
  });
});

it('a posting far above its reader says so, and its button does not call; one in reach does', () => {
  const g = peopled(0);
  huntTick(g);
  const h = openHunt(g)!;
  const at = (lv: number) => ((g.p.xp.combat = xpForLevel(lv)), huntBoardHtml(g));
  h.level = 30;
  expect(at(24)).toContain('Far above you: you are Lv 24.');
  expect(at(24)).toContain('<button data-hunt="take">');
  expect(at(25)).not.toContain('Far above you');
  expect(at(25)).toContain('<button data-hunt="take" class="primary">');
  expect(at(25)).toMatch(/about [\d,]+ tiles from here/);
});
