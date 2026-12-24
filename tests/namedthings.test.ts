// Items 2, wave 3 (docs/design/items2.md §4): trophies, what becomes of them, and lures. The shelf is the wave's own, its
// lures sold at the counter in place of their rows (those take parts of the first two waves).
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/data/book/shelves', async () => {
  const [{ W3_RAW }, { W3_MADE }, { W3_GEAR }] = await Promise.all([import('../src/data/book/w3raw'), import('../src/data/book/w3made'), import('../src/data/book/w3gear')]);
  return { SHELVES: [W3_RAW, { goods: W3_MADE.goods!.map((e) => ({ ...e, made: undefined, from: [{ shop: e.worth }] })) }, W3_GEAR] };
});
import { BOOK_RECARVE, ITEMS, bossRows } from '../src/data/itembook';
import { MAT, type Item } from '../src/data/items';
import { MONSTER, RIFT_BOSSES } from '../src/data/monsters';
import { QUEST, type QuestDef } from '../src/data/quests';
import { xpForLevel } from '../src/data/skills';
import { ELITE_FANG, TALISMAN } from '../src/data/talismans';
import { charOf } from '../src/game/actor';
import { agentSpoils, playerPart, playerSpoils } from '../src/game/bookdrops';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { addMat, countMat } from '../src/game/inventory';
import { LURE_REACH, LURE_WAIT, agentCalls, agentCallsAway, fangSure, lureTarget, lureWait } from '../src/game/lures';
import { migrate, newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { RECARVE_TROPHIES, makeTalisman } from '../src/game/talismanry';
import { agentCarveTrophy, collectorsAsk, sellTrophy, trophyWants } from '../src/game/trophies';
import { onWorldBossDeath } from '../src/game/worldboss';
import { recarveHtml } from '../src/ui/lodge';
import { RNG } from '../src/core/rng';
import { shelfFaults } from '../scripts/lib/bookrules';
import { W3_GEAR } from '../src/data/book/w3gear';
import { W3_RAW } from '../src/data/book/w3raw';

const SEED = 5117;
let g: Game;
beforeEach(() => void (g = new Game(newGame('Wick', SEED), SEED)));
const plain = (id = 'wolf'): Monster => g.monsters.find((m) => !m.dead && m.def.id === id && !m.boss && !m.elite && !m.lurk && !m.target && !g.world.calmAt?.(Math.floor(m.homeX), Math.floor(m.homeY)))!;
/** One wolf alone in the woods, and the player a step from it. */
const alone = (): Monster => {
  const m = plain();
  g.monsters = [m];
  g.p.x = m.x + 1;
  g.p.y = m.y;
  return m;
};
const holds = (id: string, n = 1) => addMat(g.p.inv, id, n);
const slot = (id: string) => g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === id);
const lure = (id = 'lure_scentrag') => g.useConsumable(slot(id));
const hunter = (combat = 30): AgentState => {
  const a = g.sim.agents[0];
  a.personality = 'hunter';
  a.gold = 9000;
  a.bag = { lure_scentrag: 2 };
  a.xp.combat = xpForLevel(combat);
  g.sim.restat(a);
  a.hp = g.sim.stats(a).maxHp;
  a.task = { kind: 'fight', until: g.now + 900 };
  return a;
};

