import { describe, expect, it, vi } from 'vitest';
import { WILD_HAUNTS } from '../src/data/wildlands';
import { BEHAVIOR_HINTS, MONSTER, MONSTERS, REALM2_MONSTERS } from '../src/data/monsters';
import { REALM2_REGIONS, REALM2_SEED } from '../src/data/realm2';
import { behaviorTakenMul } from '../src/game/behaviors';
import type { Game, Monster } from '../src/game/game';
import { CHUNK, realm2Chunk, type RealmChunk } from '../src/game/realm/chunk';
import { realm2Plan } from '../src/game/realm/plan';
import { monsterExtra } from '../src/game/realm/wire';
import { realm2Kinds, wildKinds } from '../src/game/regionals';
import { LEASH_R } from '../src/game/shares';
import { BOLTS, BOLT_FAR, BOLT_TIME, BREATH, STALK_FIND, STALK_ODDS, EARS_RISE, EARS_ROUND, EARS_SEE, EARS_UP, UNAWARE_MUL, bolting, earsPhase, looking, startle, stalk } from '../src/game/wild/wary';
import { posed } from '../src/render/hazards';
import { dayPhase, timeOfDay } from '../src/render/daylight';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';
import { setup, tick } from './wild-kit';

// The wild between the towns (docs/design/wild2.md): the realm's wild beasts, what each does (src/game/wild/, a file a
// behaviour) and the haunts they take over (src/game/realm/wildhaunts.ts). The solo world never meets them.

const HARE = 'whinhare';

/** On to where the herd's round is at `phase`. */
function toPhase(g: Game, m: Monster, phase: number, each?: () => void) {
  for (let k = 0; k < 400; k++) {
    const at = earsPhase(g.now, m);
    if (at >= phase && at < phase + 0.05) return;
    tick(g, 0.02, each);
  }
  throw new Error('never');
}

describe('the wild beasts: what they are', () => {
  it('kinds of the realm alone, each with a behaviour of its own, a hint and a line; no other pick of a land\'s kinds has them', () => {
    const wild = REALM2_MONSTERS.filter((d) => d.wild);
    expect(wild.map((d) => d.id)).toEqual([HARE, 'filchbrock', 'cairnback', 'slagyoke']);
    for (const d of wild) {
      expect(MONSTERS.some((m) => m.id === d.id)).toBe(false);
      expect([...MONSTERS, ...REALM2_MONSTERS].filter((m) => m.behavior === d.behavior).map((m) => m.id)).toEqual([d.id]);
      expect(BEHAVIOR_HINTS[d.behavior!].length).toBeGreaterThan(20);
      expect(d.lore!.length).toBeLessThan(90);
      expect(realm2Kinds(d.region!)).not.toContain(d);
      expect(wildKinds(d.region!)).toContain(d);
      expect(WILD_HAUNTS.filter((h) => h.kind === d.id).length).toBe(1);
    }
  });
});

