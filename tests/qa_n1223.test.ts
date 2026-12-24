// QA of the solo game after v0.224 to v0.227: a newcomer's first quarter of an hour through the first goals, the hunter's notes
// (old and damaged saves, a kill shared with a party, an absence), works left half fitted, the stored rows of what adventurers
// remember, and Old Rootgrubber's one reward across a reload. The wall clock is pinned: nothing here depends on the day or load.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beastAt, ELITE_MARKS } from '../src/data/beastlore';
import { MATERIALS } from '../src/data/items';
import { MONSTER } from '../src/data/monsters';
import { OUTPOST_ID } from '../src/data/outpost';
import { ROOTGRUBBER_GOLD } from '../src/data/places';
import { WORK, fitTotal, workTotal } from '../src/data/works';
import { article } from '../src/game/wiki';
import { applyElite } from '../src/game/elites';
import { Game, type Monster } from '../src/game/game';
import { lookPrice } from '../src/game/playerops';
import { addMat, countMat } from '../src/game/inventory';
import { ensureOutpost } from '../src/game/outpost';
import { ensureRuins } from '../src/game/ruins';
import { ensureSeason } from '../src/game/seasons';
import { placeFound, placeSite, rootgrubber, usePlace } from '../src/game/places';
import { exportSave, importSave, loadGame, migrate, newGame, saveGame, saveJson, setSaveStorage, storedJson } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { coursesDone, deliverBlocks, deliverFittings, fitOn, laidOn } from '../src/game/works';

const SEED = 1223;
const KIND = 'moss_slime';
const MILL = 'wk_greenwood_millrace';
let kept: Map<string, string>;
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_798_000_000_000);
  kept = new Map();
  setSaveStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) });
});
afterEach(() => {
  setSaveStorage(null);
  vi.restoreAllMocks();
});

const fresh = (seed = SEED) => new Game(newGame('Wren', seed), seed);
/** The page closed and opened again: through the storage, as the browser does it. */
function reload(g: Game): Game {
  expect(saveGame(g.s)).toBe(true);
  return new Game(loadGame()!, SEED);
}
const damaged = (g: Game, hurt: (raw: any) => void): Game => {
  const raw = JSON.parse(storedJson(g.s));
  hurt(raw);
  return new Game(migrate(raw), SEED);
};
const away = (g: Game, seconds: number) => {
  g.sim.catchUp(seconds, { maxSeconds: seconds, step: 600 });
  g.update(0.05);
};
/** A beast of `kind` beside the player, struck down: `by` is the killing blow's, `mine` the share of its health the player dealt. */
function fell(g: Game, kind: string, by = 'player', mine = 1, elite = false): Monster {
  const m = g.spawnLoose(MONSTER[kind], 3, g.p.x + 1, g.p.y);
  if (elite) applyElite(m, ['swift'], 'the Swift');
  if (mine) m.contrib.set('player', m.maxHp * mine);
  m.hp = 1;
  g.hitMonster(m, 1e6, by);
  expect(m.dead).toBe(true);
  return m;
}

