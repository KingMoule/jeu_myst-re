// R2-live W1.4 (docs/design/r2-live.md §5): the adventurers on the wire and on a page.
import { describe, expect, it, vi } from 'vitest';
import { RNG } from '../src/core/rng';
import { levelForXp } from '../src/data/skills';
import { Game, type Monster } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import { activityText, agentProfile } from '../src/game/profile';
import type { Body, FolkAdd, FolkMsg, RosterRow } from '../src/game/realm/folkkit';
import { FolkEncoder } from '../src/game/realm/folkwire';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { KEY_EVERY, NEAR_R, Q, SEND_HZ, VIEW_LEAVE, VIEW_R, ViewEncoder } from '../src/game/realm/wire';
import { newMarket } from '../src/game/market';
import { computeStats, totalLevel, type AgentState } from '../src/game/state';
import { FolkView, OFF, folkWhere, othersOf } from '../src/net/folkview';
import { INTERP_S, RealmView, bindGame, clickIntent } from '../src/net/realmview';
import { peopled } from './r2live-kit';

const num = (a: AgentState) => Number(a.id.slice(1));

/** A realm whose bodies are staged by hand: who is live, what their body is at, where they stand from the player. */
function stage(n = 8) {
  const g = peopled(n);
  const live = new Set<AgentState>();
  const bodies = new Map<AgentState, Body>();
  g.sim.folk!.live = (a) => live.has(a);
  g.sim.folk!.body = (a) => bodies.get(a);
  /** `dx, dy` tiles from the player: online, live, unhurt, standing with nothing to do. */
  const at = (a: AgentState, dx: number, dy = 0) => {
    a.x = g.p.x + dx;
    a.y = g.p.y + dy;
    g.sim.setOnline(a, true);
    g.sim.grid.move(a);
    live.add(a);
    const r = g.sim.runtimeOf(a);
    a.hp = r.stats.maxHp;
    r.path = [];
    r.target = null;
    r.node = null;
  };
  const walk = (a: AgentState, dx: number) => {
    a.x += dx;
    g.sim.grid.move(a);
    g.sim.runtimeOf(a).path = [[Math.floor(a.x), Math.floor(a.y)]];
  };
  return { g, live, bodies, at, walk, enc: new FolkEncoder(g), a: g.sim.agents };
}

/** A page's game of the realm: no adventurers of its own. */
function page(): Game {
  const cfg = harnessRealm();
  const g = new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
  g.wallClock = () => 1_800_000_000_000;
  return g;
}

/** The realm's list as the server tells it (`gs.folk`). */
const rowsOf = (g: Game): RosterRow[] =>
  g.sim.agents.map((a) => [num(a), a.name, a.personality, levelForXp(a.xp.combat), totalLevel(a.xp), a.gold, a.kills, a.deepest ?? 0, a.online ? 1 : 0, 'idle', 'Brindlehollow']);

/** An add row at tile (x, y), standing unless told otherwise. */
const addRow = (n: number, x: number, y: number, o: { name?: string; level?: number; doing?: 0 | 1 | 2 | 3 | 4; to?: number; weapon?: string | 0; rarity?: number; helm?: 0 | 1 } = {}): FolkAdd => [
  n,
  o.name ?? `Walker${n}`,
  x * Q,
  y * Q,
  100,
  o.level ?? 3,
  o.doing ?? 0,
  o.to ?? 0,
  '#8b2e2e',
  '#2b1d0e',
  '#f1c6a5',
  o.weapon ?? 0,
  o.rarity ?? 0,
  o.helm ?? 0,
];

