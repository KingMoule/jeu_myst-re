import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { migrate, newGame } from '../src/game/save';
import { MAT, NODE_DEFS } from '../src/data/items';
import { RECIPE } from '../src/data/recipes';
import { SEASONS, SEASON_HP_MUL } from '../src/data/seasons';
import { countMat } from '../src/game/inventory';
import { SEASON_LEN, currentSeason, ensureSeason, seasonAt, seasonDef, seasonIndex, seasonMods, seasonalGather, seasonalMonster } from '../src/game/seasons';
import { ensureChronicle } from '../src/game/chronicle';

function chatLog(g: Game) {
  const said: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (c: { from: string; text: string; kind: string }) => said.push(c));
  return said;
}

/** A lived-in realm with the clock set `lead` seconds before the start of season `idx`. */
function realmBefore(idx: number, lead = 5): Game {
  const g = new Game(newGame('Tester', 4242), 4242);
  g.sim.catchUp(3 * 3600, { step: 600 });
  g.s.time = idx * SEASON_LEN - lead;
  ensureSeason(g.s).idx = idx - 1;
  return g;
}

describe('season schedule', () => {
  it('is a pure, deterministic rotation of world time', () => {
    expect(seasonIndex(0)).toBe(0);
    expect(seasonIndex(SEASON_LEN - 1)).toBe(0);
    expect(seasonIndex(SEASON_LEN)).toBe(1);
    for (let i = 0; i < 12; i++) {
      const s = seasonAt(i * SEASON_LEN + 123);
      expect(s.def).toBe(SEASONS[i % SEASONS.length]);
      expect(s.end - s.start).toBe(SEASON_LEN);
      expect(seasonAt(i * SEASON_LEN + 123).def.id).toBe(s.def.id);
    }
    // ids, materials and recipes are wired up
    expect(new Set(SEASONS.map((s) => s.id)).size).toBe(SEASONS.length);
    expect(new Set(SEASONS.map((s) => s.skill)).size).toBe(SEASONS.length);
    for (const s of SEASONS) {
      expect(MAT[s.mat], s.mat).toBeTruthy();
      for (const d of s.demand) expect(MAT[d], d).toBeTruthy();
      expect(Object.values(RECIPE).some((r) => r.inputs.some((i) => i.id === s.mat)), s.mat).toBe(true);
      expect(seasonMods(s).join(' ')).not.toMatch(/undefined|NaN/);
    }
    for (const id of ['brew_sn_sap', 'brew_sn_kiln', 'brew_sn_mist', 'brew_sn_frost']) expect(MAT[RECIPE[id].outMat!.id].buff).toBeTruthy();
  });
});

describe('season modifiers', () => {
  it('boost the season skill for the player and adventurers, and only that skill', () => {
    const g = new Game(newGame('Tester', 7), 7);
    g.s.time = 2 * SEASON_LEN + 10; // the third season
    const def = currentSeason(g).def;
    const yields = NODE_DEFS.find((n) => n.skill === def.skill)!.yields;
    const other = NODE_DEFS.find((n) => n.skill !== def.skill)!;
    expect(seasonalGather(g, 'player', other.skill, other.yields, 50)).toEqual({ extra: 0, finds: 0 });
    let extra = 0;
    let finds = 0;
    for (let i = 0; i < 400; i++) {
      const r = seasonalGather(g, 'player', def.skill, yields, 1);
      extra += r.extra;
      finds += r.finds;
    }
    expect(extra).toBeGreaterThan(400 * def.yieldBonus * 0.6);
    expect(finds).toBeGreaterThan(0);
    expect(countMat(g.p.inv, def.mat) + (g.s.market.mailbox.mats[def.mat] ?? 0)).toBe(finds);
    const a = g.s.agents[0];
    const before = a.bag[def.mat] ?? 0;
    const r = seasonalGather(g, a, def.skill, yields, 2000);
    expect(r.finds).toBeGreaterThan(0);
    expect(a.bag[def.mat]).toBe(before + r.finds);
  });

  it('makes the restless family tougher and richer', () => {
    const g = new Game(newGame('Tester', 9), 9);
    for (let i = 0; i < SEASONS.length; i++) {
      g.s.time = i * SEASON_LEN + 5;
      const fam = currentSeason(g).def.family;
      const sp = g.world.spawners.find((s) => s.def.shape === fam);
      if (!sp) continue;
      const m = g.spawnMonster(sp.idx);
      if (m.elite) continue;
      expect(m.name.startsWith('Restless ')).toBe(true);
      // compare with an unaffected spawn of the same camp (outside its season)
      g.s.time = ((i + 1) % SEASONS.length) * SEASON_LEN + 5;
      const n = g.spawnMonster(sp.idx);
      if (n.elite) continue;
      expect(n.name.startsWith('Restless')).toBe(false);
      expect(m.maxHp).toBeGreaterThan(n.maxHp * (SEASON_HP_MUL - 0.1));
      expect(m.xp).toBeGreaterThan(n.xp);
      seasonalMonster(g, n); // idempotence is not needed, but no crash on re-entry
    }
  });
});