describe('trophies', () => {
  it('the shelves of the wave that stand alone keep the book\'s rules', () => {
    expect([W3_RAW, W3_GEAR].flatMap(shelfFaults)).toEqual([]);
    expect(ITEMS.filter((e) => e.lure).map((e) => e.lure)).toEqual([1, 2, 3, 4]);
  });
  it('every guardian of the rift, every colossus, camp and warden has its own', () => {
    for (const b of [...RIFT_BOSSES.map((x) => `rift:${x.name}`), 'wb_mossback', 'wb_murkmother', 'wb_kilnheart', 'wb_shepherd', 'camp:1', 'camp:2', 'camp:3', 'camp:4', 'warden']) {
      expect([b, bossRows(b).length]).toEqual([b, 1]);
      const [r] = bossRows(b);
      expect(r.agents).toBeCloseTo(r.chance * (b.startsWith('camp') ? 0.25 : 0.1), 6);
    }
  });
  it('is sure at its Dry number at the latest, and remembered', () => {
    let longest = 0;
    let dry = 0;
    for (let i = 0; i < 300; i++) {
      g.p.stats.kills++;
      const before = g.loot.length;
      playerSpoils(g, 'wb_mossback', g.p.x, g.p.y);
      dry = g.loot.length > before ? 0 : dry + 1;
      longest = Math.max(longest, dry);
    }
    expect(longest).toBe(bossRows('wb_mossback')[0].dry - 1);
    expect(g.p.trophies!.had).toEqual(['tr_mantlesod']);
  });
  it('two players at one colossus each roll, each their own; who struck too little does not', () => {
    const add = (name: string) => g.addActor(name.toLowerCase(), `p:${name}`, newGame(name, SEED).player);
    const [b, c] = [add('Bryn'), add('Cole')];
    const got = [0, 0];
    for (let i = 0; i < 12; i++) {
      g.loot = [];
      const m = g.spawnBoss(g.p.x, g.p.y, 25, 'Mossback', '#6f9a4a', '#6f9a4a');
      m.worldBoss = 'wb_mossback';
      m.contrib.set(g.actor.ref, m.maxHp * 0.5).set(b.ref, m.maxHp * 0.49).set(c.ref, 1);
      onWorldBossDeath(g, m, g.actor.ref);
      const of = (ref: string) => g.loot.filter((l) => l.owner === ref && l.entry?.kind === 'mat' && l.entry.id === 'tr_mantlesod').length;
      got[0] += of(g.actor.ref);
      got[1] += of(b.ref);
      expect(of(c.ref)).toBe(0);
    }
    expect(got[0]).toBeGreaterThanOrEqual(4);
    expect(got[1]).toBeGreaterThanOrEqual(4);
    expect(charOf(g, b).trophies!.had).toEqual(['tr_mantlesod']);
    expect(charOf(g, c).trophies).toBeUndefined();
  });
  it('an adventurer in the crowd comes by one a tenth as often', () => {
    const a = g.sim.agents[0];
    a.bag = {};
    for (let i = 0; i < 4000; i++) (a.kills++, agentSpoils(g, a, 'wb_mossback'));
    expect(a.bag.tr_mantlesod / 4000).toBeGreaterThan(0.035);
    expect(a.bag.tr_mantlesod / 4000).toBeLessThan(0.065);
  });
  it('a named beast leaves its own, and no hook doubles that', () => {
    const m = { ...plain(), def: MONSTER.gristlejaw };
    const row = m.def.drops.find((d) => d.id === 'tr_hookedlip') as Parameters<typeof playerPart>[2];
    let n = 0;
    for (let i = 0; i < 600; i++) (g.p.stats.kills++, (n += playerPart(g, m, row, 1)));
    // (0.35 with a sure fifth: 0.4 or so)
    expect(n / 600).toBeGreaterThan(0.33);
    expect(n / 600).toBeLessThan(0.5);
  });
});

describe('re-carving with a trophy', () => {
  const worn = (lvl: number): Item => makeTalisman(new RNG(3), TALISMAN.tal_hidebound, lvl, 1);
  it('each pushes by its tier, all less than the horn', () => {
    for (const e of ITEMS) if (e.recarve) expect(BOOK_RECARVE[e.id]).toBe([0, 0.1, 0.15, 0.22, 0.3][e.tier]);
    expect(Object.keys(BOOK_RECARVE)).toHaveLength(20);
    expect(RECARVE_TROPHIES).toMatchObject({ champion_fang: 0.15, tyrant_horn: 0.4, tr_mantlesod: 0.15 });
  });
  it('the Lodge offers the fang, the horn and what one holds; it names no other', () => {
    const held = [{ where: 'ring' as const, item: worn(5) }];
    const html = recarveHtml(held, 5, 9999, (id) => (id === 'tr_bogkey' ? 1 : 0));
    expect(html).toContain("Bog Warden's Key");
    expect(html).toContain(MAT[ELITE_FANG].name);
    expect(html).not.toContain('Mantle Sod');
  });
  it('a player spends the trophy on a worn ring', () => {
    g.p.xp.talismanry = xpForLevel(5);
    g.p.gold = 9999;
    g.p.equip.ring = worn(1);
    const s = g.world.station('lodge');
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    holds('tr_captainplume');
    const before = g.p.equip.ring!.affixes[0].value;
    expect(g.recarveTalisman('ring', 'tr_captainplume')).toBe(true);
    expect(g.p.equip.ring!.affixes[0].value).toBeGreaterThan(before);
    expect(countMat(g.p.inv, 'tr_captainplume')).toBe(0);
  });
  it('an adventurer bids for one of their talisman\'s tier up to its worth, and carves it in on no old die', () => {
    const a = hunter();
    a.xp.talismanry = xpForLevel(6);
    a.gear.ring = worn(1);
    a.gear.amulet = undefined;
    const needs: Record<string, number> = {};
    const cap: Record<string, number> = {};
    trophyWants(g, a, needs, cap, (id) => id === 'tr_captainplume');
    expect([needs, cap]).toEqual([{ tr_captainplume: 1 }, { tr_captainplume: 55 }]);
    a.gold = 200; // (under six times its worth)
    trophyWants(g, a, (a.bag = {}), {}, () => true);
    expect(a.bag).toEqual({});
    a.gold = 9000;
    a.bag = { tr_captainplume: 1 };
    const [r, s, v] = [g.r.state, g.sim.r.state, a.gear.ring!.affixes[0].value];
    agentCarveTrophy(g, a);
    expect(a.bag).toEqual({});
    expect(a.gear.ring!.affixes[0].value).toBeGreaterThan(v);
    expect([g.r.state, g.sim.r.state]).toEqual([r, s]);
  });
});

