// Company on the realm (docs/design/realm-parties.md §4), the server's side: a host with adventurers and the switch on.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REALM_OPEN } from '../src/data/realmclosed';
import { xpForLevel } from '../src/data/skills';
import { BOND, affinity } from '../src/game/bonds';
import type { Band } from '../src/game/realm/band';
import type { BandMirror } from '../src/game/realm/bandkit';
import type { Folk } from '../src/game/realm/folk';
import type { AgentState } from '../src/game/state';
import { TALLY_KILLS, townWire } from '../src/game/townkit';
import type { RealmHost } from '../server/realm';
import { BRYN, WICK, as, open, put, viewer } from './s36-kit';
import { plain } from './r2live-kit';

const dirs: string[] = [];
const dir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'hm-band-'))), dirs[dirs.length - 1]);
beforeEach(() => void (REALM_OPEN.party = true));
afterEach(() => {
  REALM_OPEN.party = false;
  vi.restoreAllMocks();
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
/** Did it do something? */
const op = (h: RealmHost, pid: string, name: string, args: unknown[]) => h.op(pid, name, args).err === null;
const ticks = (h: RealmHost, n: number) => {
  for (let i = 0; i < n; i++) h.tick();
};

/** Two players by the board of a realm of thirty; one adventurer, `a`, is bound for the ground of Wick's tally. */
async function hosted() {
  const d = dir();
  const o = await open(d, { folk: 30, graceMs: 0 });
  const { host } = o;
  const g = host.game;
  for (const pid of [WICK, BRYN]) await host.join(pid, pid === WICK ? 'Wick' : 'Bryn');
  ticks(host, 20);
  const f = g.sim.folk as Folk;
  const [x, y] = (f as unknown as { desks: Map<string, { tiles: [number, number][] }> }).desks.get('contracts')!.tiles[0];
  for (const pid of [WICK, BRYN]) put(host, pid, Math.floor(x), Math.floor(y));
  const row = Object.entries(townWire(g).hunts!).flatMap(([mob, list]) => list.filter((r) => r[3] <= 20 && 20 <= r[4]).map((r) => ({ mob, r })))[0];
  as(host, WICK, () => {
    g.p.xp.combat = xpForLevel(20);
    g.p.town = { ...g.p.town, tally: { day: 0, left: 0, run: { mob: row.mob, lv: 20, n: 0 } } };
    g.recalc();
  });
  for (const x of g.s.agents) x.xp.combat = xpForLevel(60);
  const a: AgentState = g.s.agents[0];
  g.sim.setOnline(a, true);
  g.sim.schedule(a, g.now + 1e8);
  a.quitAt = 1e12;
  plain(a);
  a.gold = 5000;
  a.bonds = {};
  a.xp.combat = xpForLevel(20);
  [a.x, a.y] = [x + 1, y];
  g.sim.grid.move(a);
  f.bodies.set(a.id, { act: 'idle', phase: 'work', x: a.x, y: a.y, way: [], until: g.now + 1e6, live: false, wait: 0, stuck: 0, yields: '', deaths: a.deaths });
  (f as unknown as { stored: WeakMap<AgentState, unknown> }).stored.set(a, { act: 'fight', at: [row.r[1], row.r[2]], yields: '' });
  return { ...o, d, g, f, a, n: Number(a.id.slice(1)), band: g.sim.band as Band };
}
/** Ticks until Wick's page has been told of somebody. */
function named(s: Awaited<ReturnType<typeof hosted>>, wick: ReturnType<typeof viewer>) {
  let band: BandMirror | undefined;
  for (let i = 0; i < 300 && !band?.offers.length; i++) band = ((wick.frame().gs as Record<string, unknown> | undefined)?.band as BandMirror | undefined) ?? band;
  // (one may be on the way to a beast too: named for each)
  expect(new Set(band?.offers.map((o) => o.n))).toEqual(new Set([s.n]));
  expect(band!.offers[0].key).toBe('tally');
  ticks(s.host, 70);
}

describe('company: the server', () => {
  it('two players in the realm: the second hears and sees nothing of it; bad arguments are refused and change nothing', async () => {
    const s = await hosted();
    const [wick, bryn] = [viewer(s.host, WICK), viewer(s.host, BRYN)];
    wick.snap();
    const other = [JSON.stringify(bryn.snap())];
    named(s, wick);
    for (const bad of [[], ['tally'], ['tally', -1], ['tally', '1'], [s.n, 'tally'], ['tally', 1e9], ['beast:x', 1], ['__proto__', s.n]]) {
      expect(op(s.host, WICK, 'bandAsk', bad), JSON.stringify(bad)).toBe(false);
      expect(s.band.has(s.a)).toBe(false);
    }
    expect(op(s.host, BRYN, 'bandAsk', ['tally', s.n])).toBe(false);
    expect(op(s.host, BRYN, 'bandPart', [])).toBe(false);
    ticks(s.host, 70);
    expect(op(s.host, WICK, 'bandAsk', ['tally', s.n])).toBe(true);
    const mine: string[] = [];
    for (let i = 0; i < 60; i++) {
      mine.push(JSON.stringify(wick.frame()));
      other.push(JSON.stringify(bryn.frame(0)));
    }
    expect(mine.some((m) => m.includes('"run":{"key":"tally"'))).toBe(true);
    const line = mine.join().match(/\["c","[^"]+","([^"]+)","whisper"/)![1];
    expect(other.some((m) => m.includes('"run":{"key"') || m.includes(line))).toBe(false);
    expect(op(s.host, BRYN, 'bandPart', [])).toBe(false);
    expect(op(s.host, BRYN, 'bandSeen', [1])).toBe(false);
    expect(op(s.host, WICK, 'bandPart', [])).toBe(true);
    expect([s.band.has(s.a), s.errors]).toEqual([false, []]);
    await s.close();
  }, 120_000);

  it('the player goes, connection or goodbye: the outing ends, their document has it; nobody is held', async () => {
    const s = await hosted();
    const wick = viewer(s.host, WICK);
    wick.snap();
    named(s, wick);
    expect(op(s.host, WICK, 'bandAsk', ['tally', s.n])).toBe(true);
    // (moving a little, or they are still)
    for (let i = 0; i < 190 * 20; i++) {
      if (i % 100 === 0) as(s.host, WICK, (g) => void (g.lastHurt = g.now));
      s.host.tick();
    }
    expect(s.band.has(s.a)).toBe(true);
    const ref = as(s.host, WICK, (g) => g.actor.ref);
    await s.host.drop(WICK);
    expect(s.band.has(s.a)).toBe(false);
    expect(affinity(s.a, ref)).toBe(BOND.partyPlayer);
    ticks(s.host, 40);
    expect(s.errors).toEqual([]);
    await s.host.join(WICK);
    expect(as(s.host, WICK, (g) => g.p.company!.map((r) => [r[0], r[5]]))).toEqual([[s.n, 1]]);
    await s.close();
  }, 120_000);

  it('the server stops in the middle: saved as it is, nobody is held after it, nothing is lost', async () => {
    const s = await hosted();
    const wick = viewer(s.host, WICK);
    wick.snap();
    named(s, wick);
    expect(op(s.host, WICK, 'bandAsk', ['tally', s.n])).toBe(true);
    as(s.host, WICK, (g) => void (g.p.town!.tally!.run!.n = TALLY_KILLS - 5));
    ticks(s.host, 100);
    const was = JSON.stringify([s.a.gold, s.a.bag, s.a.gear]);
    await s.close();
    const back = await open(s.d, { folk: 30 });
    const g = back.host.game;
    const a = g.sim.byId(s.a.id)!;
    expect(JSON.stringify([a.gold, a.bag, a.gear])).toBe(was);
    await back.host.join(WICK);
    ticks(back.host, 100);
    expect([g.sim.band!.has(a), g.sim.folk!.body(a) !== undefined, as(back.host, WICK, (x) => x.p.town!.tally!.run!.n)]).toEqual([false, true, TALLY_KILLS - 5]);
    expect(back.errors).toEqual([]);
    await back.close();
  }, 120_000);
});