describe('R2-live: bodies on the wire', () => {
  it('a snapshot of a peopled realm is taken by a page, and one without adventurers has no fk', () => {
    const g = peopled(20);
    const v = new RealmView();
    v.apply({ t: 'snap', d: JSON.parse(JSON.stringify(new ViewEncoder(g, () => ({})).snap())) });
    expect(v.snaps).toBe(1);
    g.sim.folk = null;
    expect(new ViewEncoder(g, () => ({})).snap().fk).toBeUndefined();
  });

  it('who comes within VIEW_R is added with name, look and gear; past VIEW_LEAVE they are dropped; only live, online ones are sent', () => {
    const s = stage();
    const [a, b, c, d] = s.a;
    a.gear = { weapon: makeItem(new RNG(3), 'bow', 0, 1, 3), head: makeItem(new RNG(4), 'helm', 0, 1, 0) };
    s.at(a, VIEW_R - 1);
    s.at(b, VIEW_R + 1);
    s.at(c, 10);
    s.live.delete(c);
    s.at(d, 12);
    d.online = false; // (still binned: the encoder's own check is what keeps them out)
    a.hp = s.g.sim.stats(a).maxHp / 2;
    expect(s.enc.diff(false)).toEqual({
      a: [[num(a), a.name, Math.round(a.x * Q), Math.round(a.y * Q), 50, s.g.sim.combatLevel(a), 0, 0, a.look.tunic, a.look.hair, a.look.skin, 'bow', 3, 1, 1]],
    });
    // coming within VIEW_R adds them
    s.at(b, VIEW_R - 1);
    expect(s.enc.diff(false)!.a!.map((r) => r[0])).toEqual([num(b)]);
    // between VIEW_R and VIEW_LEAVE a known one stays
    s.at(a, VIEW_LEAVE - 1);
    const kept = s.enc.diff(false);
    expect(kept?.d).toBeUndefined();
    expect(kept?.a).toBeUndefined();
    s.at(a, VIEW_LEAVE + 1);
    expect(s.enc.diff(false)!.d).toEqual([num(a)]);
    // once dropped, VIEW_R again
    s.at(a, VIEW_R + 1);
    expect(s.enc.diff(false)).toBeNull();
    // no longer live, or gone offline: dropped
    s.live.delete(b);
    expect(s.enc.diff(false)!.d).toEqual([num(b)]);
    s.at(b, 5);
    s.enc.diff(false);
    b.online = false;
    expect(s.enc.diff(false)!.d).toEqual([num(b)]);
  });

  it('a body that stands still sends nothing; one that walks sends one u row a send; beyond NEAR_R every other send', () => {
    const s = stage();
    const [a, b] = s.a;
    s.at(a, 5);
    s.at(b, NEAR_R + 10);
    expect(s.enc.diff(false)!.a).toHaveLength(2);
    for (let i = 0; i < 3; i++) expect(s.enc.diff(false)).toBeNull();
    for (let i = 0; i < 4; i++) {
      s.walk(a, 0.25);
      expect(s.enc.diff(false)).toEqual({ u: [[num(a), Math.round(a.x * Q), Math.round(a.y * Q), 100, 1, 0]] });
    }
    s.g.sim.runtimeOf(a).path = [];
    expect(s.enc.diff(false)!.u).toEqual([[num(a), Math.round(a.x * Q), Math.round(a.y * Q), 100, 0, 0]]);
    const sent: boolean[] = [];
    for (let i = 0; i < 6; i++) {
      s.walk(b, 0.25);
      const m = s.enc.diff(false);
      sent.push(!!m);
      // (the send left out is made up: the row carries where they are now)
      if (m) expect(m.u).toEqual([[num(b), Math.round(b.x * Q), Math.round(b.y * Q), 100, 1, 0]]);
    }
    expect(sent.filter(Boolean)).toHaveLength(3);
    for (let i = 1; i < sent.length; i++) expect(sent[i]).toBe(!sent[i - 1]);
  });

  it('a keyframe names everyone in view, and the page drops who is not in it', () => {
    const s = stage();
    const [a, b] = s.a;
    s.at(a, 5);
    s.at(b, 30);
    const both = [num(a), num(b)].sort();
    const first = s.enc.diff(false)!;
    const key = s.enc.diff(true)!;
    expect(key.all).toBe(1);
    expect(key.a).toBeUndefined();
    expect(key.u!.map((r) => r[0]).sort()).toEqual(both);
    // a snapshot forgets what was sent: everyone in full again
    const snap = s.enc.diff(true, true)!;
    expect(snap.all).toBe(1);
    expect(snap.u).toBeUndefined();
    expect(snap.a!.map((r) => r[0]).sort()).toEqual(both);

    const g = page();
    const v = new FolkView();
    v.apply(first, 10);
    v.step(g, 10, 0.016);
    const pa = g.sim.byId(a.id)!;
    const pb = g.sim.byId(b.id)!;
    expect(pb.x).toBeCloseTo(b.x, 1);
    // (no `d`: the keyframe alone drops who it does not name)
    v.apply({ all: 1, u: key.u!.filter((r) => r[0] === num(a)) }, 15);
    v.step(g, 15, 0.016);
    expect([pb.x, pb.y]).toEqual([OFF, OFF]);
    expect(pa.x).toBeCloseTo(a.x, 1);

    // nobody in view: a keyframe still says so, a plain send says nothing
    s.live.clear();
    s.enc.diff(false);
    expect(s.enc.diff(true)).toEqual({ all: 1 });
    expect(s.enc.diff(false)).toBeNull();
    v.apply({ all: 1 }, 20);
    v.step(g, 20, 0.016);
    expect([pa.x, pa.y]).toEqual([OFF, OFF]);
  });

  it('the page draws them between two positions, INTERP_S in the past, at walking pace, with rt.path set while they walk', () => {
    const g = page();
    const v = new FolkView();
    // 4 tiles a second: half a tile every eighth of a second
    v.apply({ a: [addRow(1, 100, 100, { doing: 1 })] }, 10);
    v.apply({ u: [[1, 100.5 * Q, 100 * Q, 100, 1, 0]] }, 10.125);
    v.apply({ u: [[1, 101 * Q, 100 * Q, 100, 1, 0]] }, 10.25);
    const now = 10.28;
    v.step(g, now - INTERP_S, 1 / 60);
    const a = g.sim.byId('a1')!;
    expect(a.x).toBeCloseTo(100.5 + 4 * (now - INTERP_S - 10.125), 6);
    expect(a.y).toBe(100);
    const r = g.sim.runtimeOf(a);
    expect(r.path).toEqual([[101, 100]]);
    const path = r.path;
    for (let t = now - INTERP_S + 1 / 60; t < 10.25; t += 1 / 60) {
      const was = a.x;
      v.step(g, t, 1 / 60);
      expect(a.x - was).toBeCloseTo(4 / 60, 6);
    }
    expect(r.path).toBe(path);
    // held at the newest position, and never behind the older one
    v.step(g, 10.6, 1 / 60);
    expect(a.x).toBe(101);
    v.step(g, 10, 1 / 60);
    expect(a.x).toBe(100.5);
    // a row that moves nobody (health) leaves the way they are on as it was
    v.apply({ u: [[1, 101 * Q, 100 * Q, 50, 1, 0]] }, 10.3);
    v.step(g, 10.1875, 1 / 60);
    expect(a.x).toBeCloseTo(100.75, 6);
    expect(a.hp).toBeCloseTo(g.sim.stats(a).maxHp / 2, 6);
    // they stop: no path, and nothing new is made for who stands still
    v.apply({ u: [[1, 101 * Q, 100 * Q, 100, 0, 0]] }, 10.375);
    v.step(g, 10.4, 1 / 60);
    expect(r.path).toEqual([]);
    const still = r.path;
    v.step(g, 10.5, 1 / 60);
    expect(r.path).toBe(still);
  });

  it('fighting: rt.target is the page\'s own monster of that id (null when it is not there); gathering: rt.node is the node on that tile', () => {
    // what the server says they are doing
    const s = stage();
    const [a] = s.a;
    s.at(a, 5);
    s.enc.diff(false);
    const rt = s.g.sim.runtimeOf(a);
    const said = () => {
      const [, , , , doing, to] = s.enc.diff(true)!.u![0];
      return [doing, to];
    };
    const node = { x: 7, y: 9 } as NonNullable<typeof rt.node>;
    rt.target = { id: 9, dead: false } as Monster;
    rt.node = node;
    expect(said()).toEqual([2, 9]);
    rt.target.dead = true;
    expect(said()).toEqual([3, 9 * s.g.world.mapW + 7]);
    rt.path = [[1, 1]];
    expect(said()).toEqual([1, 0]);
    rt.path = [];
    rt.node = null;
    const body = { act: 'craft', phase: 'work' } as Body;
    s.bodies.set(a, body);
    expect(said()).toEqual([4, 0]);
    body.act = 'trade';
    expect(said()).toEqual([4, 0]);
    body.phase = 'go';
    expect(said()).toEqual([0, 0]);
    body.phase = 'work';
    body.act = 'fight';
    expect(said()).toEqual([0, 0]);

    // what the page makes of it
    const g = page();
    const v = new FolkView();
    const foe = { id: 42, x: 101, y: 100, size: 1, hp: 30, dead: false } as Monster;
    g.monsters = [{ id: 41, x: 101, y: 100, dead: false } as Monster, foe];
    v.apply({ a: [addRow(1, 100, 100, { doing: 2, to: 42, weapon: 'sword' })] }, 10);
    v.step(g, 10, 0.1);
    const r = g.sim.runtimeOf(g.sim.byId('a1')!);
    expect(r.target).toBe(foe);
    expect(r.node).toBeNull();
    // their weapon strikes as the foe is hurt (not on a rhythm of its own), and once more as it dies
    const every = r.stats.atkInterval;
    v.step(g, 10, every);
    expect(r.timer).toBeLessThan(0);
    foe.hp = 21;
    v.step(g, 10, 0.1);
    expect(r.timer).toBe(every);
    v.step(g, 10, 0.1);
    expect(r.timer).toBeCloseTo(every - 0.1, 6);
    v.step(g, 10, every);
    g.monsters = [];
    v.step(g, 10, 0.1);
    expect(r.target).toBeNull();
    expect(r.timer).toBe(every);

    const n = g.world.nodesIn(g.p.x - 48, g.p.y - 48, g.p.x + 48, g.p.y + 48)[0];
    expect(n).toBeDefined();
    v.apply({ u: [[1, 100 * Q, 100 * Q, 100, 3, n.y * g.world.mapW + n.x]] }, 11);
    v.step(g, 11, 0.1);
    expect(r.node).toBe(n);
    expect(r.target).toBeNull();
    v.apply({ u: [[1, 100 * Q, 100 * Q, 100, 0, 0]] }, 12);
    v.step(g, 12, 0.1);
    expect(r.node).toBeNull();
  });

  it('the realm\'s list becomes g.s.agents: the online count, names and levels are the server\'s; who is out of view stands at OFF', () => {
    const s = peopled(12); // (a few more may have arrived in their six quiet hours)
    s.sim.setOnline(s.sim.agents[0], true);
    s.sim.setOnline(s.sim.agents[1], false);
    const rows = rowsOf(s);
    const g = page();
    const v = new FolkView();
    v.roster(g, rows);
    expect(g.sim.agents).toBe(g.s.agents);
    expect(g.sim.agents.map((a) => a.id)).toEqual(s.sim.agents.map((a) => a.id));
    expect(g.sim.onlineCount()).toBe(s.sim.onlineCount());
    expect(g.sim.online().map((a) => a.name)).toEqual(s.sim.online().map((a) => a.name));
    for (const want of s.sim.agents) {
      const a = g.sim.byId(want.id)!;
      expect([a.name, a.personality, a.gold, a.kills, a.deepest, a.online]).toEqual([want.name, want.personality, want.gold, want.kills, want.deepest ?? 0, want.online]);
      expect(g.sim.combatLevel(a)).toBe(s.sim.combatLevel(want));
      expect(totalLevel(a.xp)).toBe(totalLevel(want.xp));
      expect([a.x, a.y, a.task.kind]).toEqual([OFF, OFF, 'idle']);
      expect([a.bag, a.beliefs, a.bonds]).toEqual([{}, {}, {}]);
    }
    // the same list again says nothing new
    const took = vi.spyOn(g.sim, 'mirrorAgents');
    v.roster(g, rows);
    expect(took).not.toHaveBeenCalled();
    // who the list no longer names is gone; a row for another player is not built
    v.roster(g, [...rows.slice(1), [-1, 'Elsewhere', 'casual', 3, 20, 0, 0, 0, 1, 'idle', 'Brindlehollow'] satisfies RosterRow]);
    expect(g.sim.agents).toHaveLength(rows.length - 1);
    expect(g.sim.byId(s.sim.agents[0].id)).toBeUndefined();
    expect(g.sim.byId('a-1')).toBeUndefined();
  });

  it("folkWhere says where the last list put an adventurer; a dash for one it did not tell of", () => {
    const s = peopled(4);
    const rows = rowsOf(s);
    const [a, b] = s.sim.agents;
    const g = page();
    const v = new FolkView();
    expect(folkWhere(g, a.id)).toBe('—');
    rows[1][10] = '';
    v.roster(g, rows);
    expect([folkWhere(g, a.id), folkWhere(g, b.id), folkWhere(g, 'a999')]).toEqual(['Brindlehollow', '—', '—']);
    // the next list moves them on, and forgets who it no longer names
    v.roster(g, [[...rows[1].slice(0, 10), 'The North Road'] as RosterRow]);
    expect([folkWhere(g, a.id), folkWhere(g, b.id)]).toEqual(['—', 'The North Road']);
    v.roster(g, undefined);
    expect(folkWhere(g, b.id)).toBe('—');
  });

  it('agentProfile and activityText work for every one of them; none throws', () => {
    const s = peopled(20);
    s.sim.setOnline(s.sim.agents[0], true);
    s.sim.setOnline(s.sim.agents[1], false);
    const g = page();
    const v = new FolkView();
    v.roster(g, rowsOf(s));
    // one of them in view, one an arrival the list has not named
    v.apply({ a: [addRow(num(s.sim.agents[0]), Math.floor(g.p.x), Math.floor(g.p.y), { weapon: 'bow', helm: 1 }), addRow(999, Math.floor(g.p.x) + 2, Math.floor(g.p.y))] }, 10);
    v.step(g, 10, 0.016);
    expect(g.sim.agents).toHaveLength(s.sim.agents.length + 1);
    for (const a of g.sim.agents) {
      const card = agentProfile(g, a);
      expect(card.name).toBe(a.name);
      expect(card.total).toBe(totalLevel(a.xp));
      expect(activityText(g, a)).toBe(card.activity);
      if (a.online) expect(card.activity).not.toBe('Offline');
      else expect(card.activity).toBe('Offline');
      expect(card.activity).not.toBe('');
    }
  });

  it('a fresh list keeps the ghost objects of those already known (same reference), their place and their look', () => {
    const s = peopled(6);
    const [w] = s.sim.agents;
    const rows = rowsOf(s);
    const g = page();
    const v = new FolkView();
    v.roster(g, rows);
    const a = g.sim.byId(w.id)!;
    const bare = g.sim.stats(a).maxHp;
    v.apply({ a: [addRow(num(w), 100, 100, { weapon: 'bow', rarity: 2, helm: 1 })] }, 10);
    v.step(g, 10, 0.016);
    expect(a.look).toEqual({ tunic: '#8b2e2e', hair: '#2b1d0e', skin: '#f1c6a5' });
    expect([a.gear.weapon?.base, a.gear.weapon?.rarity, a.gear.head?.base]).toEqual(['bow', 2, 'helm']);
    // their stats are worked out from what they now wear
    expect(g.sim.stats(a).maxHp).toBe(computeStats(a.xp, a.gear).maxHp);
    expect(g.sim.stats(a).maxHp).toBeGreaterThan(bare);
    const { look, gear } = a;

    const combat = levelForXp(w.xp.combat) + 5;
    const next: RosterRow[] = rows.map((r) => (r[0] === num(w) ? [r[0], r[1], r[2], combat, r[4] + 5, r[5] + 7, r[6], r[7], r[8], 'craft', r[10]] : [...r]));
    v.roster(g, next);
    expect(g.sim.byId(w.id)).toBe(a);
    expect([a.x, a.y]).toEqual([100, 100]);
    expect(a.look).toBe(look);
    expect(a.gear).toBe(gear);
    expect([a.gold, g.sim.combatLevel(a), a.task.kind]).toEqual([w.gold + 7, combat, 'craft']);
    expect(g.sim.stats(a).maxHp).toBe(computeStats(a.xp, a.gear).maxHp);
    v.step(g, 11, 0.016);
    expect([a.x, a.y, a.look, a.gear]).toEqual([100, 100, look, gear]);
  });

  it('someone who is in fk and not yet in the list is there all the same (an arrival)', () => {
    const s = peopled(4);
    const rows = rowsOf(s);
    const g = page();
    const v = new FolkView();
    v.roster(g, rows);
    // (a row below 0 is another player's, later: taken for nothing)
    expect(() => {
      v.apply({ a: [addRow(-1, 90, 90), addRow(999, 100, 100, { name: 'Newcomer', level: 7 })] }, 10);
      v.apply({ u: [[-1, 91 * Q, 90 * Q, 100, 1, 0]], d: [-2] }, 10.1);
      v.step(g, 10.1, 0.016);
    }).not.toThrow();
    expect(g.sim.byId('a-1')).toBeUndefined();
    const a = g.sim.byId('a999')!;
    expect([a.name, g.sim.combatLevel(a), a.x, a.y, a.online]).toEqual(['Newcomer', 7, 100, 100, true]);
    expect(g.s.agents).toContain(a);
    expect(g.sim.agents).toHaveLength(rows.length + 1);
    expect(g.sim.online()).toContain(a);
    // a list made before they came does not take them out of view
    v.roster(g, [...rows]);
    v.step(g, 10.2, 0.016);
    expect(g.sim.byId('a999')).toBe(a);
    // the list that names them keeps the same one
    v.roster(g, [...rows, [999, 'Newcomer', 'hunter', 7, 30, 12, 1, 0, 1, 'fight', 'Brindlehollow'] satisfies RosterRow]);
    expect(g.sim.byId('a999')).toBe(a);
    expect([a.personality, a.gold, a.x, a.y]).toEqual(['hunter', 12, 100, 100]);
    expect(g.sim.agents).toHaveLength(rows.length + 1);
  });

  it("a snapshot of a realm that has none now takes the last one's adventurers, bodies and market parts away", () => {
    const s = stage(6);
    s.at(s.a[0], 5);
    const g = page();
    const v = new RealmView();
    bindGame(g, v, { send: () => {} });
    const snap = (gs: Record<string, unknown>, folk = true) => {
      const f = s.g.sim.folk;
      if (!folk) s.g.sim.folk = null;
      const d = JSON.parse(JSON.stringify(new ViewEncoder(s.g, () => ({}), {}, { mirror: () => gs }).snap()));
      s.g.sim.folk = f;
      v.apply({ t: 'snap', d });
      v.folk.step(g, d.time, 0.016);
    };
    const market = (orders: unknown[]) => ({ ...newMarket(), orders });
    snap({ market: market([]), 'mo.log_oak': [[1, 'a1', 1, 5, 2, 0]], 'mo.old': [[2, 'a1', 1, 5, 2, 0]], folk: rowsOf(s.g) });
    expect(g.s.market.orders.map((o) => o.id)).toEqual([1, 2]);
    expect(g.s.agents).toHaveLength(s.a.length);
    // the same realm after a restart: a part it no longer knows does not live on in the book
    snap({ market: market([]), 'mo.log_oak': [[1, 'a1', 1, 5, 2, 0]], folk: rowsOf(s.g) });
    expect(g.s.market.orders.map((o) => o.id)).toEqual([1]);
    // and one that keeps no adventurers: its whole market stands, nobody is left
    const own = { id: 9, owner: 'player', side: 'sell', mat: 'log_oak', price: 3, qty: 1, created: 0 };
    snap({ market: market([own]) }, false);
    expect(g.s.market.orders).toEqual([own]);
    expect(Object.keys(v.gs)).toEqual(['market']);
    expect(g.s.agents).toEqual([]);
    expect(g.sim.onlineCount()).toBe(0);
  });

  describe('other players', () => {
    /** A realm (no adventurers unless told) with Wick, whose view it is, and Bryn four tiles east. */
    function two(folk = false) {
      const s = stage(4);
      if (!folk) s.g.sim.folk = null;
      const at = { x: s.g.p.x, y: s.g.p.y };
      const wick = s.g.addActor('p_w', 'p:1', { ...harnessState('Wick', 1).player, ...at });
      const bryn = s.g.addActor('p_b', 'p:2', { ...harnessState('Bryn', 2).player, x: at.x + 4, y: at.y });
      const say = (all = false) => s.g.withActor(wick, () => s.enc.diff(all));
      return { ...s, wick, bryn, say };
    }

    it('one in view is told with name, level, look, weapon and helm, never the viewer nor one in the Stair; what they put on is told anew', () => {
      const { g, wick, bryn, say } = two();
      bryn.ch.equip = { weapon: makeItem(new RNG(3), 'bow', 0, 1, 3), head: makeItem(new RNG(4), 'helm', 0, 1, 0) };
      bryn.ch.hp = bryn.rt.stats.maxHp / 2;
      const row = say()!.a!;
      expect(row).toEqual([[-2, 'Bryn', Math.round(bryn.ch.x * Q), Math.round(bryn.ch.y * Q), 50, levelForXp(bryn.ch.xp.combat), 0, 0, '#2e5a8b', '#6b4423', '#f1c6a5', 'bow', 3, 1, 1]]);
      expect(say()).toBeNull();
      // each sees the other, and not themselves
      expect(g.withActor(bryn, () => new FolkEncoder(g).diff(true, true))!.a!.map((r) => r[0])).toEqual([-1]);
      bryn.ch.equip = {};
      expect(say()!.a!.map((r) => [r[0], r[11], r[13]])).toEqual([[-2, 0, 0]]);
      // they walk, fight, gather
      bryn.rt.moving = true;
      bryn.ch.x += 0.5;
      expect(say()!.u).toEqual([[-2, Math.round(bryn.ch.x * Q), Math.round(bryn.ch.y * Q), 50, 1, 0]]);
      bryn.rt.moving = false;
      bryn.rt.action = { type: 'attack', monster: { id: 77, dead: false } as Monster };
      expect(say()!.u![0].slice(4)).toEqual([2, 77]);
      bryn.rt.action = null;
      say();
      bryn.rt.delve = {} as never;
      expect(say()!.d).toEqual([-2]);
      bryn.rt.delve = null;
      expect(say()!.a).toHaveLength(1);
      bryn.ch.x = wick.ch.x + VIEW_LEAVE + 1;
      expect(say()!.d).toEqual([-2]);
      expect(say()).toBeNull();
      // gone from the realm (their seat was given up): dropped, though nobody else is left to tell of
      bryn.ch.x = wick.ch.x;
      say();
      g.removeActor('p_b');
      expect(say()!.d).toEqual([-2]);
    });

    it('the page draws them between two positions, and counts, lists and clicks them nowhere', () => {
      const s = two(true);
      s.at(s.a[0], 6);
      const g = page();
      const v = new RealmView();
      v.folk.roster(g, rowsOf(s.g));
      const count = [g.s.agents.length, g.sim.onlineCount()];
      s.bryn.ch.equip.weapon = makeItem(new RNG(3), 'bow', 0, 1, 3);
      v.folk.apply(JSON.parse(JSON.stringify(s.say())), 10);
      s.bryn.rt.moving = true;
      s.bryn.ch.x += 1;
      v.folk.apply(JSON.parse(JSON.stringify(s.say())), 10.25);
      v.folk.step(g, 10.125, 0.016);
      const [b] = othersOf(g);
      expect(othersOf(g)).toHaveLength(1);
      expect([b.id, b.name, b.gear.weapon?.base]).toEqual(['p:2', 'Bryn', 'bow']);
      expect(b.x).toBeCloseTo(s.bryn.ch.x - 0.5, 1);
      expect(g.sim.rt.get('p:2')!.path).toHaveLength(1);
      expect(b.hp).toBeCloseTo(g.sim.stats(b).maxHp, 6);
      // the same figure from frame to frame
      v.folk.step(g, 10.2, 0.016);
      expect(othersOf(g)[0]).toBe(b);
      // no adventurer of the realm
      expect([g.s.agents.length, g.sim.onlineCount()]).toEqual(count);
      expect(g.sim.byId('p:2')).toBeUndefined();
      expect(g.sim.grid.near(b.x, b.y, 2, [])).not.toContain(b);
      expect(clickIntent(g, v, b.x, b.y).t).toBe('walk');
      // the realm's next list leaves them standing; they leave, and nothing of them stays
      v.folk.roster(g, rowsOf(s.g));
      v.folk.step(g, 10.3, 0.016);
      expect(othersOf(g)[0]).toBe(b);
      v.folk.apply({ d: [-2] }, 11);
      v.folk.step(g, 11, 0.016);
      expect(othersOf(g)).toEqual([]);
      expect(g.sim.rt.has('p:2')).toBe(false);
    });
  });

  it('budget: 25 bodies in view cost under 8 kB/s', () => {
    const s = stage(40);
    const some = s.a.slice(0, 25);
    some.forEach((a, i) => s.at(a, -12 + 6 * (i % 5), -12 + 6 * Math.floor(i / 5)));
    const sends = 20 * SEND_HZ;
    let bytes = JSON.stringify(s.enc.diff(true, true)).length;
    let rows = 0;
    let rowBytes = 0;
    for (let k = 1; k <= sends; k++) {
      // all of them near and walking at 4 tiles a second (there and back)
      const dir = Math.floor((k - 1) / (2 * SEND_HZ)) % 2 ? -1 : 1;
      for (const a of some) s.walk(a, (dir * 4) / SEND_HZ);
      const m: FolkMsg | null = s.enc.diff(k % KEY_EVERY === 0);
      expect(m?.u).toHaveLength(25);
      bytes += JSON.stringify(m).length;
      rows += 25;
      rowBytes += JSON.stringify(m!.u).length;
    }
    const perSecond = bytes / (sends / SEND_HZ);
    console.info(`fk: ${Math.round(perSecond)} B/s for 25 walking bodies, ${(rowBytes / rows).toFixed(1)} B a row`);
    expect(perSecond).toBeLessThan(8000);
  });
});