describe('a newcomer', () => {
  it('walks through the first goals by clicking alone, within a quarter of an hour, and a reload halfway forgets nothing', () => {
    let g = fresh();
    away(g, 6 * 3600); // (as main.ts: the realm existed before they arrived)
    const steps: string[] = [];
    let secs = 0;
    const until = (what: string, max: number, done: () => boolean, tick: () => void = () => {}) => {
      for (let t = 0; !done(); t += 0.1) {
        if (t > max) throw new Error(`${what}: not done in ${max} s (at ${g.p.x.toFixed(1)},${g.p.y.toFixed(1)}, done ${g.p.goalsDone})`);
        if (Math.round(t * 10) % 10 === 0) tick();
        g.update(0.1);
        secs += 0.1;
      }
      steps.push(`${what} ${Math.round(secs)}`);
    };
    const nearest = <T extends { x: number; y: number }>(l: T[]) => l.sort((a, b) => Math.hypot(a.x - g.p.x, a.y - g.p.y) - Math.hypot(b.x - g.p.x, b.y - g.p.y))[0];
    const did = (id: string) => g.p.goalsDone.includes(id);
    const harvest = (id: string) => () => {
      if (g.action) return;
      const n = nearest(g.world.nodes.filter((n) => n.def.id === id && n.respawnAt <= g.now));
      g.clickWorld(n.x + 0.5, n.y + 0.5);
    };
    const goTo = (id: 'market' | 'hearth' | 'workbench' | 'vendor') => {
      const st = g.world.station(id);
      until(`walk to ${id}`, 90, () => g.nearStation(id, 2.5), () => {
        if (!g.path.length) g.walkTo(st.x, st.y);
      });
    };
    const fish = g.world.nodes.find((n) => n.def.yields === 'fish_minnow')!.def.id;
    const pine = g.world.nodes.find((n) => n.def.yields === 'log_pine')!.def.id;

    until('chop', 180, () => did('chop'), harvest(pine));
    until('slime', 240, () => did('slime'), () => {
      if (g.p.hp < g.stats.maxHp * 0.5) g.quickEat();
      if (g.action) return;
      const m = nearest(g.monsters.filter((m) => !m.dead && !m.boss && !m.elite && m.level <= 2));
      if (m) g.clickWorld(m.x, m.y - 0.3 * m.size);
    });
    goTo('market');
    expect(did('post')).toBe(false);
    lookPrice(g, 'log_pine');
    until('post', 5, () => did('post'));
    expect(g.p.stats.deaths).toBe(0);
    // the notes were opened by the first kills, and say no more than what happened
    const marks = Object.values(g.p.beasts ?? {}).reduce((a, b) => a + b, 0);
    expect(marks).toBe(g.p.stats.kills);
    const before = { goals: [...g.p.goalsDone], gold: g.p.gold, inv: JSON.stringify(g.p.inv), beasts: JSON.stringify(g.p.beasts) };
    g = reload(g);
    expect({ goals: g.p.goalsDone, gold: g.p.gold, inv: JSON.stringify(g.p.inv), beasts: JSON.stringify(g.p.beasts) }).toEqual(before);

    until('fish', 300, () => did('fish') && countMat(g.p.inv, 'fish_minnow') >= 11, harvest(fish));
    goTo('hearth');
    until('cook', 60, () => did('cook'), () => void (g.action || g.craftStart('cook_1', 20)));
    goTo('vendor');
    g.sellToVendor(g.p.inv.findIndex((e) => e?.kind === 'mat' && e.id === 'log_pine'));
    until('sell', 5, () => did('sell'));
    until('logs', 120, () => countMat(g.p.inv, 'log_pine') >= 6, harvest(pine));
    goTo('workbench');
    until('plank', 40, () => did('plank'), () => void (g.action || g.craftStart('plank_1', 3)));
    expect(secs, steps.join(', ')).toBeLessThan(900);
    expect(new Set(g.p.goalsDone).size).toBe(g.p.goalsDone.length);
  }, 30_000);
});

describe('the hunter\'s notes', () => {
  it('an older save is credited once; an absence and a reload change no page', () => {
    const g = fresh();
    for (let i = 0; i < 12; i++) fell(g, KIND);
    const old = damaged(g, (raw) => ['beasts', 'beastSeen', 'beastDry'].forEach((k) => delete raw.player[k]));
    expect(old.p.beasts).toEqual({ [KIND]: 12 });
    fell(old, KIND);
    const pages = JSON.stringify([old.p.beasts, old.p.beastSeen, old.p.beastDry]);
    const back = reload(old);
    away(back, 86_400);
    expect(JSON.stringify([back.p.beasts, back.p.beastSeen, back.p.beastDry])).toBe(pages);
    expect(back.chat.some((c) => c.text.includes('keeping notes all along'))).toBe(false);
  });

  it('damaged notes load, a page still opens, and the next kill counts from there', () => {
    const g = fresh();
    fell(g, KIND);
    for (const bad of [null, [], 'x', 7, { [KIND]: 'a lot' }, { [KIND]: -4 }, { [KIND]: null, nothing: 3 }, { [KIND]: 1e300 }]) {
      const h = damaged(g, (raw) => (raw.player.beasts = raw.player.beastSeen = raw.player.beastDry = bad));
      const had = h.p.beasts?.[KIND] ?? 0;
      fell(h, KIND);
      const at = beastAt(MONSTER[KIND]);
      expect(h.p.beasts![KIND], JSON.stringify(bad)).toBe(Math.min(at[at.length - 1], had + 1));
      expect(article(h, `beast.${KIND}`)).toBeTruthy();
      expect(() => migrate(JSON.parse(storedJson(h.s)))).not.toThrow();
    }
  });

  it('a kill shared with a companion is written down exactly when it is paid', () => {
    const g = fresh();
    const mate = g.s.agents[0].id;
    fell(g, KIND, mate, 0.1);
    expect(g.p.beasts?.[KIND] ?? 0).toBe(g.p.stats.kills);
    expect(g.p.stats.kills).toBe(0);
    fell(g, KIND, mate, 0.5);
    fell(g, KIND, 'player', 0.1);
    expect(g.p.stats.kills).toBe(2);
    expect(g.p.beasts).toEqual({ [KIND]: 2 });
    fell(g, KIND, mate, 0.5, true);
    expect(g.p.beasts).toEqual({ [KIND]: 2 + ELITE_MARKS });
  });
});

