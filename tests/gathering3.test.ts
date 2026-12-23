import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, migrate, newGame } from '../src/game/save';
import { SAVE_VERSION } from '../src/game/state';
import { LATE_IDS } from '../src/data/aims';
import { MAT, MATERIALS, UNDERCROFT_MATS } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { CROPS } from '../src/data/crops';
import { TRAP_TIERS } from '../src/data/trapping';
import { xpForLevel } from '../src/data/skills';
import {
  ALL_LORES,
  CROP_EXTRA,
  CROP_HEAD_START,
  CROP_LORE,
  CROP_SEED_BACK,
  CURIO_IDS,
  FIELD_CURIO_PITY,
  FIELD_LORES,
  FIELD_LORE_AT,
  LORES,
  SET_HEAD_START,
  SET_NAMES,
  SET_RARE,
  SET_XP,
  SHELF_SKILLS,
  SHELF_SLOTS,
  WARREN_EXTRA,
  WARREN_LORE,
  WARREN_RARE,
  WARREN_XP,
  isCurio,
} from '../src/data/lore';
import {
  agentFieldFind,
  completeSets,
  cropTuning,
  curioSkill,
  loreCount,
  loreRank,
  loreRuntime,
  perkLine,
  playerFieldLore,
  sanitizeLore,
  setComplete,
  setCurios,
  setOnShelf,
  warrenTuning,
} from '../src/game/lore';
import { growth, harvest, plant, rollHarvest } from '../src/game/farming';
import { claimCroft, harvestBed, sowBed } from '../src/game/homestead';
import { rollCatches, tendWarren } from '../src/game/trapping';
import { addMat, countMat } from '../src/game/inventory';
import { trophyRows } from '../src/render/homestead';
import { loreTabHtml, loreTipHtml } from '../src/ui/lore';
import { RNG } from '../src/core/rng';
import type { Warren } from '../src/game/world';

const SEED = 2207;
const T0 = 1_800_000_000_000;
/** A fresh realm; the character's creation time (their curio luck) pinned, so every run rolls alike. */
const game = () => {
  const g = new Game(newGame('Fieldkeeper', SEED), SEED);
  g.p.created = 1_700_000_000_000;
  return g;
};
const atField = (g: Game) => {
  const f = g.world.station('field');
  g.p.x = f.x + 0.5;
  g.p.y = f.y + 0.5;
  g.path = [];
};
const atWarren = (g: Game, w: Warren) => {
  const ap = g.world.approachTile(w.x, w.y, w.x, w.y + 1)!;
  g.p.x = ap[0] + 0.5;
  g.p.y = ap[1] + 0.5;
  g.path = [];
};
/** The croft claimed with a trophy wall, the player in its yard. */
const atCroft = (g: Game, wall = 3) => {
  const c = g.world.croft!;
  g.s.homestead = { at: 0, lv: { trophywall: wall }, store: {}, ready: {}, visits: 0 };
  g.p.x = c.bx + 4.5;
  g.p.y = c.by + 4.5;
  g.path = [];
};
/** Plant and harvest crop `c` on plot 0 `times` times; returns the crops gathered (`forget`: no lore kept). */
function grow(g: Game, cropId: string, times: number, forget = false): number {
  const c = CROPS.find((x) => x.id === cropId)!;
  let got = 0;
  let now = T0;
  for (let i = 0; i < times; i++) {
    addMat(g.p.inv, c.seed, 1);
    expect(plant(g, 0, c.seed, now)).toBe(true);
    now += c.grow * 1000;
    got += harvest(g, 0, now);
    if (forget) delete g.p.lore;
    // keep the bags from filling up
    if (g.freeSlots() < 4) g.p.inv = g.p.inv.map((e) => (e?.kind === 'mat' && !isCurio(e.id) ? null : e));
  }
  return got;
}

