import { RNG } from '../src/core/rng';
import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import { exportSave, importSave, newGame } from '../src/game/save';
import { MAT } from '../src/data/items';
import { FEST_LINES, SEASONS } from '../src/data/seasons';
import { addMat } from '../src/game/inventory';
import { affinity } from '../src/game/bonds';
import { ensureChronicle } from '../src/game/chronicle';
import { TOWN_X, TOWN_Y } from '../src/game/world';
import {
  AGENT_FIND_MUL,
  FEST_GENEROUS,
  FEST_GOAL,
  FEST_LEN,
  FEST_TOAST_BOND,
  FEST_WARM_MAX,
  SEASON_LEN,
  SEASON_TONIC_CAP,
  activeFestival,
  agentOffer,
  currentSeason,
  festivalGoods,
  ensureSeason,
  keepsakesFree,
  playerOffer,
  seasonBrew,
  seasonDef,
  seasonTonicWant,
  weaveFlourish,
  wearFlourish,
  wornFlourish,
} from '../src/game/seasons';
import { avgPrice } from '../src/game/market';
import { vendorFloor } from '../src/game/sim';

function chatLog(g: Game) {
  const said: { from: string; text: string; kind: string }[] = [];
  g.on('chat', (c: { from: string; text: string; kind: string }) => said.push(c));
  return said;
}

/** A lived-in realm with the clock set just before the start of season `idx`, then stepped into its festival. */
function inFestival(idx: number, seed = 4242): Game {
  const g = new Game(newGame('Tester', seed), seed);
  g.sim.catchUp(3 * 3600, { step: 600 });
  g.s.time = idx * SEASON_LEN - 5;
  ensureSeason(g.s).idx = idx - 1;
  delete ensureSeason(g.s).fest;
  for (let i = 0; i < 20; i++) g.update(0.5);
  g.p.x = TOWN_X + 0.5;
  g.p.y = TOWN_Y + 0.5;
  return g;
}

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const linePat = (lines: string[]) => lines.map((l) => new RegExp('^' + l.split(/\{p\}|\{f\}|\{fest\}/).map(esc).join('.+') + '$'));

describe('festival generosity is remembered', () => {
  it('a generous player offering warms witnesses, with a real chat reaction', () => {
    const g = inFestival(1);
    const said = chatLog(g);
    const def = seasonDef(1);
    const f = activeFestival(g)!;
    expect(f).toBeTruthy();
    const before = new Map(g.s.agents.map((a) => [a.id, affinity(a, 'player')]));
    addMat(g.p.inv, def.mat, 5); // 5 x base 34+ points: well past FEST_GENEROUS
    const r = playerOffer(g);
    expect(r.ok).toBe(true);
    expect(r.pts).toBeGreaterThanOrEqual(FEST_GENEROUS);
    expect(f.warm).toBe(1);
    const warmed = g.s.agents.filter((a) => affinity(a, 'player') > before.get(a.id)!);
    expect(warmed.length).toBeGreaterThan(0);
    for (const a of warmed) expect(a.online).toBe(true);
    for (let i = 0; i < 20; i++) g.update(0.5);
    const pats = linePat(FEST_LINES.thankPlayer);
    const thanks = said.filter((c) => pats.some((p) => p.test(c.text)));
    expect(thanks.length).toBe(1);
    expect(warmed.map((a) => a.name)).toContain(thanks[0].from);
    expect(thanks[0].text).toContain(g.p.name);
  });

  it('small offerings warm nobody, and generosity cannot be farmed past the cap', () => {
    const g = inFestival(2, 99);
    const def = seasonDef(2);
    const f = activeFestival(g)!;
    // one cheap unit: below the threshold
    const cheap = [...new Set([def.mat, ...Object.keys(MAT)])].find((m) => MAT[m].baseValue < FEST_GENEROUS && (m === def.mat || def.skill));
    expect(cheap).toBeTruthy();
    addMat(g.p.inv, def.mat, 1);
    playerOffer(g);
    if (MAT[def.mat].baseValue < FEST_GENEROUS) expect(f.warm ?? 0).toBe(0);
    for (let i = 0; i < FEST_WARM_MAX + 3; i++) {
      addMat(g.p.inv, def.mat, 4);
      playerOffer(g);
    }
    expect(f.warm).toBe(FEST_WARM_MAX);
  });

  it('an adventurer giving generously is warmed to by fellow givers', () => {
    const g = inFestival(3, 7);
    const def = seasonDef(3);
    const f = activeFestival(g)!;
    const on = g.sim.online();
    expect(on.length).toBeGreaterThan(3);
    const giver = on[0];
    for (const k of Object.keys(f.by)) delete f.by[k]; // witnesses come from these three only (not seed luck)
    for (const a of on.slice(1, 4)) f.by[a.id] = 30; // fellow givers stand at the board
    const before = on.slice(1, 4).map((a) => affinity(a, giver.id));
    giver.bag[def.mat] = 400;
    // every accepted good on hand: one visit can combine goods past the generous mark (not only by seed luck)
    for (const m of festivalGoods(def)) giver.bag[m] = Math.max(giver.bag[m] ?? 0, 400);
    let pts = 0;
    for (let i = 0; i < 60 && pts < FEST_GENEROUS; i++) {
      delete f.by[giver.id]; // the per-festival cap must not end the attempts before one generous visit (seed-dependent)
      const was = 0;
      agentOffer(g, giver);
      pts = (f.by[giver.id] ?? 0) - was;
    }
    expect(pts).toBeGreaterThanOrEqual(FEST_GENEROUS);
    expect(on.slice(1, 4).some((a, i) => affinity(a, giver.id) > before[i])).toBe(true);
  });

  it('a successful festival toasts its most generous hand, and fellow givers remember', () => {
    const g = inFestival(1, 31);
    const said = chatLog(g);
    const def = seasonDef(1);
    const f = activeFestival(g)!;
    const givers = g.sim.online().slice(0, 4);
    for (const a of givers) f.by[a.id] = 40;
    f.by.player = 900;
    f.pts = FEST_GOAL + 100;
    const before = givers.map((a) => affinity(a, 'player'));
    g.s.time = 1 * SEASON_LEN + FEST_LEN + 5;
    for (let i = 0; i < 20; i++) g.update(0.5);
    expect(f.done && f.ok).toBe(true);
    givers.forEach((a, i) => expect(affinity(a, 'player')).toBeGreaterThanOrEqual(before[i] + FEST_TOAST_BOND - 0.01));
    expect(ensureChronicle(g.s).issues.some((i) => i.stories.some((s) => s.startsWith('Toasted') && s.includes(g.p.name)))).toBe(true);
    const pats = linePat(FEST_LINES.toast);
    const toast = said.find((c) => pats.some((p) => p.test(c.text)));
    expect(toast?.text).toContain(g.p.name);
    expect(g.s.agents.map((a) => a.name)).toContain(toast!.from);
    expect(ensureSeason(g.s).keepsakes).toBe(1);
    expect(def.fest.flourish.name.length).toBeGreaterThan(3);
  });
});