describe('works with fittings', () => {
  it('left half given, reloaded, given the rest: nothing is taken twice or lost; an absence never undoes or overfills it', () => {
    const def = WORK[MILL];
    let g = fresh();
    const atYard = () => {
      const st = g.world.station('yard');
      [g.p.x, g.p.y, g.path] = [st.x + 0.5, st.y + 0.5, []];
    };
    atYard();
    const plank = def.fitting!.mat;
    const [need, fits] = [def.courses[0], def.fitting!.courses[0]];
    addMat(g.p.inv, def.block, need + 3);
    addMat(g.p.inv, plank, fits + 3);
    expect(deliverFittings(g, MILL, fits - 2)).toBe(fits - 2);
    expect(deliverBlocks(g, MILL, need)).toBe(need);
    expect(coursesDone(g.s, MILL)).toBe(0);
    // away from the Yard: nothing is taken
    [g.p.x, g.p.y] = [g.p.x + 40, g.p.y];
    expect(deliverFittings(g, MILL, 5)).toBe(0);
    expect(countMat(g.p.inv, plank)).toBe(5);
    g = reload(g);
    expect([laidOn(g.s, MILL), fitOn(g.s, MILL), countMat(g.p.inv, plank), countMat(g.p.inv, def.block)]).toEqual([need, fits - 2, 5, 3]);
    const mid = JSON.parse(storedJson(g.s)); // (the other life: gone for days with the course open)
    atYard();
    expect(deliverFittings(g, MILL, 2)).toBe(2);
    expect(coursesDone(g.s, MILL)).toBe(1);
    g = reload(g);
    expect(coursesDone(g.s, MILL)).toBe(1);
    // days away, with the course open and with it done
    for (const h of [g, new Game(migrate(mid), SEED)]) {
      const [l, f] = [laidOn(h.s, MILL), fitOn(h.s, MILL)];
      away(h, 3 * 86_400);
      expect(laidOn(h.s, MILL)).toBeGreaterThanOrEqual(l);
      expect(fitOn(h.s, MILL)).toBeGreaterThanOrEqual(f);
      expect(laidOn(h.s, MILL)).toBeLessThanOrEqual(workTotal(def));
      expect(fitOn(h.s, MILL)).toBeLessThanOrEqual(fitTotal(def));
      expect(countMat(h.p.inv, plank)).toBe(h === g ? 3 : 5);
      const text = storedJson(h.s);
      expect(storedJson(migrate(JSON.parse(text))) === text).toBe(true);
    }
  }, 30_000);
});

