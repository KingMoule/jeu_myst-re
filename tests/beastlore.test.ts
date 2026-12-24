// Monster lore, the module (docs/design/monster-lore.md, ticket A1). Release B's things are staged here on a cloned def
// ({ ...MONSTER.siltcoil, lean, carry }) or by BEAST_TUNING, put back in afterEach.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEAST_AT, beastAt, oddsWords } from '../src/data/beastlore';
import { MAT } from '../src/data/items';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { ROOTGRUBBER } from '../src/data/places';
import { UNIQUE } from '../src/data/uniques';
import { adoptBeasts, beastBadge, beastKills, beastRank, carriedFell, carryChance, noteBeast, rollCarried } from '../src/game/beastlore';
import { Game, type Monster } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { makeUnique } from '../src/game/sets';
import { RNG } from '../src/core/rng';
import { tele } from '../src/game/telemetry';

describe('monster lore: scales and words (wave 0)', () => {
  it('a kind reads its rank on its own scale', () => {
    expect(beastAt(MONSTER.siltcoil)).toBe(BEAST_AT.common);
    expect(beastAt(MONSTER.wolf)).toBe(BEAST_AT.quick);
    expect(beastAt(MONSTER.fen_tender)).toBe(BEAST_AT.camp);
    expect(beastAt(MONSTER.gristlejaw)).toBe(BEAST_AT.named);
    const p = newGame('T').player;
    expect(beastRank(p, 'wolf')).toBe(0);
    p.beasts = { wolf: 100, siltcoil: 100, gristlejaw: 3 };
    expect([beastRank(p, 'wolf'), beastRank(p, 'siltcoil'), beastRank(p, 'gristlejaw')]).toEqual([4, 3, 2]);
  });
  it('kills come from the play data: elites too, halves not', () => {
    const g = new Game(newGame('T'));
    Object.assign(tele(g.s).p.kills, { wolf: 30, 'wolf*': 1, hoarwisp: 4 });
    expect([beastKills(g, 'wolf'), beastKills(g, 'hoarwisp'), beastKills(g, 'boar')]).toEqual([31, 2, 0]);
  });
  it('odds are words', () => {
    expect([0.65, 0.5, 0.4, 0.35, 0.3, 0.07, 0.03, 0.015].map(oddsWords)).toEqual(['about 2 in 3', 'about 1 in 2', 'about 2 in 5', 'about 1 in 3', 'about 1 in 3', 'about 1 in 14', 'about 1 in 35', 'about 1 in 65']);
  });
});

// kinds staged for a test (another `carry`), put back after it
const released = new Map<string, MonsterDef>();
const stage = (id: string, extra: Partial<MonsterDef>): MonsterDef => {
  if (!released.has(id)) released.set(id, MONSTER[id]);
  return (MONSTER[id] = { ...MONSTER[id], ...extra });
};
afterEach(() => {
  for (const [id, def] of released) MONSTER[id] = def;
  released.clear();
  vi.restoreAllMocks();
});