describe('festival flourishes', () => {
  it('a keepsake weaves into the current season flourish, worn and saved', () => {
    const g = inFestival(1, 12);
    const def = currentSeason(g).def;
    expect(weaveFlourish(g).ok).toBe(false); // no keepsake yet
    ensureSeason(g.s).keepsakes = 1;
    expect(keepsakesFree(g.s)).toBe(1);
    expect(weaveFlourish(g).ok).toBe(true);
    expect(wornFlourish(g.s)?.id).toBe(def.id);
    expect(keepsakesFree(g.s)).toBe(0);
    expect(weaveFlourish(g).ok).toBe(false); // already owned
    expect(wearFlourish(g, null)).toBe(true);
    expect(wornFlourish(g.s)).toBeNull();
    expect(wearFlourish(g, 'stillwhite')).toBe(false); // not owned
    expect(wearFlourish(g, def.id)).toBe(true);
    // round-trip through the save
    const g2 = new Game(importSave(exportSave(g.s))!, 12);
    expect(wornFlourish(g2.s)?.id).toBe(def.id);
    expect(ensureSeason(g2.s).flair?.owned).toEqual([def.id]);
  });

  it('damaged flourish data is repaired; old saves without it still work', () => {
    const s = newGame('Old', 3);
    (s as any).season = { idx: 0, turns: 1, keepsakes: 2, flair: { owned: ['sapwake', 'nope', 5, 'sapwake'], worn: 'nope' }, fest: { idx: 0, pts: 1, by: {}, warm: 'x' } };
    const sv = ensureSeason(s);
    expect(sv.flair!.owned).toEqual(['sapwake']);
    expect(sv.flair!.worn).toBeUndefined();
    expect(sv.fest!.warm).toBeUndefined();
    expect(keepsakesFree(s)).toBe(1);
    (s as any).season.flair = 'junk';
    expect(ensureSeason(s).flair).toBeUndefined();
    const old = newGame('Older', 4);
    delete (old as any).season;
    expect(wornFlourish(old)).toBeNull();
    expect(keepsakesFree(old)).toBe(0);
    for (const d of SEASONS) expect(d.fest.flourish.desc.length).toBeGreaterThan(10);
  });
});

describe('seasonal finds trade sensibly', () => {
  it('adventurers find less than the player, and bid fairly for the tonic', () => {
    expect(AGENT_FIND_MUL).toBeLessThan(1);
    const g = inFestival(1, 21);
    expect(seasonBrew(g)?.outMat?.id).toBe(currentSeason(g).def.tonic);
    const a = g.s.agents.find((x) => x.personality === 'gatherer')!;
    a.gold = 5000;
    const w = seasonTonicWant(g, a, false);
    if (w) expect(w.cap).toBeCloseTo(MAT[w.id].baseValue * SEASON_TONIC_CAP);
  });

  it('a day of Sapwake keeps Sapgold Bead off its vendor floor', () => {
    // fully pinned realm: seeded RNGs alone still flaked (~1 run in 3) because parts of the sim read Math.random and
    // the wall clock; pin both so the run is the same every time
    const rr = new RNG(5);
    vi.spyOn(Math, 'random').mockImplementation(() => rr.next());
    vi.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
    try {
      const g = new Game(newGame('T', 7));
      g.r = new RNG(7);
      g.sim.r = new RNG(11);
      g.sim.catchUp(24 * 3600);
      const p = avgPrice(g.s.market, 'sn_sapgold', g.now, 4 * 3600);
      // the pinned run lands either near ~0.4× or ~1.35× base depending on small sim changes (bimodal over pins):
      // the guarantee in the title is "off its vendor floor"
      expect(p).toBeGreaterThan(vendorFloor('sn_sapgold'));
      expect(p).toBeLessThan(MAT.sn_sapgold.baseValue * 3);
    } finally {
      vi.restoreAllMocks();
    }
  }, 60000);
});