describe('what adventurers remember', () => {
  const minds = (s: GameState) => JSON.stringify(s.agents.map((a) => [a.id, a.beliefs, a.vend, a.spec]));
  it('a realm two days old: save, load, save is the same text; the stored save and the export give the same realm', () => {
    const g = fresh();
    away(g, 2 * 86_400);
    expect(g.s.agents.some((a) => a.vend) && g.s.agents.some((a) => a.spec)).toBe(true);
    const text = storedJson(g.s);
    saveGame(g.s);
    const s = loadGame()!;
    expect(storedJson(s) === text).toBe(true); // (=== on purpose: a diff of a whole save tells nobody anything)
    const out = exportSave(g.s);
    const t = importSave(out);
    expect(exportSave(t) === out).toBe(true);
    // prices are kept to three figures, everything else whole; both ways of keeping a save agree
    expect(minds(s) === minds(t)).toBe(true);
    expect(JSON.stringify(s.agents.map((a) => [a.vend, a.spec])) === JSON.stringify(g.s.agents.map((a) => [a.vend, a.spec]))).toBe(true);
    // and the realm goes on from both alike
    const [a, b] = [new Game(s, SEED), new Game(t, SEED)];
    away(a, 7200);
    away(b, 7200);
    expect(saveJson(a.s) === saveJson(b.s)).toBe(true);
  }, 30_000);

  it('short, long or broken rows for every adventurer: each belief is a price again, and the realm runs on for hours', () => {
    const g = fresh();
    away(g, 86_400);
    const text = storedJson(g.s);
    const cut = (r: any, by: number) => (typeof r === 'string' || Array.isArray(r) ? r.slice(0, by) : r);
    const hurts: Record<string, (rows: any[]) => unknown> = {
      'half of each row': (rows) => rows.map((r) => cut(r, r?.length >> 1)),
      'each row one short': (rows) => rows.map((r) => cut(r, -1)),
      'each row longer': (rows) => rows.map((r) => (typeof r === 'string' ? r + r : Array.isArray(r) ? [...r, ...r] : r)),
      'rows missing': (rows) => rows.slice(0, 1),
      'rows in the wrong places': (rows) => [...rows].reverse(),
      nothing: () => null,
    };
    for (const [what, hurt] of Object.entries(hurts)) {
      const raw = JSON.parse(text);
      expect(raw.agents.every((a: any) => Array.isArray(a.memRows))).toBe(true);
      for (const a of raw.agents) a.memRows = hurt(a.memRows);
      const h = new Game(migrate(raw), SEED);
      expect(h.s.agents.length).toBe(g.s.agents.length);
      away(h, 4 * 3600);
      for (const a of h.s.agents) {
        expect(MATERIALS.every((m) => a.beliefs[m.id] > 0 && Number.isFinite(a.beliefs[m.id])), `${what}: ${a.id}`).toBe(true);
        expect([a.gold, ...(a.vend ? [a.vend.t, ...Object.values(a.vend.l)] : []), ...(a.spec ? [a.spec.f, a.spec.g, a.spec.d] : [])].every(Number.isFinite), `${what}: ${a.id}`).toBe(true);
      }
      const again = storedJson(h.s);
      expect(storedJson(migrate(JSON.parse(again))) === again, what).toBe(true);
    }
  }, 30_000);
});

describe('Old Rootgrubber', () => {
  function hunt(g: Game): Monster | null {
    const den = placeSite(g, 'gw_den')!;
    const at = g.world.approachTile(den.x, den.y, g.p.x, g.p.y)!;
    [g.p.x, g.p.y, g.path, g.action] = [at[0] + 0.5, at[1] + 0.5, [], null];
    g.p.xp.combat = 9000;
    g.recalc();
    usePlace(g, den);
    const m = rootgrubber(g);
    if (m) {
      m.hp = 1;
      g.hitMonster(m, 1e6, 'player');
    }
    return m;
  }
  const gather = (g: Game) => {
    for (const l of [...g.loot]) {
      [g.p.x, g.p.y] = [l.x, l.y];
      g.update(0.05);
    }
  };
  it('pays once: not again the same day, after a reload, after a day away', () => {
    let g = fresh();
    expect(hunt(g)).toBeTruthy();
    expect(g.loot.filter((l) => l.gold === ROOTGRUBBER_GOLD)).toHaveLength(1);
    gather(g);
    expect(placeFound(g, 'gw_den')).toBe(true);
    expect(g.p.inv.some((e) => e?.kind === 'item' && e.item.rarity >= 1)).toBe(true);
    expect(hunt(g)).toBeNull();
    g = reload(g);
    expect(hunt(g)).toBeNull();
    away(g, 86_400);
    expect(hunt(g)).toBeNull();
    expect(g.loot.some((l) => l.gold === ROOTGRUBBER_GOLD)).toBe(false);
  });

  it('a save whose places are damaged keeps what is found from then on: the hoard is not paid at every reload', () => {
    for (const places of [[], { found: [], seen: [], d: [], stones: 0 }]) {
      let g = damaged(fresh(), (raw) => (raw.places = places));
      expect(hunt(g)).toBeTruthy();
      g = reload(g);
      expect(placeFound(g, 'gw_den'), JSON.stringify(places)).toBe(true);
      expect(hunt(g)).toBeNull();
    }
  });

  it('the same damage to the outposts, ruins and seasons: what is written after it is kept', () => {
    const g = damaged(fresh(), (raw) => (raw.outpost = raw.ruins = raw.season = []));
    ensureOutpost(g.s).found = [OUTPOST_ID];
    ensureRuins(g.s).d[3] = 12;
    ensureSeason(g.s).turns = 2;
    const back = reload(g);
    expect(ensureOutpost(back.s).found).toEqual([OUTPOST_ID]);
    expect(ensureRuins(back.s).d[3]).toBe(12);
    expect(ensureSeason(back.s).turns).toBe(2);
  });
});