describe('the wary: a herd that looks up together', () => {
  it('in quiet, its ears rise and fall by the herd\'s round, and it stays where it is', () => {
    const { g, m } = setup(HARE, 14);
    toPhase(g, m, 1);
    expect([m.earsAt, posed(m, g.now, 0)]).toEqual([undefined, -1]);
    toPhase(g, m, EARS_RISE + 0.1);
    expect(m.earsAt).toBeDefined();
    expect(looking(g.now, m)).toBe(false);
    expect(posed(m, g.now, 0)).toBe(2);
    toPhase(g, m, EARS_UP + 0.1);
    expect(looking(g.now, m)).toBe(true);
    toPhase(g, m, 0.2);
    expect(m.earsAt).toBeUndefined();
    expect(m.bolts).toBeUndefined();
  });

  it('whoever stands still while it looks is a bush, however near; whoever moves sends all of them off', () => {
    const still = setup(HARE, 2, 3);
    tick(still.g, EARS_ROUND * 3);
    expect(still.herd.map((m) => m.bolts)).toEqual([undefined, undefined, undefined]);

    const { g, m, herd, x } = setup(HARE, 5, 3);
    toPhase(g, m, EARS_UP + 0.1);
    tick(g, 0.6, () => void (g.p.x -= 0.02));
    expect(herd.map((h) => [bolting(g.now, h), h.bolts, posed(h, g.now, 0)])).toEqual([[true, 1, 3], [true, 1, 3], [true, 1, 3]]);
    tick(g, BOLT_TIME);
    for (const h of herd) expect(h.x).toBeLessThan(x - 5);
    expect(herd.every((h) => !h.target)).toBe(true);
  });

  it('walking is safe while its ears are down or rising, and beyond its sight at any time', () => {
    const { g, m, herd } = setup(HARE, 6, 3);
    toPhase(g, m, 0.1);
    let steps = 0;
    while (earsPhase(g.now, m) < EARS_UP - 0.1) {
      steps++;
      tick(g, 0.02, () => void (g.p.x -= 0.02));
    }
    expect(steps).toBeGreaterThan(150);
    tick(g, 1);
    expect(herd.every((h) => h.bolts === undefined)).toBe(true);
    const far = setup(HARE, EARS_SEE + 3, 1);
    tick(far.g, EARS_ROUND * 2, () => void (far.g.p.y += Math.floor(far.g.now * 2) % 2 ? 0.04 : -0.04));
    expect(far.m.bolts).toBeUndefined();
  });

  it('a blow on one that has not seen it coming counts double and bowls it over: it stays and fights, and the others are gone', () => {
    const { g, m, herd } = setup(HARE, 1.2, 3);
    toPhase(g, m, 1);
    expect(behaviorTakenMul(g, m, 'player')).toBe(UNAWARE_MUL);
    toPhase(g, m, EARS_UP + 0.2);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
    toPhase(g, m, 1);
    g.hitMonster(m, 10, 'player');
    expect(m.maxHp - m.hp).toBeGreaterThan(15); // (20, less its armour)
    expect(herd.map((h) => bolting(g.now, h))).toEqual([false, true, true]);
    expect(m.target).toBe('player');
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
    const hp = m.hp;
    g.hitMonster(m, 10, 'player');
    tick(g, 2);
    expect([m.target, bolting(g.now, m)]).toEqual(['player', false]);
    expect(m.hp).toBeLessThan(hp);
    expect(dist(m, g.p)).toBeLessThan(2.5);
  });

  it('one struck unaware that had never bolted leaves an extra ear-tip STALK_ODDS of the time, to the player who stalked it; one that has bolted, or that an adventurer stalked, does not', () => {
    const rate = (stalked: boolean, src: 'player' | 'agent' = 'player') => {
      const { g, m } = setup(HARE, 1.2);
      m.def = { ...m.def, drops: [] };
      let tips = 0;
      for (let k = 0; k < 800; k++) {
        Object.assign(m, { dead: false, hp: 1e7, target: null, bolts: stalked ? undefined : 1, stalkedBy: undefined, fleeUntil: undefined, earsAt: undefined });
        m.contrib.clear();
        g.loot.length = 0;
        g.hitMonster(m, 10, src === 'player' ? src : g.s.agents[0].id);
        g.hitMonster(m, 1e9, 'player');
        expect(m.dead).toBe(true);
        tips += g.loot.filter((l) => l.entry?.kind === 'mat' && l.entry.id === STALK_FIND).length;
      }
      return tips / 800;
    };
    expect(Math.abs(rate(true) - STALK_ODDS)).toBeLessThan(0.05);
    expect(rate(false)).toBe(0);
    expect(rate(true, 'agent')).toBe(0);
    // its breath back, it is one that has never bolted again, and nobody's
    const { g, m } = setup(HARE, 30);
    Object.assign(m, { bolts: BOLTS, breathAt: g.now + 1, stalkedBy: 'player' });
    tick(g, 1.1);
    expect([m.bolts, m.stalkedBy]).toEqual([undefined, undefined]);
  });

  it('a blow on one that is looking sends all of them off, the struck one too', () => {
    const { g, m, herd } = setup(HARE, 1.2, 3);
    toPhase(g, m, EARS_UP + 0.2);
    g.hitMonster(m, 10, 'player');
    expect(herd.every((h) => bolting(g.now, h))).toBe(true);
    expect(m.target).toBeNull();
  });

  it('bolts twice, never past BOLT_FAR from home; run down out there it turns and fights, and what it has lost stays lost', () => {
    const { g, m } = setup(HARE, 1.2);
    for (let k = 0; k < BOLTS; k++) {
      expect(startle(g, m, m.x + 1, m.y)).toBe(1);
      // (nobody at it: only the bolt moves it)
      tick(g, BOLT_TIME + 0.05);
    }
    const out = Math.hypot(m.x - m.homeX, m.y - m.homeY);
    expect(out).toBeGreaterThan(BOLT_FAR - 2);
    expect(out).toBeLessThan(BOLT_FAR + 0.5);
    expect(BOLT_FAR).toBeLessThan(LEASH_R - 2);
    // where it really is, from the far side of it
    g.p.x = m.x - 1.2;
    g.p.y = m.y;
    expect(startle(g, m, g.p.x, g.p.y)).toBe(0);
    g.hitMonster(m, 1000, 'player');
    const hp = m.hp;
    expect(m.target).toBe('player');
    tick(g, 3);
    expect(m.target).toBe('player');
    expect(m.hp).toBeLessThanOrEqual(hp);
    expect(dist(m, g.p)).toBeLessThan(2.5);
    m.target = null;
    g.p.x += 60;
    tick(g, BREATH + 1);
    expect(m.bolts).toBeUndefined();
  });

  it('adventurers: who marks the ears stands until they are down, who does not is seen', () => {
    const { g, m } = setup(HARE, 14);
    toPhase(g, m, 1);
    const at = { x: m.x + 4, y: m.y };
    expect(stalk(g, { id: 'a', ...at }, m, 1)).toBe(false);
    toPhase(g, m, EARS_UP + 0.1);
    expect(stalk(g, { id: 'a', ...at }, m, 1)).toBe(true);
    expect(m.bolts).toBeUndefined();
    expect(stalk(g, { id: 'a', ...at }, m, 0)).toBe(false);
    expect(m.bolts).toBe(1);
  });

  it('tells pages what they draw, and nothing of what it keeps for itself', () => {
    const { g, m } = setup(HARE, 5);
    toPhase(g, m, EARS_UP + 0.1);
    const keys = Object.keys(monsterExtra(m) ?? {});
    expect(keys).toContain('earsAt');
    for (const k of ['watch', 'boltX', 'boltY', 'bolts', 'breathAt']) expect(keys).not.toContain(k);
  });
});

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('their haunts', () => {
  const plan = realm2Plan(REALM2_SEED);
  const all: RealmChunk[] = [];
  for (let cy = 0; cy < 32; cy++) for (let cx = 0; cx < 32; cx++) all.push(realm2Chunk(plan, cx, cy));
  const spawners = all.flatMap((c) => c.spawners.map((s) => ({ ...s, c })));

  it('a share of the ordinary ones of its land, in its band, off the first town\'s hunting grounds', () => {
    for (const h of WILD_HAUNTS) {
      const def = MONSTER[h.kind];
      const own = spawners.filter((s) => s.def.id === h.kind);
      expect(own.length, h.kind).toBeGreaterThanOrEqual(12);
      for (const s of own) {
        expect(REALM2_REGIONS[s.region].id).toBe(def.region);
        expect(s.level).toBeGreaterThanOrEqual(def.band![0]);
        expect(s.level).toBeLessThanOrEqual(def.band![1]);
        expect([s.kind, s.max]).toEqual(['signature', h.max]);
        expect(plan.wildAt(s.x, s.y)).toBeNull();
      }
      const others = spawners.filter((s) => s.kind === 'common' && REALM2_REGIONS[s.region].id === def.region && s.level >= def.band![0] && s.level <= def.band![1]);
      const share = own.length / (own.length + others.length);
      expect(share, h.kind).toBeGreaterThan((h.share - 9) / 100);
      expect(share, h.kind).toBeLessThan((h.share + 9) / 100);
    }
  });

  it('nobody is sent to a heap of stones: by day a cairn\'s haunt is none for adventurers, by night it is one like the others', () => {
    const g = peopled(1);
    const dusk = [...Array(400)].map((_, k) => 1_800_000_000_000 + k * 60_000);
    const noon = dusk.find((t) => timeOfDay(dayPhase(t)).part === 'Day')!;
    const night = dusk.find((t) => timeOfDay(dayPhase(t)).part === 'Night')!;
    const offered: { def: { id: string } }[] = [];
    const folk = g.sim.folk as unknown as { fightGround(a: AgentState, cl: number): unknown; pickSpot(l: typeof offered): unknown };
    const pick = folk.pickSpot.bind(folk);
    folk.pickSpot = (l) => (offered.push(...l), pick(l));
    const kinds = (wall: number) => {
      g.wallClock = () => wall;
      offered.length = 0;
      for (let cl = 38; cl <= 54; cl++) for (let k = 0; k < 8; k++) expect(folk.fightGround(g.s.agents[0], cl)).toBeTruthy();
      return new Set(offered.map((h) => h.def.id));
    };
    expect(kinds(night)).toContain('cairnback');
    expect(kinds(noon)).not.toContain('cairnback');
  });

  it('nothing else of a chunk moved: laid beside the same chunks made without them, haunt by haunt', async () => {
    vi.resetModules();
    vi.doMock('../src/data/wildlands', async (orig) => ({ ...(await orig<typeof import('../src/data/wildlands')>()), WILD_HAUNTS: [] }));
    const bare = await import('../src/game/realm/chunk');
    const barePlan = (await import('../src/game/realm/plan')).realm2Plan(REALM2_SEED);
    vi.doUnmock('../src/data/wildlands');
    const wild = new Set(WILD_HAUNTS.map((h) => h.kind));
    const at = (c: RealmChunk) => c.spawners.map((s) => `${s.x},${s.y} ${s.level}`);
    let taken = 0;
    for (const c of all) {
      const mine = c.spawners.filter((s) => wild.has(s.def.id)).length;
      if (!mine) continue;
      const was = bare.realm2Chunk(barePlan, c.cx, c.cy) as unknown as RealmChunk;
      taken += mine;
      expect(at(c), `${c.cx},${c.cy}`).toEqual(at(was));
      // (one that hunts, by day or by night, stands where a hunter stood: off the roads, clearVerges saw to that)
      c.spawners.forEach((s, i) => s.def.id === 'cairnback' && expect(was.spawners[i].def.aggro).toBeGreaterThan(0));
      c.spawners.forEach((s, i) => wild.has(s.def.id) || expect([s.def.id, s.kind, s.max]).toEqual([was.spawners[i].def.id, was.spawners[i].kind, was.spawners[i].max]));
      expect(c.nodes.length).toBe(was.nodes.length);
    }
    expect(taken).toBeGreaterThan(300);
    expect(CHUNK).toBe(64);
  }, 60000);
});