describe("Sabeth's collectors", () => {
  it('ask once a day for a trophy the player has had, at 1.3 times its worth', () => {
    expect(collectorsAsk(g)).toBeNull();
    g.p.trophies = { had: ['tr_captainplume'] };
    const ask = collectorsAsk(g)!;
    expect([ask.id, ask.pay]).toEqual(['tr_captainplume', 72]);
    holds('tr_captainplume', 2);
    expect(sellTrophy(g, ask.id)).toBe(0); // (not at the Trading Post)
    const s = g.world.station('market');
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    const gold = g.p.gold;
    expect(sellTrophy(g, 'tr_mantlesod')).toBe(0);
    expect(sellTrophy(g, ask.id)).toBe(72);
    expect(g.p.gold - gold).toBe(72);
    expect(sellTrophy(g, ask.id)).toBe(0);
    expect(collectorsAsk(g)).toBeNull();
    g.s.time += 86400;
    expect(collectorsAsk(g)?.id).toBe('tr_captainplume');
  });
});

describe('a lure', () => {
  it('turns the nearest beast of its land into an elite after the caller, and is spent', () => {
    const m = alone();
    const [id, hp] = [m.id, m.maxHp];
    holds('lure_scentrag', 2);
    const [r, s] = [g.r.state, g.sim.r.state];
    lure();
    expect(m.elite?.mods.length).toBeGreaterThan(0);
    expect([m.target, m.lured, m.hp]).toEqual([g.actor.ref, g.actor.ref, m.maxHp]);
    expect(m.maxHp).toBeGreaterThan(hp * 2);
    expect(m.id).not.toBe(id); // (a realm's page hears of it afresh)
    expect(countMat(g.p.inv, 'lure_scentrag')).toBe(1);
    expect([g.r.state, g.sim.r.state]).toEqual([r, s]);
  });
  it('one in ten minutes, and the wait outlives a reload', () => {
    alone();
    holds('lure_scentrag', 3);
    lure();
    g.monsters = [...g.monsters, { ...plain('wolf') ?? g.monsters[0], elite: undefined, target: null, contrib: new Map(), id: 9e6 }];
    lure();
    expect(countMat(g.p.inv, 'lure_scentrag')).toBe(2);
    const g2 = new Game(migrate(JSON.parse(JSON.stringify(g.s))), SEED);
    expect(lureWait(g2.p, g2.now)).toBeGreaterThan(LURE_WAIT - 5);
    g2.s.time += LURE_WAIT;
    expect(lureWait(g2.p, g2.now)).toBe(0);
    expect(lureWait({ lureAt: g2.now + 1e6 }, g2.now)).toBe(0); // (a clock put back does not lock it)
  });
  it('is kept when nothing of its land is near, in town, or below ground', () => {
    const m = alone();
    holds('lure_scentrag');
    holds('lure_bogbell');
    lure('lure_bogbell');
    g.p.x = m.x + LURE_REACH + 1;
    lure();
    const s = g.world.station('market');
    [m.x, m.y] = [s.x + 1, s.y + 1];
    [g.p.x, g.p.y] = [s.x + 0.5, s.y + 0.5];
    lure();
    expect(m.elite).toBeUndefined();
    expect([countMat(g.p.inv, 'lure_scentrag'), countMat(g.p.inv, 'lure_bogbell'), g.p.lureAt]).toEqual([1, 1, undefined]);
  });
  it("never takes a leader, a named beast, an elite, a boss, a bounty, or another's fight", () => {
    const m = alone();
    expect(lureTarget(g, 1)).toBe(m);
    const spoil: Partial<Monster>[] = [{ leader: true }, { boss: true }, { worldBoss: 'wb_mossback' }, { lurk: true }, { dead: true }, { half: true }, { place: 'x' }, { raid: 1 }, { target: 'a1' }, { contrib: new Map([['a1', 3]]) }, { def: { ...m.def, regional: MONSTER.gristlejaw.regional } }, { bounty: {} as Monster['bounty'] }, { level: 2 }];
    for (const s of spoil) {
      g.monsters = [{ ...m, ...s }];
      expect([Object.keys(s)[0], lureTarget(g, 1)]).toEqual([Object.keys(s)[0], null]);
    }
    applyElite(m, ['swift'], 'X the Quick');
    g.monsters = [m];
    expect(lureTarget(g, 1)).toBeNull();
    // (one they fight themselves will do)
    g.monsters = [{ ...plain('wolf') ?? m, elite: undefined, target: g.actor.ref }];
    expect(lureTarget(g, 1)).toBe(g.monsters[0]);
  });
  it('while a quest waits on a called elite its fang is sure, once; the kill is told as an elite\'s and as a called one\'s', () => {
    const step = (goal: unknown) => ({ text: 'x', sys: 'combat', goal, mark: 'none' });
    QUEST.zz_rail = { ...Object.values(QUEST)[0], id: 'zz_rail', steps: [step({ act: 'kill', id: 'lured', n: 1 }), step({ have: ELITE_FANG, n: 99 })] } as unknown as QuestDef;
    try {
      let sure = 0;
      let later = 0;
      for (let i = 0; i < 12; i++) {
        g = new Game(newGame('Wick', SEED + i), SEED);
        const m = alone();
        g.p.quests = { a: { zz_rail: { s: 0, c: 0, t: 0 } }, d: {} } as unknown as typeof g.p.quests;
        holds('lure_scentrag');
        lure();
        expect(fangSure(g, m)).toBe(true);
        const acts: string[] = [];
        g.on('act', (kind: string, id: string, _n: number, extra?: string) => acts.push([kind, id, extra ?? ''].join(' ')));
        g.killMonster(m, g.actor.ref);
        expect(acts.filter((x) => x.startsWith('kill'))).toEqual(['kill wolf elite', 'kill lured ']);
        const fangs = () => g.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === ELITE_FANG).reduce((n, l) => n + (l.entry as { qty: number }).qty, 0);
        sure += fangs();
        expect(g.p.quests!.a.zz_rail.s).toBe(1);
        g.loot = [];
        const m2 = { ...m, dead: false, contrib: new Map() };
        g.killMonster(m2, g.actor.ref);
        later += fangs();
      }
      expect(sure).toBe(12);
      expect(later).toBeLessThan(10);
    } finally {
      delete QUEST.zz_rail;
    }
  });
});

