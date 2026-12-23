// The adventurers' ways about a hand-drawn town (src/game/realm/townways.ts): every leg of a walk is open ground, the
// wall is passed by an open gate only, and nobody's walk grows out of reason. And in play: the walks bodies give up,
// with a player looking on in the town, at its gates, and from so far that bodies come into view right at the wall.
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { Game } from '../src/game/game';
import { startFolk } from '../src/game/realm/folk';
import type { Body } from '../src/game/realm/folkkit';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { cellBlocks, insideTown, townOf } from '../src/game/realm/town';
import { townWays } from '../src/game/realm/townways';
import type { AgentState } from '../src/game/state';

const town = townOf('brindlehollow')!;
const ways = townWays(town);
type Pt = [number, number];
const span = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const within = (p: Pt) => insideTown(town, Math.floor(p[0]), Math.floor(p[1]));
/** A walk's points, both ends included, from tile to tile (their middles). */
const walk = (a: Pt, b: Pt): Pt[] => {
  const out: Pt[] = [a];
  ways.lead(a[0], a[1], b[0], b[1], 0.5, 0.5, out);
  out.push(b);
  return out;
};
const length = (p: Pt[]) => p.slice(1).reduce((n, q, i) => n + span(p[i], q), 0);
/** What is wrong with a walk, or '' : a solid tile on a leg in the town, the outline crossed away from an open gate. */
function wrong(p: Pt[]): string {
  for (let i = 0; i + 1 < p.length; i++) {
    const n = Math.max(1, Math.ceil(span(p[i], p[i + 1]) * 5));
    let was = within(p[i]);
    for (let s = 0; s <= n; s++) {
      const q: Pt = [p[i][0] + ((p[i + 1][0] - p[i][0]) * s) / n, p[i][1] + ((p[i + 1][1] - p[i][1]) * s) / n];
      const now = within(q);
      if (now !== was && !town.plan.gates.some((g) => !g.shut && Math.max(Math.abs(g.at[0] + 0.5 - q[0]), Math.abs(g.at[1] + 0.5 - q[1])) <= 4)) return `over the wall at ${q}`;
      was = now;
      if (!now) continue;
      // (a line may brush a corner; the tile a step nearer its own middle line is open)
      const at = (dx: number, dy: number) => cellBlocks(town.cell(Math.floor(q[0] + dx), Math.floor(q[1] + dy)));
      if (at(0, 0) && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dy]) => at(dx, dy))) return `through something at ${q}`;
    }
  }
  return '';
}
const rng = new RNG(77);
const inside: Pt[] = [];
while (inside.length < 60) {
  const x = rng.int(-40, 50);
  const y = rng.int(-36, 32);
  if (insideTown(town, x, y) && town.cell(x, y) && !cellBlocks(town.cell(x, y))) inside.push([x + 0.5, y + 0.5]);
}
const outside: Pt[] = [];
while (outside.length < 60) {
  const p: Pt = [rng.int(-110, 110) + 0.5, rng.int(-110, 110) + 0.5];
  if (!insideTown(town, p[0], p[1], 2)) outside.push(p);
}

describe('ways about a drawn town', () => {
  it('in, out, across and along its streets: every leg open, the wall passed in a gate', () => {
    const bad: string[] = [];
    let through = 0;
    for (const [from, to] of [[inside, outside], [outside, inside], [outside, outside], [inside, inside]])
      for (const a of from)
        for (const b of to) {
          if (a === b) continue;
          const p = walk(a, b);
          const e = wrong(p);
          if (e) bad.push(`${a} -> ${b}: ${e}`);
          if (!within(a) && !within(b) && p.some(within)) through++;
        }
    expect(bad.slice(0, 8)).toEqual([]);
    // (one that crosses the town does go through it)
    expect(through).toBeGreaterThan(100);
  });

  it('a walk is not much longer than it must be; one the town is not in the way of stays straight', () => {
    for (const a of outside)
      for (const b of outside) {
        const p = walk(a, b);
        if (a !== b && !Array.from({ length: 201 }, (_, i): Pt => [a[0] + ((b[0] - a[0]) * i) / 200, a[1] + ((b[1] - a[1]) * i) / 200]).some((q) => insideTown(town, q[0], q[1], 2))) expect(p.length, `${a} -> ${b}`).toBe(2);
        // (round the town at worst: a third of its girth)
        expect(length(p), `${a} -> ${b}`).toBeLessThan(span(a, b) * 1.6 + 75);
      }
    for (const a of inside) for (const b of inside) expect(length(walk(a, b)), `${a} -> ${b}`).toBeLessThan(span(a, b) * 2 + 40);
  });

  it('is laid in exact maths only', () => {
    const src = readFileSync('src/game/realm/townways.ts', 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|expm1|log\w*|cbrt|random|round)\b|\*\*|Date\.now/);
  });
});

