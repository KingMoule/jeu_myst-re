// The marks of danger on the ground on the shared realm: every creature that has a trick is set on a player of a server
// realm, a page mirrors it by the wire alone, and what the page draws is held against what the server judges.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONSTER, type MonsterDef } from '../src/data/monsters';
import { PEATMAW } from '../src/data/keepingpool';
import { xpForLevel } from '../src/data/skills';
import { behaviorOnHit, hazardMonsters, initBehavior, ringPoint, ringRun, winded } from '../src/game/behaviors';
import { applyElite } from '../src/game/elites';
import { Game, type Monster, type Ref } from '../src/game/game';
import { makeRegional } from '../src/game/regionals';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { CAIRN_FLOOR } from '../src/game/wild/cairn';
import { RealmView, bindGame } from '../src/net/realmview';
import { geoMix } from '../src/game/realm/geo';
import { drawHazards, posed } from '../src/render/hazards';
import { WICK, as, open, put, viewer, type Opened } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-netmarks-'));
let o: Opened;
let at: [number, number];
beforeAll(async () => {
  o = await open(join(root, 'r'), { folk: 0 });
  await o.host.join(WICK, 'Wick');
  at = o.host.world.approachTile(856, 931, 858, 931)!;
  put(o.host, WICK, at[0], at[1]);
  for (let k = 0; k < 30; k++) o.host.tick();
}, 60_000);
afterAll(async () => {
  await o.close();
  rmSync(root, { recursive: true, force: true });
});