describe('adventurers and lures', () => {
  it('a hunter in good health calls one they can beat, once an outing, and says so at most once in a while', () => {
    const m = alone();
    const a = hunter(m.level + 2);
    g.sim.stats(a).dmg *= 20;
    a.hp *= 0.5;
    agentCalls(g, a, m);
    expect(m.elite).toBeUndefined();
    a.hp *= 2;
    agentCalls(g, a, m);
    expect([!!m.elite, m.target, a.bag.lure_scentrag]).toEqual([true, a.id, 1]);
    const next = { ...m, elite: undefined, lured: undefined, target: null, id: 9e6 };
    agentCalls(g, a, next);
    expect(next.elite).toBeUndefined();
    g.s.time += LURE_WAIT;
    a.task = { kind: 'fight', until: g.now + 900 };
    agentCalls(g, a, next);
    expect([!!next.elite, a.bag.lure_scentrag]).toEqual([true, undefined]);
  });
  it('nobody calls what would beat them, and nobody but a hunter calls', () => {
    const m = alone();
    const weak = hunter(1);
    g.sim.stats(weak).dmg = 0.01;
    agentCalls(g, weak, { ...m, level: 3 });
    expect(weak.bag.lure_scentrag).toBe(2);
    const a = hunter(m.level + 2);
    g.sim.stats(a).dmg *= 20;
    a.personality = 'grinder';
    agentCalls(g, a, m);
    expect(m.elite).toBeUndefined();
  });
  it('in a hunt nobody watches too, once a step, on dice of its own', () => {
    const a = hunter();
    const [r, s, xp, gold] = [g.r.state, g.sim.r.state, a.xp.combat, a.gold];
    agentCallsAway(g, a, MONSTER.wolf, 20, 40, 20);
    agentCallsAway(g, a, MONSTER.wolf, 20, 40, 20);
    expect(a.bag.lure_scentrag).toBe(1);
    expect(a.xp.combat).toBeGreaterThan(xp);
    expect(a.gold).toBeGreaterThan(gold - 9000);
    expect([g.r.state, g.sim.r.state]).toEqual([r, s]);
  });
});
