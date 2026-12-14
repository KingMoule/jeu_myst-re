import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { newGame, migrate } from '../src/game/save';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { BASE } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { xpForLevel } from '../src/data/skills';
import { RNG } from '../src/core/rng';
import { makeItem } from '../src/game/loot';
import { agentProfile } from '../src/game/profile';
import { printIssue } from '../src/game/chronicle';
import {
  MAX_GEAR_ORDERS,
  PATRONS,
  REP_GEAR,
  REP_TIERS,
  SECRET_TIER,
  agentGearHandIn,
  agentGearRecipe,
  agentHandIn,
  agentKnowsRecipe,
  agentRepOf,
  agentStandingText,
  bestGearCandidate,
  makeGearContract,
  patronFavourite,
  patronSecret,
  playerGearHandIn,
  playerGearReward,
  playerKnowsRecipe,
  repOf,
  tickContracts,
  type GearContract,
} from '../src/game/contracts';

const SEED = 4242;

function order(over: Partial<GearContract> = {}): GearContract {
  return { id: 900, patron: 'the Wall Wardens', base: 'helm', minIlvl: 15, minRarity: 1, gold: 200, skill: 'smithing', xp: 100, postedAt: 0, expiresAt: 99999, ...over };
}

describe('contracts 3.0: gear orders, patron secrets, adventurer standing', () => {
  it('posts deterministic gear orders, capped on the board, and expires them', () => {
    const g = new Game(newGame('T', SEED), SEED);
    tickContracts(g.s);
    expect(g.s.contracts.gear!.length).toBe(1);
    const gc = g.s.contracts.gear![0];
    expect(BASE[gc.base]).toBeTruthy();
    expect(PATRONS.find((p) => p.name === gc.patron)!.gear).toContain(gc.base);
    expect(gc.minRarity).toBeGreaterThanOrEqual(1);
    expect(gc.gold).toBeGreaterThanOrEqual(40);
    const again = makeGearContract(g.s, gc.id, gc.postedAt);
    expect(again).toEqual(gc);
    // more orders trickle in, never beyond the cap
    for (let t = 1; t < 40; t++) {
      g.s.time = t * 600;
      tickContracts(g.s);
      expect(g.s.contracts.gear!.length).toBeLessThanOrEqual(MAX_GEAR_ORDERS);
      for (const x of g.s.contracts.gear!) expect(x.expiresAt).toBeGreaterThan(g.s.time);
    }
    expect(g.s.contracts.gearNextId!).toBeGreaterThan(3);
    // strangers are never asked for the finest pieces
    for (let id = 1; id < 200; id++) expect(makeGearContract(g.s, id, 0).minIlvl).toBeLessThanOrEqual(15);
  });

  it('lets the player hand in the least valuable matching item for gold, xp and standing', () => {
    const g = new Game(newGame('T', SEED), SEED);
    g.s.contracts.gear = [order()];
    expect(playerGearHandIn(g, 900)).toBe('missing');
    const r = new RNG(7);
    const wrongBase = makeItem(r, 'boots', 2, 20, 2);
    const tooLow = makeItem(r, 'helm', 1, 10, 2);
    const common = makeItem(r, 'helm', 2, 20, 0);
    const broken = { ...makeItem(r, 'helm', 2, 20, 2), dur: 0 };
    for (const it of [wrongBase, tooLow, common, broken]) addItem(g.p.inv, it);
    expect(bestGearCandidate(g, g.s.contracts.gear[0])).toBeNull();
    const cheap = makeItem(r, 'helm', 2, 18, 1);
    const fine = makeItem(r, 'helm', 3, 40, 3);
    addItem(g.p.inv, fine);
    addItem(g.p.inv, cheap);
    expect(bestGearCandidate(g, g.s.contracts.gear[0])!.item.uid).toBe(cheap.uid);
    const gold = g.p.gold;
    const xp = g.p.xp.smithing;
    const expected = playerGearReward(g.s, g.s.contracts.gear[0]);
    expect(playerGearHandIn(g, 900)).toBe('ok');
    expect(g.p.gold - gold).toBe(expected);
    expect(g.s.ledger.goldIn.contracts).toBe(expected);
    expect(g.p.xp.smithing).toBeGreaterThan(xp);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item.uid === cheap.uid)).toBe(false);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item.uid === fine.uid)).toBe(true);
    expect(repOf(g.s, 'wardens')).toBe(REP_GEAR);
    expect(g.s.contracts.gearDone).toBe(1);
    expect(playerGearHandIn(g, 900)).toBe('gone');
  });

  it('teaches each patron one secret recipe once the player is Trusted', () => {
    for (const p of PATRONS) {
      const sec = patronSecret(p.id)!;
      expect(sec).toBeTruthy();
      expect(RECIPES.filter((r) => r.patron === p.id).length).toBe(1);
    }
    const g = new Game(newGame('T', SEED), SEED);
    const sec = patronSecret('haldric')!;
    expect(playerKnowsRecipe(g.s, sec)).toBe(false);
    g.p.xp.woodcraft = xpForLevel(sec.level);
    addMat(g.p.inv, 'log_oak', 6);
    g.craftStart(sec.id, 1);
    expect(g.action).toBeNull();
    g.s.contracts.rep!.haldric = REP_TIERS[SECRET_TIER].at;
    expect(playerKnowsRecipe(g.s, sec)).toBe(true);
    // ordinary recipes stay open to everyone
    expect(RECIPES.filter((r) => !r.patron).every((r) => playerKnowsRecipe(g.s, r))).toBe(true);
  });

  it('gives adventurers their own standing: deeds, profile line, secrets, favourites, Chronicle', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.sim.addAgent(5);
    a.online = true;
    const sec = patronSecret('haldric')!;
    expect(agentKnowsRecipe(a, sec)).toBe(false);
    expect(agentStandingText(a)).toBeNull();
    for (let i = 0; i < 12; i++) {
      const c = { id: 5000 + i, patron: 'Cooper Haldric', mat: 'plank_oak', qty: 2, gold: 50, skill: 'woodcraft' as const, xp: 10, postedAt: 0, expiresAt: 99999 };
      g.s.contracts.open.push(c);
      a.bag.plank_oak = 2;
      expect(agentHandIn(g, a, c.id, true)).toBe(true);
    }
    expect(agentRepOf(a, 'haldric')).toBe(12 * 14);
    expect(agentKnowsRecipe(a, sec)).toBe(true);
    expect(repOf(g.s, 'haldric')).toBe(0); // the player's standing is their own
    expect(a.deeds!.some((d) => d.text === 'Won the regard of Cooper Haldric: now Trusted.')).toBe(true);
    expect(agentStandingText(a)).toContain('Trusted with Cooper Haldric');
    expect(agentProfile(g, a).standing).toContain('Trusted');
    expect(patronFavourite(g.s, 'haldric')!.a.id).toBe(a.id);
    expect(patronFavourite(g.s, 'pell')).toBeNull();
    const iss = printIssue(g, false);
    expect(iss.stories.some((t) => t.startsWith('Patrons —') && t.includes(a.name))).toBe(true);
  });

  it('lets a skilled adventurer forge a gear order from their own stock; jewellery stays for the player', () => {
    const g = new Game(newGame('T', SEED), SEED);
    const a = g.sim.addAgent(6);
    a.online = true;
    a.xp.smithing = xpForLevel(40);
    const gc = order({ id: 901, gold: 300 });
    g.s.contracts.gear = [gc, order({ id: 902, base: 'ring', skill: 'combat' })];
    a.bag = {};
    expect(agentGearRecipe(a, gc)).toBeNull();
    a.bag.bar_iron = 10;
    a.bag.bar_cobalt = 10;
    expect(agentGearRecipe(a, g.s.contracts.gear[1])).toBeNull();
    const gold = a.gold;
    const ledger = g.s.ledger.goldIn.contracts ?? 0;
    expect(agentGearHandIn(g, a, 901, false)).toBe(true);
    expect(a.gold - gold).toBe(300);
    expect((g.s.ledger.goldIn.contracts ?? 0) - ledger).toBe(300);
    expect(a.bag.bar_iron + a.bag.bar_cobalt).toBeLessThan(20);
    expect(agentRepOf(a, 'wardens')).toBe(REP_GEAR);
    expect(a.deeds!.some((d) => d.text === 'Forged an Uncommon Helm for the Wall Wardens.')).toBe(true);
    expect(g.s.contracts.gear.map((x) => x.id)).toEqual([902]);
  });

  it('keeps the live sim and offline catch-up healthy with gear orders on the board', () => {
    const g = new Game(newGame('T', SEED), SEED);
    for (let i = 0; i < 400; i++) g.update(0.05);
    expect(g.s.contracts.gear!.length).toBeGreaterThan(0);
    g.sim.catchUp(6 * 3600);
    expect(Number.isFinite(g.s.ledger.goldIn.contracts ?? 0)).toBe(true);
    for (const a of g.s.agents) for (const v of Object.values(a.patronRep ?? {})) expect(Number.isFinite(v)).toBe(true);
    expect(countMat(g.p.inv, 'log_oak')).toBe(0);
  });

  it('loads older saves and repairs damaged Contracts 3.0 fields', () => {
    const raw: any = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    raw.contracts = { open: [], nextId: 2, nextAt: 0, fulfilled: 3, byPlayer: 1 };
    let s = migrate(raw);
    let g = new Game(s, SEED);
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(Array.isArray(g.s.contracts.gear)).toBe(true);

    const bad: any = JSON.parse(JSON.stringify(newGame('Bad', SEED)));
    bad.contracts.gear = [order(), { ...order(), base: 'nope' }, { ...order(), gold: 'x' }, null, order({ patron: 'a stranger' })];
    bad.contracts.gearNextId = -4;
    bad.contracts.gearNextAt = 'soon';
    bad.agents = [JSON.parse(JSON.stringify(g.s.agents[0] ?? g.sim.addAgent(1)))];
    bad.agents[0].patronRep = { haldric: 50, wardens: NaN, ghost: 10, pell: -3 };
    s = migrate(bad);
    expect(s.contracts.gear!.length).toBe(1);
    expect(s.contracts.gearNextId).toBe(901);
    expect(s.contracts.gearNextAt).toBe(0);
    expect(s.agents[0].patronRep).toEqual({ haldric: 50 });
    g = new Game(s, SEED);
    for (let i = 0; i < 40; i++) g.update(0.05);
    expect(g.s.contracts.gear!.length).toBeGreaterThan(0);
  });
});