describe('season turns', () => {
  it('announces live, adventurers react in chat, beliefs shift and the Chronicle prints it', () => {
    const g = realmBefore(1);
    const said = chatLog(g);
    const def = seasonDef(1);
    const dem = def.demand[0];
    const avgBefore = g.s.agents.reduce((s, a) => s + a.beliefs[dem], 0);
    const issues0 = ensureChronicle(g.s).no;
    for (let i = 0; i < 40; i++) g.update(0.5);
    expect(ensureSeason(g.s).idx).toBe(1);
    expect(said.some((c) => c.kind === 'event' && c.text.includes(def.name))).toBe(true);
    const names = new Set(g.s.agents.map((a) => a.name));
    const lines = said.filter((c) => names.has(c.from) && def.lines.some((l) => c.text.startsWith(l.slice(0, 8)) || c.text.includes(def.name) || c.text.includes(MAT[def.mat].name)));
    expect(lines.length).toBeGreaterThan(0);
    const avgAfter = g.s.agents.reduce((s, a) => s + a.beliefs[dem], 0);
    expect(avgAfter).toBeGreaterThan(avgBefore);
    const c = ensureChronicle(g.s);
    expect(c.no).toBeGreaterThan(issues0);
    expect(c.issues.some((i) => i.headline.includes(def.name) && !i.away)).toBe(true);
    // announced only once
    const n = said.filter((c) => c.kind === 'event' && c.text.includes(def.name)).length;
    for (let i = 0; i < 10; i++) g.update(0.5);
    expect(said.filter((c) => c.kind === 'event' && c.text.includes(def.name)).length).toBe(n);
  });

  it('adventurers favour the boosted harvest', () => {
    const g = new Game(newGame('Tester', 11), 11);
    g.s.time = 1 * SEASON_LEN + 10;
    const def = currentSeason(g).def;
    const yields = new Set(NODE_DEFS.filter((n) => n.skill === def.skill).map((n) => n.yields));
    const sum = () => g.s.agents.reduce((s, a) => s + [...yields].reduce((t, y) => t + (a.bag[y] ?? 0), 0) + (a.bag[def.mat] ?? 0), 0);
    const before = sum();
    g.sim.catchUp(6 * 3600, { step: 600 });
    expect(sum()).toBeGreaterThan(before);
    expect(g.s.agents.some((a) => (a.bag[def.mat] ?? 0) > 0) || g.s.market.history[def.mat]?.length > 0).toBe(true);
  });

  it('catch-up crosses several seasons quietly, then tells the player once', () => {
    const g = realmBefore(1, 600);
    const said = chatLog(g);
    const c0 = ensureChronicle(g.s).no;
    g.sim.catchUp(3600, { step: 600 });
    // the first turn is printed in the Chronicle (as an 'away' edition)
    expect(ensureChronicle(g.s).issues.some((i) => i.away && i.headline.includes(seasonDef(1).name))).toBe(true);
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    g.sim.catchUp(2 * 86400, { maxSeconds: 2 * 86400, step: 1800 });
    const idx = seasonIndex(g.now);
    expect(idx).toBeGreaterThanOrEqual(2);
    expect(ensureSeason(g.s).idx).toBe(idx);
    expect(ensureSeason(g.s).turns).toBe(idx);
    expect(ensureChronicle(g.s).no).toBeGreaterThan(c0);
    expect(said.filter((c) => c.kind === 'event').length).toBe(0);
    for (const a of g.s.agents) for (const v of Object.values(a.beliefs)) expect(Number.isFinite(v) && v > 0).toBe(true);
    g.update(0.5);
    const away = said.filter((c) => c.text.includes('While you were away, the season turned'));
    expect(away.length).toBe(1);
    expect(away[0].text).toContain(seasonDef(idx).name);
    g.update(0.5);
    expect(said.filter((c) => c.text.includes('While you were away, the season turned')).length).toBe(1);
  });
});

describe('season save', () => {
  it('round-trips and old saves without the field start tracking without an announcement', () => {
    const g = realmBefore(2, 5);
    for (let i = 0; i < 20; i++) g.update(0.5);
    const json = JSON.parse(JSON.stringify(g.s));
    const back = migrate(json);
    expect(back.season).toEqual(g.s.season);
    // an older save (no season field) loaded mid-season: no spurious turn
    const old = JSON.parse(JSON.stringify(g.s));
    delete old.season;
    const g2 = new Game(migrate(old), 4242);
    const said = chatLog(g2);
    for (let i = 0; i < 10; i++) g2.update(0.5);
    expect(g2.s.season?.idx).toBe(seasonIndex(g2.now));
    expect(said.filter((c) => c.text.includes('season turn')).length).toBe(0);
  });
});