describe('Gathering 3: lore of the rows and the warrens', () => {
  it('gives every crop and every kind of warren a lore and an original curio after the older ones', () => {
    expect(FIELD_LORES.filter((l) => l.skill === 'cultivation').map((l) => l.node)).toEqual(CROPS.map((c) => c.id));
    expect(FIELD_LORES.filter((l) => l.skill === 'trapping').map((l) => l.tier)).toEqual(TRAP_TIERS.map((t) => t.tier));
    for (const c of CROPS) expect(CROP_LORE[c.id].tier).toBe(c.tier);
    for (const t of TRAP_TIERS) expect(WARREN_LORE[t.tier].label).toBe(t.name);
    expect(new Set(ALL_LORES.map((l) => l.node)).size).toBe(ALL_LORES.length);
    expect(new Set(CURIO_IDS).size).toBe(ALL_LORES.length);
    for (const l of FIELD_LORES) {
      const c = MAT[l.curio];
      expect(c, l.curio).toBeTruthy();
      expect(l.curio.startsWith('cur_')).toBe(true);
      expect(c.tier).toBe(l.tier);
      expect(c.heal ?? c.buff).toBeUndefined();
      expect(isCurio(l.curio)).toBe(true);
      expect(curioSkill(l.curio)).toBe(l.skill);
      expect(RECIPES.some((r) => r.inputs.some((i) => i.id === l.curio))).toBe(false);
      expect(l.name.endsWith('lore')).toBe(true);
    }
    // appended after the gathering curios, at the very end of the goods (starting price rolls stay as they were)
    expect(CURIO_IDS.slice(0, LORES.length)).toEqual(LORES.map((l) => l.curio));
    const ids = MATERIALS.filter((m) => !UNDERCROFT_MATS.includes(m) && !LATE_IDS.includes(m.id)).map((m) => m.id); // (ML3's six goods and Kilncraft's came after all of these)
    expect(ids.slice(-FIELD_LORES.length)).toEqual(FIELD_LORES.map((l) => l.curio));
    // a row of four each, and the biggest wall holds every row
    for (const k of ['cultivation', 'trapping'] as const) expect(setCurios(k)).toHaveLength(4);
    expect(SHELF_SKILLS.length * 4).toBe(CURIO_IDS.length);
    expect(SHELF_SLOTS[SHELF_SLOTS.length - 1]).toBe(CURIO_IDS.length);
    expect(SHELF_SLOTS[1]).toBe(8);
    // slower trades: ranks come sooner, and the perks stay modest
    expect(FIELD_LORE_AT.cultivation[4]).toBeLessThan(FIELD_LORE_AT.trapping[4]);
    expect(CROP_HEAD_START * 2 + SET_HEAD_START).toBeLessThanOrEqual(0.3);
    expect(CROP_EXTRA).toBeLessThanOrEqual(0.25);
    expect(CROP_SEED_BACK).toBeLessThanOrEqual(0.2);
    expect(WARREN_RARE[4] * SET_RARE).toBeLessThanOrEqual(1.7);
    expect(WARREN_EXTRA).toBeLessThanOrEqual(0.2);
    for (const l of FIELD_LORES) for (let r = 1; r <= 4; r++) expect(perkLine(l, r)).toContain(l.at);
  });

  it('crop lore: harvests count, ranks give a head start, more crops and seeds back', () => {
    const g = game();
    g.p.xp.cultivation = xpForLevel(50);
    atField(g);
    const hr = CROPS[0];
    const l = CROP_LORE[hr.id];
    expect(cropTuning(g.s, hr.id)).toEqual({ headStart: 0, extra: 0, seedBack: 0, xpMul: 1 });
    // a plain sowing starts on the clock
    addMat(g.p.inv, hr.seed, 1);
    plant(g, 0, hr.seed, T0);
    expect(g.p.plots![0]!.at).toBe(T0);
    harvest(g, 0, T0 + hr.grow * 1000);
    expect(loreCount(g.p, hr.id)).toBe(1);
    // up to the first rank: a rank-up note, then a head start
    const sys: string[] = [];
    g.on('chat', (m: { text: string }) => sys.push(m.text));
    grow(g, hr.id, FIELD_LORE_AT.cultivation[1] - 1);
    expect(loreRank(g.p, hr.id)).toBe(1);
    expect(sys.some((t) => t.includes('hearthroot lore grows') && t.includes('harvests'))).toBe(true);
    addMat(g.p.inv, hr.seed, 1);
    plant(g, 0, hr.seed, T0);
    expect(T0 - g.p.plots![0]!.at).toBe(Math.round(hr.grow * 1000 * CROP_HEAD_START));
    expect(growth(g.p.plots![0]!, T0 + hr.grow * 1000 * (1 - CROP_HEAD_START))).toBe(1);
    harvest(g, 0, T0 + hr.grow * 1000);
    // other crops keep their own count
    expect(cropTuning(g.s, CROPS[1].id).headStart).toBe(0);
    // rank 3: more crops and more seeds back, on average
    g.p.lore!.n[hr.id] = FIELD_LORE_AT.cultivation[3];
    expect(cropTuning(g.s, hr.id)).toEqual({ headStart: CROP_HEAD_START, extra: CROP_EXTRA, seedBack: CROP_SEED_BACK, xpMul: 1 });
    g.p.lore!.n[hr.id] = FIELD_LORE_AT.cultivation[4];
    expect(cropTuning(g.s, hr.id).headStart).toBeCloseTo(CROP_HEAD_START * 2, 9);
    // with dice that always come up: one more crop and a better chance of a seed than without the lore
    const real = g.r;
    g.r = { chance: () => true, int: (a: number) => a, next: () => 0, range: (a: number) => a } as unknown as RNG;
    expect(rollHarvest(g, hr)).toEqual({ q: hr.yield[0] + 2, seedBack: hr.seedBack + CROP_SEED_BACK, xp: hr.xp });
    const keep = g.p.lore;
    delete g.p.lore;
    expect(rollHarvest(g, hr)).toEqual({ q: hr.yield[0] + 1, seedBack: hr.seedBack, xp: hr.xp });
    g.p.lore = keep;
    g.r = real;
    // and on the real dice, a few hundred harvests come out ahead of the same without any lore
    const runs = 400;
    const lore = grow(g, hr.id, runs) / runs;
    const g2 = game();
    g2.p.xp.cultivation = xpForLevel(50);
    atField(g2);
    const plain = grow(g2, hr.id, runs, true) / runs;
    expect(lore).toBeGreaterThan(plain);
    // the tab and the tooltip know the crop
    const tab = loreTabHtml(g, () => 't');
    expect(tab).toContain('Hearthroot lore');
    expect(tab).toContain('Thistlehog lore');
    expect(loreTipHtml(g, l)).toContain('harvests');
    expect(loreTipHtml(g, WARREN_LORE[1])).toContain('catches');
  });

  it('crop curios: a stateless roll with bad-luck protection, from the field and the garden', () => {
    const g = game();
    g.p.xp.cultivation = xpForLevel(50);
    atField(g);
    const hr = CROPS[0];
    const lo = (g.p.lore = { n: {}, dry: { [hr.id]: FIELD_CURIO_PITY.cultivation - 1 }, found: [] });
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    grow(g, hr.id, 1);
    expect(countMat(g.p.inv, 'cur_rootdoll')).toBe(1);
    expect(lo.found).toEqual(['cur_rootdoll']);
    expect(lo.dry[hr.id]).toBeUndefined();
    expect(toasts.some((t) => t.includes('your first of its kind'))).toBe(true);
    // the same character and count always roll the same: two twins harvesting alike find alike
    const a = game();
    const b = game();
    b.p.created = a.p.created;
    for (const x of [a, b]) {
      x.p.xp.cultivation = xpForLevel(50);
      atField(x);
      grow(x, hr.id, 120);
    }
    expect(a.p.lore).toEqual(b.p.lore);
    expect((a.p.lore!.found.length > 0) || (a.p.lore!.dry[hr.id] ?? 0) === 120).toBe(true);
    // the garden beds teach the same lore
    const h = game();
    h.p.xp.cultivation = xpForLevel(50);
    h.p.gold = 5000;
    let now = T0;
    h.wallClock = () => now;
    const c = h.world.croft!;
    h.p.x = c.bx + 4.5;
    h.p.y = c.by + 4.5;
    h.path = [];
    claimCroft(h);
    addMat(h.p.inv, hr.seed, 1);
    expect(sowBed(h, 0, hr.seed)).toBe(true);
    now += hr.grow * 1000;
    expect(harvestBed(h, 0)).toBeGreaterThan(0);
    expect(loreCount(h.p, hr.id)).toBe(1);
  });

  it('warren lore: catches count, ranks bring rarer critters and fuller snares', () => {
    const g = game();
    g.p.xp.trapping = xpForLevel(50);
    const w = g.world.warrens.find((x) => x.tier === 1)!;
    atWarren(g, w);
    expect(tendWarren(g, w.i, T0)).toBe('set');
    const every = TRAP_TIERS[0].every * 1000;
    expect(tendWarren(g, w.i, T0 + every * 4 + 10)).toBe('collect');
    expect(loreCount(g.p, 'warren_thistlehog')).toBe(4);
    expect(warrenTuning(g.s, 1)).toEqual({ rareMul: 1, extra: 0, xpMul: 1 });
    g.p.lore!.n.warren_thistlehog = FIELD_LORE_AT.trapping[1];
    expect(warrenTuning(g.s, 1).rareMul).toBe(WARREN_RARE[1]);
    expect(warrenTuning(g.s, 2).rareMul).toBe(1);
    g.p.lore!.n.warren_thistlehog = FIELD_LORE_AT.trapping[4];
    expect(warrenTuning(g.s, 1)).toEqual({ rareMul: WARREN_RARE[4], extra: WARREN_EXTRA, xpMul: 1 + WARREN_XP / 100 });
    // the rare multiplier reaches the roll
    const rare = (mul: number) => {
      const r = new RNG(5);
      let n = 0;
      for (let i = 0; i < 400; i++) n += rollCatches({ w: 0, at: 0 }, TRAP_TIERS[0], 10, 1, r, mul).rare;
      return n;
    };
    expect(rare(1.5)).toBeGreaterThan(rare(1) * 1.2);
    // a rank-up announces itself; the pity gives the curio
    const h = game();
    h.p.xp.trapping = xpForLevel(50);
    atWarren(h, w);
    h.p.lore = { n: { warren_thistlehog: FIELD_LORE_AT.trapping[1] - 2 }, dry: { warren_thistlehog: FIELD_CURIO_PITY.trapping - 2 }, found: [] };
    const res = playerFieldLore(h, WARREN_LORE[1], 3, w.x, w.y);
    expect(res.rankUp).toBe(1);
    expect(res.curio).toBe('cur_quillcrown');
    expect(countMat(h.p.inv, 'cur_quillcrown')).toBeGreaterThanOrEqual(1);
    expect(h.p.lore.dry.warren_thistlehog ?? 0).toBeLessThanOrEqual(1);
  });

  it('the shelf takes the new rows, and full rows give their bonus', () => {
    const g = game();
    atCroft(g, 3);
    for (const id of CURIO_IDS) addMat(g.p.inv, id, 1);
    for (const id of setCurios('cultivation').slice(0, 3)) expect(setOnShelf(g, id)).toBe(true);
    expect(setComplete(g.s, 'cultivation')).toBe(false);
    expect(cropTuning(g.s, CROPS[2].id).headStart).toBe(0);
    const toasts: string[] = [];
    g.on('toast', (t: string) => toasts.push(t));
    expect(setOnShelf(g, setCurios('cultivation')[3])).toBe(true);
    expect(toasts.some((t) => t.includes(`${SET_NAMES.cultivation} complete`))).toBe(true);
    expect(cropTuning(g.s, CROPS[2].id)).toEqual({ headStart: SET_HEAD_START, extra: 0, seedBack: 0, xpMul: 1 + SET_XP / 100 });
    for (const id of setCurios('trapping')) expect(setOnShelf(g, id)).toBe(true);
    expect(warrenTuning(g.s, 3)).toEqual({ rareMul: SET_RARE, extra: 0, xpMul: 1 + SET_XP / 100 });
    expect(completeSets(g.s)).toEqual(['cultivation', 'trapping']);
    // every row up: all 24, in shelf order
    for (const k of ['logging', 'mining', 'fishing', 'herbalism'] as const) for (const id of setCurios(k)) expect(setOnShelf(g, id)).toBe(true);
    expect(g.s.homestead!.shelf).toEqual(CURIO_IDS);
    expect(completeSets(g.s)).toEqual(SHELF_SKILLS);
    // the wall draws every curio, the new ones on a third plank
    const rect = (rows: string[]) => rows.every((r) => r.length === rows[0].length);
    for (const lv of [1, 2, 3]) {
      const empty = trophyRows(lv, ['tusk'], []);
      const full = trophyRows(lv, ['tusk'], CURIO_IDS);
      const field = trophyRows(lv, [], FIELD_LORES.map((l) => l.curio));
      expect(rect(full) && rect(empty) && rect(field)).toBe(true);
      expect(full.length).toBe(empty.length);
      for (const ch of 'yzIJNX%&') {
        expect(full.join('').includes(ch), `wall ${lv} ${ch}`).toBe(true);
        expect(field.join('').includes(ch)).toBe(true);
        expect(empty.join('').includes(ch)).toBe(false);
      }
    }
  });

  it('adventurers turn the new curios up on their own stream and trade them', () => {
    const g = game();
    const a = g.s.agents[0];
    const before = { ...a.bag };
    // a long line finds one soon enough; neither the sim's dice nor the gathering finds' stream are touched
    const g2 = game();
    let simDice = 0;
    const nx = g.sim.r.next.bind(g.sim.r);
    g.sim.r.next = () => (simDice++, nx());
    let found = 0;
    for (let i = 0; i < 400 && !found; i++) found += agentFieldFind(g, a, WARREN_LORE[2], 50, false);
    g.sim.r.next = nx;
    expect(found).toBe(1);
    expect(simDice).toBe(0);
    expect(a.bag.cur_volehoard).toBe((before.cur_volehoard ?? 0) + 1);
    expect(loreRuntime(g).r.next()).toBe(loreRuntime(g2).r.next());
    expect(loreRuntime(g).fieldFinds).toBe(1);
    expect(a.deeds?.some((d) => d.text.includes("Mirevole's Hoard"))).toBe(true);
    // the realm, left alone, grows and traps them too
    const h = game();
    h.sim.catchUp(24 * 3600);
    expect(loreRuntime(h).fieldFinds).toBeGreaterThan(0);
    const field = FIELD_LORES.map((l) => l.curio);
    const held = h.s.agents.reduce((t, x) => t + field.reduce((s, id) => s + (x.bag[id] ?? 0), 0), 0);
    const onBook = h.s.market.orders.filter((o) => field.includes(o.mat)).length;
    const traded = field.filter((id) => (h.s.market.history[id]?.length ?? 0) > 0).length;
    expect(held + onBook + traded).toBeGreaterThan(0);
    for (const id of field)
      for (const x of h.s.agents) {
        expect(Number.isFinite(x.beliefs[id])).toBe(true);
        expect(x.beliefs[id]).toBeLessThanOrEqual(MAT[id].baseValue * 3 + 1e-9);
      }
    // starting rolls leave the new curios at their worth (they never shift the realm's starting prices)
    const fresh = game();
    for (const x of fresh.s.agents) for (const id of field) expect(x.beliefs[id]).toBe(MAT[id].baseValue);
  });

  it('saves the new lore, and loads saves from before it', () => {
    expect(SAVE_VERSION).toBe(2); // (lore needed no bump of its own: 2 is the Questbook's)
    const g = game();
    g.p.lore = { n: { tree_pine: 12, crop_moonbarley: 9, warren_rimeowl: 40 }, dry: { crop_moonbarley: 3, warren_rimeowl: 39 }, found: ['cur_silverear', 'cur_gall'] };
    atCroft(g, 2);
    g.s.homestead!.shelf = ['cur_gall', 'cur_silverear', 'cur_rimeegg'];
    const back = importSave(exportSave(g.s));
    expect(back.player.lore).toEqual(g.p.lore);
    expect(back.homestead!.shelf).toEqual(['cur_gall', 'cur_silverear', 'cur_rimeegg']);
    // a Gathering 2 save: gathering lore only, a shelf of the old size, no beliefs for the new curios
    const old = JSON.parse(JSON.stringify(newGame('Old', SEED)));
    old.player.lore = { n: { tree_pine: 31 }, dry: { tree_pine: 4 }, found: ['cur_sapbeetle'] };
    old.homestead = { at: 5, lv: { trophywall: 2 }, store: {}, ready: {}, visits: 3, shelf: CURIO_IDS.slice(0, 12) };
    for (const a of old.agents) for (const l of FIELD_LORES) delete a.beliefs[l.curio];
    const m = migrate(old);
    expect(m.player.lore).toEqual({ n: { tree_pine: 31 }, dry: { tree_pine: 4 }, found: ['cur_sapbeetle'] });
    expect(m.homestead!.shelf).toEqual(CURIO_IDS.slice(0, 12));
    for (const a of m.agents) for (const l of FIELD_LORES) expect(a.beliefs[l.curio]).toBe(MAT[l.curio].baseValue);
    const og = new Game(m, SEED);
    expect(loreCount(og.p, 'crop_hearthroot')).toBe(0);
    playerFieldLore(og, CROP_LORE.crop_hearthroot, 1, 0, 0);
    expect(loreCount(og.p, 'crop_hearthroot')).toBe(1);
    expect(curioSkill('cur_rootdoll')).toBe('cultivation');
    // damaged entries: bad counts dropped, the bad-luck count capped by the kind's own pity
    const p = { lore: { n: { crop_frostgourd: 7.9, warren_nope: 3, crop_moonbarley: -1 }, dry: { warren_mirevole: 1e9, crop_hearthroot: 1e9 }, found: ['cur_iceheart', 'cur_nope'] } };
    sanitizeLore(p);
    expect(p.lore).toEqual({ n: { crop_frostgourd: 7 }, dry: { warren_mirevole: FIELD_CURIO_PITY.trapping - 1, crop_hearthroot: FIELD_CURIO_PITY.cultivation - 1 }, found: ['cur_iceheart'] });
  });
});