/** Is (x, y) under something drawn for `m` on the game `g` (`pad` tiles of grace)? And how much was drawn. */
function drawn(g: Game, m: Monster, x: number, y: number, pad = 0.15): { over: boolean; n: number } {
  let over = false;
  let n = 0;
  let path: number[][] = [];
  const S = 32;
  const ell = (ex: number, ey: number, rx: number, ry = rx) => {
    n++;
    if (Math.hypot(x - ex / S, y - ey / S) <= Math.max(rx, ry) / S + pad) over = true;
  };
  const end = () => {
    if (path.length < 2) return;
    n++;
    let into = false;
    for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
      const [ax, ay] = path[i];
      const [bx, by] = path[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) into = !into;
      const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
      if (Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay)) <= pad) over = true;
    }
    if (into) over = true;
  };
  const own: Record<string, unknown> = {
    beginPath: () => void (path = []),
    moveTo: (a: number, b: number) => void path.push([a / S, b / S]),
    lineTo: (a: number, b: number) => void path.push([a / S, b / S]),
    ellipse: ell,
    arc: (a: number, b: number, r: number) => ell(a, b, r),
    fill: end,
    stroke: end,
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(own, { get: (t, k: string) => (k in t ? t[k] : () => {}), set: (t, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;
  drawHazards(g, ctx, S, 0, [m], { toScreen: (a, b) => [a * S, b * S], ry: (_x, _y, _sy, r) => r * S, inView: () => true });
  return { over, n };
}

/** The state a mark is drawn (and its blow judged) by, times and spots to the hundredth. */
const KEYS = ['leapOff', 'leapX', 'leapY', 'embers', 'hurl', 'swoopOff', 'swoopX', 'swoopY', 'webOff', 'webX', 'webY', 'webs', 'rootOff', 'rootUntil', 'dragOff', 'smokeOff', 'smoke', 'charge', 'rallyOff', 'rallySpots', 'volley', 'surge', 'sweep', 'thornOff', 'thornUntil', 'thornBurst', 'shellUntil', 'shellSnap', 'lungeOff', 'lungeX', 'lungeY', 'lungeWide', 'dustOff', 'dustUntil', 'thrum', 'ring', 'banner', 'stompOff', 'size'] as const;
const state = (m: Monster) =>
  KEYS.map((k) => [k, JSON.parse(JSON.stringify(m[k] ?? null, (q, v) => (q === 'hit' ? undefined : typeof v === 'number' ? Math.round(v * 100) : v)))]);
const flat = (v: unknown): (string | number)[] => (Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => x !== null).flatMap(([k, x]) => [k, ...flat(x)]) : [v as number]);
const same = (a: Monster, b: Monster) => {
  const [p, q] = [flat(state(a)), flat(state(b))];
  return p.length === q.length && p.every((v, i) => (typeof v === 'number' ? Math.abs(v - (q[i] as number)) <= 1.01 : v === q[i]));
};

type Case = { id: string; def?: MonsterDef; elite?: boolean; leader?: boolean; dx?: number; blows?: number; secs?: number; hits?: boolean; hurt?: boolean; heap?: boolean };
const CASES: Case[] = [
  { id: 'moss_slime', blows: 1 }, { id: 'kindlehound', blows: 1 },
  { id: 'fen_leaper', blows: 1 }, { id: 'troll', blows: 1 }, { id: 'troll', leader: true, blows: 1 }, { id: 'mf_peatmaw', def: PEATMAW, blows: 1 },
  { id: 'bramblekite', blows: 1 }, { id: 'bramblekite', elite: true, blows: 1 },
  { id: 'mossweaver' }, { id: 'snagroot', blows: 1 }, { id: 'siltcoil', dx: 0.6, blows: 1 }, { id: 'sootshell', blows: 1 },
  { id: 'slagheaver', dx: 3, blows: 1 }, { id: 'slagheaver', dx: 3, elite: true, blows: 1 }, { id: 'snowheaver', dx: 3, blows: 1 },
  { id: 'stonebrow_ram', dx: 3, blows: 3, secs: 40 }, { id: 'wat_coppersmile', hurt: true },
  { id: 'shingle_urchin', blows: 3, secs: 40 }, { id: 'old_clatterjack', dx: 2, blows: 3, secs: 50 },
  { id: 'hollin_stag', blows: 3, secs: 40 }, { id: 'hackthorn', blows: 1, secs: 50 },
  { id: 'reedback_snapper', blows: 1, secs: 50, hits: true }, { id: 'gristlejaw', blows: 3, secs: 40 },
  { id: 'lampmoth', dx: 2.5, blows: 1 }, { id: 'thrumgill', dx: 2.5, blows: 3, secs: 40 }, { id: 'ashrunner', dx: 2, blows: 1 }, { id: 'ashbanner_vell' },
  // (the wild: a heap struck to its floor marks as it gets up, and again at half of that)
  { id: 'cairnback', blows: 1, heap: true },
];

/** The creature of a case set on Wick, and Wick's page; `frame` is a send of the server and a step of the page. */
function stage(c: Case) {
  const h = o.host;
  const g = h.game;
  const ref = g.roster[0].ref;
  g.monsters = [];
  g.projectiles = [];
  put(h, WICK, at[0], at[1]);
  const def = c.def ?? MONSTER[c.id];
  const m = g.spawnLoose(def, 30, at[0] + 0.5 + (c.dx ?? 1.5), at[1] + 0.5);
  initBehavior(m);
  makeRegional(m);
  if (c.elite) applyElite(m, ['frenzied'], 'Test');
  if (c.leader) ((m.leader = true), (m.size *= 1.25));
  m.maxHp = 1e8;
  m.hp = c.hurt ? 2e7 : 1e8;
  m.target = ref;
  if (c.heap) {
    m.heaped = true;
    m.hp = m.maxHp * CAIRN_FLOOR;
    behaviorOnHit(g, m, ref, false);
  }
  const vw = viewer(h, WICK);
  const v = new RealmView();
  let clk = 0;
  v.clock = () => clk;
  const wire = (t: string, d: unknown) => v.apply(JSON.parse(JSON.stringify({ t, d })));
  wire('snap', vw.snap());
  const cfg = harnessRealm();
  const st = harnessState('Wick', 7);
  st.player = v.player!;
  st.time = v.time;
  const page = new Game(st, 7, cfg, buildHarnessWorld(cfg));
  const { step } = bindGame(page, v, { send: () => {} });
  const frame = (spot?: { x: number; y: number }) => {
    as(h, WICK, () => {
      g.p.xp.combat = xpForLevel(60);
      g.p.hp = g.stats.maxHp = 1e6;
      g.invuln = 0;
      g.path = [];
      g.action = null;
      g.p.x = spot?.x ?? at[0] + 0.5;
      g.p.y = spot?.y ?? at[1] + 0.5;
    });
    g.monsters = g.monsters.filter((q) => q === m);
    const d = vw.frame(2);
    clk += 0.1;
    wire('d', d);
    step(0.1);
  };
  return { h, g, m, ref, page, frame, seen: () => page.monsters.find((q) => q.id === m.id) };
}

describe("the realm's page draws every mark the server judges by", () => {
  for (const c of CASES)
    it(`${c.id}${c.elite ? ', an elite' : c.leader ? ', a camp leader' : ''}`, () => {
      const { g, m, ref, page, frame, seen } = stage(c);
      const strike = g.monsterStrike.bind(g);
      let struck: { x: number; y: number }[] = [];
      let spot = { x: g.p.x, y: g.p.y };
      g.monsterStrike = (q: Monster, r: Ref, dmg: number, melee?: boolean) => {
        if (q === m && r === ref) struck.push(spot);
        strike(q, r, dmg, melee);
      };
      let blows = 0;
      let marked = 0;
      const bare: string[] = [];
      try {
        for (let f = 0; f < (c.secs ?? 25) * 10 && (blows < (c.blows ?? 0) || marked < 8); f++) {
          // (a trail burns whoever walks it: onto its oldest ember)
          spot = m.embers?.length ? { x: m.embers[0].x, y: m.embers[0].y } : { x: at[0] + 0.5, y: at[1] + 0.5 };
          m.target ??= ref;
          if (c.hits && f % 3 === 0) behaviorOnHit(g, m, ref, false, m.maxHp * 0.03);
          struck = [];
          const was = seen();
          const told = was ? drawn(page, was, spot.x, spot.y).over : false;
          frame(spot);
          for (const s of struck) (blows++, told || bare.push(`${g.now.toFixed(1)} blow at ${s.x.toFixed(1)},${s.y.toFixed(1)} with no mark there`));
          // the same marks at the same moment, on the server and on its page
          const now = seen()!;
          const [on, there] = [hazardMonsters(g).includes(m), hazardMonsters(page).includes(now)];
          if (on !== there || !same(m, now)) bare.push(`${g.now.toFixed(1)} server ${on ? 'has' : 'lacks'} it, page ${there ? 'has' : 'lacks'} it: ${JSON.stringify(state(now).filter(([k], i) => JSON.stringify(state(m)[i][1]) !== JSON.stringify(state(now)[i][1]) && k)).slice(0, 200)}`);
          if (there && drawn(page, now, spot.x, spot.y).n) marked++;
        }
        expect(bare.slice(0, 5)).toEqual([]);
        expect(marked).toBeGreaterThanOrEqual(8);
        expect(blows).toBeGreaterThanOrEqual(c.blows ?? 0);
        // it dies with a mark up: the mark is gone with the next word
        if (c.heap) m.hp = m.roseHp! / 2;
        for (let f = 0; f < 250 && !hazardMonsters(page).length; f++) {
          m.target ??= ref;
          m.rallied = m.rallyTries = undefined;
          if (c.hits) behaviorOnHit(g, m, ref, false, m.maxHp * 0.03);
          frame();
        }
        expect(hazardMonsters(page).length).toBe(1);
        as(o.host, WICK, () => g.killMonster(m, ref));
        frame();
        expect(hazardMonsters(page)).toEqual([]);
      } finally {
        delete (g as Partial<Game>).monsterStrike;
      }
    }, 60_000);

  it('takes the mark away when the blow is called off: a call broken, a runner cut off, a banner pulled down', () => {
    const up = (s: ReturnType<typeof stage>, on: () => boolean, spot?: () => { x: number; y: number } | undefined) => {
      for (let f = 0; f < 200 && !on(); f++) s.frame(spot?.());
      expect(on()).toBe(true);
    };
    const wat = stage({ id: 'wat_coppersmile', hurt: true });
    up(wat, () => hazardMonsters(wat.page).length === 1);
    behaviorOnHit(wat.g, wat.m, wat.ref, false, 1e8);
    wat.frame();
    expect(hazardMonsters(wat.page)).toEqual([]);
    const run = stage({ id: 'ashrunner', dx: 2 });
    up(run, () => !!run.m.ring && run.g.now > run.m.ring.off + 0.2);
    expect(hazardMonsters(run.page).length).toBe(1);
    up(run, () => !run.m.ring, () => { const [x, y] = ringPoint(run.m.ring!, ringRun(run.g.now + 0.05, run.m.ring!)); return { x, y }; });
    expect(winded(run.g, run.m)).toBe(true);
    expect(hazardMonsters(run.page)).toEqual([]);
    const vell = stage({ id: 'ashbanner_vell' });
    up(vell, () => !!vell.m.banner && vell.g.now > vell.m.banner.up);
    expect(hazardMonsters(vell.page).length).toBe(1);
    up(vell, () => !vell.m.banner, () => vell.m.banner);
    expect(hazardMonsters(vell.page)).toEqual([]);
  });

  it("shows a pilferer's gleam and both its holes, never what the find is, and drops the gleam as it goes under", () => {
    const s = stage({ id: 'filchbrock' });
    s.m.target = null;
    s.m.den = undefined;
    while (geoMix(s.m.id, Math.floor((s.g.now + 0.1) / 60)) % 100 < 97) s.m.id++;
    const away = { x: at[0] - 8, y: at[1] + 0.5 };
    s.frame(away);
    s.frame(away);
    s.m.den2 = [s.m.den![0], s.m.den![1] + 5];
    s.frame(away);
    const seen = s.seen()!;
    expect([seen.gleam, seen.carrying, seen.find, seen.runTo]).toEqual([true, true, undefined, undefined]);
    expect([seen.den![1], seen.den2![1]].map((v) => v.toFixed(2))).toEqual([s.m.den![1], s.m.den2[1]].map((v) => v.toFixed(2)));
    expect(posed(seen, s.page.now, 0)).toBe(4);
    // near enough to be noticed: it is down its hole in a moment
    const near = { x: s.m.den![0] - 4, y: s.m.den![1] };
    for (let f = 0; f < 60 && s.m.dennedUntil === undefined; f++) s.frame(near);
    s.frame(near);
    expect(s.m.dennedUntil).toBeDefined();
    expect([s.seen()!.gleam, !!s.seen()!.carrying, s.seen()!.dennedUntil !== undefined]).toEqual([undefined, false, true]);
    // a page that opens now is told the same, and one that opens when it is out with another gleaming find sees that
    const late = () => {
      const v = new RealmView();
      v.apply(JSON.parse(JSON.stringify({ t: 'snap', d: viewer(s.h, WICK).snap() })));
      return v.monsters.get(s.m.id)!;
    };
    let l = late();
    expect([l.gleam, !!l.carrying, l.dennedUntil !== undefined, l.den, l.den2]).toEqual([undefined, false, true, s.seen()!.den, s.seen()!.den2]);
    s.m.dennedUntil = s.g.now;
    s.m.findAt = undefined;
    const far = { x: s.m.den![0] - 12, y: s.m.den![1] };
    s.frame(far);
    s.frame(far);
    expect([s.m.dennedUntil, s.seen()!.dennedUntil, s.seen()!.gleam]).toEqual([undefined, undefined, undefined]);
    s.m.carrying = s.m.gleam = true; // (what `pickUp` says of a find that is gear)
    s.frame(far);
    l = late();
    expect([s.seen()!.gleam, posed(s.seen()!, s.page.now, 0)]).toEqual([true, 4]);
    expect([l.gleam, l.carrying, l.find, l.den2]).toEqual([true, true, undefined, s.seen()!.den2]);
  });

  it('covers every kind with a trick on the ground', () => {
    // (a yoke's chain takes two: tests/wild-yoked.test.ts drives the pair over the wire)
    const QUIET = new Set(['pack', 'skittish', 'ambush', 'shield', 'mend', 'burrow', 'split', 'wary', 'pilfer', 'yoked']);
    const left = Object.values(MONSTER).filter((d) => d.behavior && !QUIET.has(d.behavior) && !CASES.some((c) => (c.def ?? MONSTER[c.id]).behavior === d.behavior));
    expect(left.map((d) => d.id)).toEqual([]);
  });

  it('finds whoever a mark names: another player by their ref, itself as its own player', () => {
    const { m, page, frame, seen, ref } = stage({ id: 'lampmoth' });
    m.dusted = [ref];
    m.dustUntil = 1e9;
    frame();
    expect(seen()!.dusted).toEqual(['player']);
    expect(page.posOf('player')).toBe(page.p);
    expect(page.posOf('p:999')).toBeNull();
  });
});