const game = () => new Game(newGame('T', 7), 7);
const foe = (g: Game, id: string, extra: Partial<Monster> = {}): Monster => Object.assign(g.spawnLoose(MONSTER[id], 30, g.p.x, g.p.y), extra);
const elite = { mods: [], title: 'X', shield: 0, shieldTimer: 0, enraged: false, atkMul: 1, color: '#fff' };
const heard = (g: Game, ev: string): string[] => {
  const got: string[] = [];
  g.on(ev, (v: string) => got.push(v));
  return got;
};
describe('monster lore: the notes (A1)', () => {
  it('ranks at 1, 15, 60, 200, on the camp, quick and named scales; counting stops at Steeped and writes nothing more', () => {
    for (const [id, at] of [['siltcoil', [1, 15, 60, 200]], ['fen_tender', [1, 8, 30, 100]], ['wolf', [1, 15, 60, 100]], ['gristlejaw', [1, 3, 8, 20]]] as const) {
      const g = game();
      const toasts = heard(g, 'toast');
      const sounds = heard(g, 'sfx');
      const m = foe(g, id);
      const ups: number[] = [];
      for (let k = 1; k <= at[3]; k++) {
        const before = beastRank(g.p, id);
        noteBeast(g, m);
        if (beastRank(g.p, id) > before) ups.push(k);
      }
      expect(ups).toEqual(at);
      expect(toasts.length).toBe(4);
      expect(sounds).toEqual(['levelup', 'levelup']);
      Object.freeze(g.p.beasts);
      const redraws = heard(g, 'lore');
      noteBeast(g, m);
      expect([g.p.beasts![id], toasts.length, redraws.length]).toEqual([at[3], 4, 0]);
    }
    const g = game();
    const toasts = heard(g, 'toast');
    const m = foe(g, 'siltcoil');
    for (let k = 0; k < 200; k++) noteBeast(g, m);
    expect(toasts).toEqual([
      '📜 A new page in your notes: Siltcoil. Read it in the Marchbook.',
      '📜 Siltcoil: Practised. You know where it lives now.',
      '📜 Siltcoil: Seasoned. One look at it, and you know what it has left you most.',
      '📜 Siltcoil: Steeped. Nothing about it is news to you.',
    ]);
  });

  it('an elite and a camp leader give 5, a half 0, a named beast 1; a rift boss, a colossus and a place foe open no page', () => {
    const g = game();
    noteBeast(g, foe(g, 'boar', { elite }));
    noteBeast(g, foe(g, 'husk', { leader: true }));
    noteBeast(g, foe(g, 'hoarwisp', { half: true }));
    noteBeast(g, foe(g, 'gristlejaw', { elite }));
    expect(g.p.beasts).toEqual({ boar: 5, husk: 5, gristlejaw: 1 });
    noteBeast(g, g.spawnBoss(g.p.x, g.p.y, 20, 'Maw', '#000', '#fff'));
    const colossus = g.spawnBoss(g.p.x, g.p.y, 20, 'Colossus', '#000', '#fff');
    colossus.def = { ...colossus.def, id: 'wb_test' };
    noteBeast(g, colossus);
    noteBeast(g, g.spawnLoose(ROOTGRUBBER, 10, g.p.x, g.p.y));
    expect(g.p.beasts).toEqual({ boar: 5, husk: 5, gristlejaw: 1 });
  });

  it('rollCarried: no draw without carry, for a half, or under its minIlvl; 1% + 0.1% an elite since, 3% + 1% for a named beast; back to 0 when it falls', () => {
    const g = game();
    const plain = foe(g, 'toad', { elite, level: 30 });
    const def = stage('siltcoil', { carry: 'u_bramblecoat' });
    const m = foe(g, 'siltcoil', { elite, level: 19 });
    const draw = vi.spyOn(g.r, 'next');
    expect([plain, foe(g, 'siltcoil', { level: 30 }), foe(g, 'siltcoil', { elite, half: true }), foe(g, 'siltcoil', { elite, level: 18 })].map((x) => rollCarried(g, x))).toEqual([null, null, null, null]);
    expect(draw).not.toHaveBeenCalled();
    expect(g.p.beastDry).toBeUndefined();
    expect(carryChance(g.p, def.id)).toBeCloseTo(0.01);
    // a chunked realm has fewer elites: a dry one counts ten times as much there
    g.p.beastDry = { siltcoil: 10 };
    expect([carryChance(g.p, def.id), carryChance(g.p, def.id, true)]).toEqual([expect.closeTo(0.02), expect.closeTo(0.11)]);
    delete g.p.beastDry;
    draw.mockReturnValueOnce(0.999).mockReturnValueOnce(0.999);
    expect([rollCarried(g, m), rollCarried(g, m)]).toEqual([null, null]);
    expect(draw).toHaveBeenCalledTimes(2);
    expect([g.p.beastDry!.siltcoil, carryChance(g.p, 'siltcoil')]).toEqual([2, expect.closeTo(0.012)]);
    draw.mockReturnValueOnce(0.0119);
    const coat = rollCarried(g, m)!;
    expect(coat.name).toBe('Bramblecoat');
    // (another unique leaves the count alone)
    carriedFell(g, m, makeUnique(new RNG(1), UNIQUE.u_mournspike, 30));
    expect(g.p.beastDry!.siltcoil).toBe(2);
    carriedFell(g, m, coat);
    expect(g.p.beastDry!.siltcoil).toBe(0);
    stage('gristlejaw', { carry: 'u_old_wren' });
    expect(carryChance(g.p, 'gristlejaw')).toBeCloseTo(0.03);
    draw.mockReturnValueOnce(0.999);
    rollCarried(g, foe(g, 'gristlejaw', { elite }));
    expect(carryChance(g.p, 'gristlejaw')).toBeCloseTo(0.04);
    expect(carryChance(g.p, 'wolf')).toBe(0);
  });

  it('an old save with play data gets its marks once, and one line, and no word of what those kills left; one without gets nothing; a new game saves none of the three fields', () => {
    const old = newGame('T', 7);
    Object.assign(tele(old).p.kills, { wolf: 10, 'wolf*': 1, boar: 2, hoarwisp: 9, 'hoarwisp*': 1, 'gristlejaw*': 3, rift_boss: 1 });
    const g = new Game(migrate(JSON.parse(JSON.stringify(old))), 7);
    adoptBeasts(g);
    adoptBeasts(g);
    expect(g.p.beasts).toEqual({ wolf: 15, boar: 2, hoarwisp: 8, gristlejaw: 3 });
    expect(g.p.beastSeen).toBeUndefined();
    expect(g.chat.filter((c) => c.text.includes('keeping notes')).map((c) => c.text)).toEqual(['You find you have been keeping notes all along: 4 beasts.']);
    const fresh = game();
    adoptBeasts(fresh);
    for (const key of ['beasts', 'beastSeen', 'beastDry']) expect(fresh.s.player).not.toHaveProperty(key);
    expect(fresh.chat.some((c) => c.text.includes('keeping notes'))).toBe(false);
  });

  it('damaged fields are mended through migrate, unknown kinds and ids go, nothing is made; a save round-trip keeps all three', () => {
    const load = (fields: object) => {
      const s = newGame('T', 7);
      Object.assign(s.player, fields);
      return migrate(JSON.parse(JSON.stringify(s))).player;
    };
    const p = load({
      beasts: { wolf: 1e9, siltcoil: 3.7, boar: -1, toad: 'x', dragon: 5 },
      beastSeen: { wolf: { hide: 4, essence: 2, bogus: 1 }, siltcoil: { coil_skin: 'Wren Tallow', essence: 0 }, toad: { hide: 'Wren Tallow' }, boar: { hide: 1 }, dragon: { hide: 1 } },
      beastDry: { siltcoil: 5000, wolf: 'a', dragon: 1 },
    });
    expect(p.beasts).toEqual({ wolf: 100, siltcoil: 3 });
    expect(p.beastSeen).toEqual({ wolf: { hide: 4 }, siltcoil: { essence: 0 } }); // (a name was only what somebody told)
    expect(p.beastDry).toEqual({ siltcoil: 1000 });
    const broken = load({ beasts: 4, beastSeen: [1], beastDry: 'no' });
    for (const q of [broken, load({})]) for (const key of ['beasts', 'beastSeen', 'beastDry']) expect(q).not.toHaveProperty(key);
    const kept = { beasts: { wolf: 30 }, beastSeen: { wolf: { hide: 0 } }, beastDry: { wolf: 2 } };
    expect(load(kept)).toMatchObject(kept);
  });

  it('the line under a hovered foe: its rank, and from Seasoned the player\'s own best count, an elite\'s from the elites\'', () => {
    const g = game();
    g.p.beasts = { wolf: 1 };
    g.p.felled = { wolf: [97, 700], 'wolf*': [6, 90] };
    g.p.spoils = { wolf: { sword: [60, 60, 2], essence: [3, 3, 9], hide: [41, 58, 1] }, 'wolf*': { hide: [6, 12, 1] } };
    expect(beastBadge(g, foe(g, 'boar'))).toBe('Not in your notes yet');
    expect(beastBadge(g, foe(g, 'lampmoth'))).toBe(MONSTER.lampmoth.lore);
    expect(beastBadge(g, foe(g, 'wolf'))).toBe('Grey Wolf lore · Acquainted · 1/15');
    g.p.beasts.wolf = 60;
    expect(beastBadge(g, foe(g, 'wolf'))).toBe(`Grey Wolf lore · Seasoned · 60/100 · ${MAT.hide.name}, 41 of 97`);
    expect(beastBadge(g, foe(g, 'wolf', { elite }))).toBe(`Grey Wolf lore · Seasoned · 60/100 · ${MAT.hide.name}, 6 of 6`);
    g.p.beasts.wolf = BEAST_AT.quick[4];
    expect(beastBadge(g, foe(g, 'wolf'))).toBe(`Grey Wolf lore · Steeped · ${MAT.hide.name}, 41 of 97`);
    // nothing has fallen yet: nothing is said
    g.p.spoils = {};
    expect(beastBadge(g, foe(g, 'wolf'))).toBe('Grey Wolf lore · Steeped');
    expect(beastBadge(g, g.spawnBoss(g.p.x, g.p.y, 20, 'Maw', '#000', '#fff'))).toBe('');
  });
});