/** `n` adventurers for twenty minutes, the player standing at (px, py) from the hub's middle. */
function twenty(n: number, px: number, py: number) {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Probe', 1122), 1122, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => 1_800_000_000_000;
  const f = startFolk(g, n);
  g.s.agents.forEach((a, i) => {
    a.quitAt = 1e12;
    g.sim.setOnline(a, i < n);
    g.sim.schedule(a, g.now + 1e9);
  });
  g.s.nextAgentAt = 1e12;
  const h = f.w.big.plan.hub('brindlehollow')!;
  g.p.x = h.x + px + 0.5;
  g.p.y = h.y + py + 0.5;
  const t = f as unknown as { errand(a: AgentState): Body; turnOf: WeakMap<Body, number> };
  const errand = t.errand.bind(f);
  const seen = { errands: 0, gaveUp: 0, still: 0, line: 0, stuck: [] as string[] };
  t.errand = (a) => {
    seen.errands++;
    if ((f.body(a)?.stuck ?? 0) >= 3) seen.gaveUp++;
    return errand(a);
  };
  const last = new Map<string, { b: Body; x: number; y: number; n: number }>();
  const lines = new Map<Body, number>();
  for (let i = 1; i <= 1200 * 20; i++) {
    g.s.time += 0.05;
    f.tick(0.05);
    if (i % 20) continue;
    for (const a of g.sim.online()) {
      const b = f.body(a)!;
      if (t.turnOf.get(b)) {
        lines.set(b, (lines.get(b) ?? 0) + 1);
        seen.line = Math.max(seen.line, lines.get(b)!);
        last.delete(a.id);
        continue;
      }
      const p = last.get(a.id);
      if (b.phase !== 'go' || !p || Math.abs(p.x - a.x) >= 1 || Math.abs(p.y - a.y) >= 1) last.set(a.id, { b, x: a.x, y: a.y, n: 0 });
      else if (++p.n > seen.still) {
        seen.still = p.n;
        if (p.n > 10) seen.stuck.push(`${a.id} at ${Math.round(a.x - h.x)},${Math.round(a.y - h.y)}`);
      }
    }
  }
  return seen;
}

describe('twenty minutes of walks', () => {
  // [adventurers, where the player stands, walks given up on v0.214.4 (the same realm before the town), walks not given up then]
  // (the last three's walks are of the larger realm: with room in the town for 48 errands (folk.ts TOWN_ROOM) the others walk farther, so
  // there are fewer walks; without the rule 1241, 1276 and 1232, within a twentieth of v0.214.4's 1282, 1251 and 1283)
  const RUNS: [number, number, number, number, number][] = [
    [40, 0, 0, 1, 150],
    [40, 112, 0, 7, 169],
    [40, -90, 20, 7, 165],
    [340, 0, 0, 1, 1191],
    [340, 112, 0, 13, 1205],
    [340, -90, 20, 36, 1200],
  ];
  for (const [n, px, py, before, errands] of RUNS)
    it(`${n} adventurers, seen from ${px},${py}: no more walks given up than before the town, nobody stands ten seconds on the way`, () => {
      const s = twenty(n, px, py);
      expect(s.stuck).toEqual([]);
      expect(s.gaveUp).toBeLessThanOrEqual(before);
      // (in line at a counter: a minute at most)
      expect(s.line).toBeLessThanOrEqual(62);
      if (n > 100) expect(Math.abs(s.errands - s.gaveUp - errands) / errands).toBeLessThanOrEqual(0.05);
    }, 120_000);
});
