// S3.5b (docs/design/server-s3.md "Build plan S3.5b" §3): a player's page against a real host, with the switch flipped. The
// page is a Game of the realm's seed bound as main.ts binds it; what the socket would send goes through JSON into its view
// (tests/s36-kit.ts `viewer`), and its ops go to the host.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STRUCT } from '../src/data/homestead';
import { REALM_OPEN } from '../src/data/realmclosed';
import type { Actor } from '../src/game/actor';
import { croftOwners, shownCroft } from '../src/game/croftvisit';
import { Game } from '../src/game/game';
import type { HomesteadSave } from '../src/game/homestead';
import { addMat } from '../src/game/inventory';
import { act } from '../src/game/ops';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmView, bindGame } from '../src/net/realmview';
import type { RealmHost } from '../server/realm';
import { BRYN, CLOCK, WICK, as, layOut, open, put, v1, viewer, type Opened } from './s36-kit';

const dirs: string[] = [];
const hosts: Opened[] = [];
afterEach(async () => {
  REALM_OPEN.croft = false;
  for (const o of hosts.splice(0)) await o.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** The S2 fixture's realm with the plot on its map, Wick and Bryn both in it. */
async function two(): Promise<Opened> {
  REALM_OPEN.croft = true;
  const d = mkdtempSync(join(tmpdir(), 'hm-s35bp-'));
  dirs.push(d);
  await layOut(d, v1());
  const o = await open(d);
  hosts.push(o);
  await o.host.join(WICK, 'Wick');
  await o.host.join(BRYN, 'Bryn');
  return o;
}
const croft = (h: RealmHost, pid: string) => (h as unknown as { seats: { in: Map<string, { actor: Actor }> } }).seats.in.get(pid)!.actor.mine.homestead;
/** The player stands in the yard, with gold and the storehouse's goods. */
const atHome = (h: RealmHost, pid: string) => {
  const c = h.game.world.croft!;
  put(h, pid, c.gx, c.by + 4);
  as(h, pid, (g: Game) => {
    g.p.gold = 60_000;
    g.p.inv = g.p.inv.map(() => null);
    for (const m of STRUCT.storehouse.levels[0].mats) addMat(g.p.inv, m.id, m.qty);
  });
};
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** The page of `pid`: joined, bound and settled. `flow` runs a few seconds of the realm, the page taking every send. */
function page(h: RealmHost, pid: string) {
  const socket = viewer(h, pid);
  const view = new RealmView();
  view.apply({ t: 'snap', d: wire(socket.snap()) });
  const cfg = harnessRealm();
  expect([cfg.seed, cfg.genVersion]).toEqual([h.config.seed, h.config.genVersion]);
  const state = harnessState(view.player!.name);
  state.player = view.player!;
  state.time = view.time;
  const g = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
  g.wallClock = () => CLOCK;
  let seq = 0;
  bindGame(g, view, {
    send: (it) => void h.intent(pid, it),
    op: (o, a, x) => {
      view.pend(++seq, o);
      const r = h.op(pid, o, wire(a), x && wire(x));
      socket.touch();
      view.apply({ t: 'ack', d: r.err ? { s: seq, ok: false, err: r.err, msg: r.msg } : { s: seq, ok: true } });
      return true;
    },
  });
  const flow = (sends = 24) => {
    for (let i = 0; i < sends; i++) {
      view.apply({ t: 'd', d: wire(socket.frame()) });
      g.update(1 / 10);
    }
  };
  flow();
  /** How often the page has said its croft changed, from now on. */
  const said = () => {
    let n = 0;
    g.on('homestead', () => n++);
    return () => n;
  };
  return { g, view, flow, said };
}

describe('the page against a real host (the switch flipped)', () => {
  it("a claim by op reaches the page's g.s.homestead, and the page emits 'homestead' once", async () => {
    const o = await two();
    atHome(o.host, WICK);
    const p = page(o.host, WICK);
    const times = p.said();
    expect(p.g.s.homestead).toBeUndefined();
    act(p.g, 'homeClaim');
    p.flow();
    expect(croft(o.host, WICK)).toBeDefined();
    expect(p.g.s.homestead).toEqual(wire(croft(o.host, WICK)));
    expect(times()).toBe(1);
    expect([p.view.pending.size, p.view.refused, p.view.gaps]).toEqual([0, {}, 0]);
    expect(o.errors).toEqual([]);
  }, 60_000);

  it("homeLook: shownCroft gives the other's face; one's own g.s.homestead untouched", async () => {
    const o = await two();
    const h = o.host;
    for (const pid of [WICK, BRYN]) atHome(h, pid);
    expect(h.op(WICK, 'homeClaim', [])).toEqual({ err: null });
    expect(h.op(WICK, 'homeBuild', ['storehouse'])).toEqual({ err: null });
    const p = page(h, BRYN);
    expect(h.op(BRYN, 'homeClaim', [])).toEqual({ err: null });
    p.flow();
    const own = wire(p.g.s.homestead) as HomesteadSave;
    expect(own).toEqual(wire(croft(h, BRYN)));
    expect([croftOwners(p.g), shownCroft(p.g).owner, shownCroft(p.g).home]).toEqual([['Wick'], null, p.g.s.homestead]);
    const times = p.said();
    act(p.g, 'homeLook', 'Wick');
    p.flow();
    const shown = shownCroft(p.g);
    expect(shown.owner).toBe('Wick');
    expect(shown.home).toMatchObject({ at: croft(h, WICK)!.at, lv: { storehouse: 1 }, store: {}, ready: {} });
    expect(shown.home).not.toBe(p.g.s.homestead);
    expect(p.g.s.homestead).toEqual(own);
    expect(times()).toBe(1);
    // (null: back to one's own)
    act(p.g, 'homeLook', null);
    p.flow();
    expect(shownCroft(p.g).owner).toBeNull();
    expect(shownCroft(p.g).home).toBe(p.g.s.homestead);
    expect(p.g.s.homestead).toEqual(own);
    expect(times()).toBe(2);
    expect(p.view.refused).toEqual({});
    expect(o.errors).toEqual([]);
  }, 60_000);

  it('the other builds while looked at: the face follows', async () => {
    const o = await two();
    const h = o.host;
    for (const pid of [WICK, BRYN]) atHome(h, pid);
    expect(h.op(WICK, 'homeClaim', [])).toEqual({ err: null });
    const p = page(h, BRYN);
    act(p.g, 'homeLook', 'Wick');
    p.flow();
    expect([shownCroft(p.g).owner, shownCroft(p.g).home!.lv]).toEqual(['Wick', {}]);
    const times = p.said();
    expect(h.op(WICK, 'homeBuild', ['storehouse'])).toEqual({ err: null });
    p.flow();
    expect([shownCroft(p.g).owner, shownCroft(p.g).home!.lv]).toEqual(['Wick', { storehouse: 1 }]);
    expect(times()).toBe(1);
    expect(p.g.s.homestead).toBeUndefined();
    expect(o.errors).toEqual([]);
  }, 60_000);

  it("a step away: shownCroft is one's own", async () => {
    const o = await two();
    const h = o.host;
    for (const pid of [WICK, BRYN]) atHome(h, pid);
    expect(h.op(WICK, 'homeClaim', [])).toEqual({ err: null });
    const p = page(h, BRYN);
    expect(h.op(BRYN, 'homeClaim', [])).toEqual({ err: null });
    p.flow();
    act(p.g, 'homeLook', 'Wick');
    p.flow();
    expect(shownCroft(p.g).owner).toBe('Wick');
    const c = h.game.world.croft!;
    put(h, BRYN, c.gx, c.gy + 30);
    p.flow();
    expect(shownCroft(p.g).owner).toBeNull();
    expect(shownCroft(p.g).home).toBe(p.g.s.homestead);
    expect(p.g.s.homestead).toEqual(wire(croft(h, BRYN)));
    expect(croftOwners(p.g)).toEqual([]);
    // back at the plot the look is over: one's own still, the other there to look at again
    put(h, BRYN, c.gx, c.by + 4);
    p.flow();
    expect([shownCroft(p.g).owner, croftOwners(p.g)]).toEqual([null, ['Wick']]);
    expect(o.errors).toEqual([]);
  }, 60_000);

  it("the page's walkable() equals the host's on the plot and 2 tiles round it", async () => {
    const o = await two();
    const h = o.host;
    atHome(h, WICK);
    const p = page(h, WICK);
    const c = h.game.world.croft!;
    expect(p.g.world.croft).toEqual(c);
    const read = (g: Game) => {
      const rows: string[] = [];
      for (let y = c.by - 2; y <= c.by + c.h + 1; y++) {
        let row = '';
        for (let x = c.bx - 2; x <= c.bx + c.w + 1; x++) row += g.world.walkable(x, y) ? '.' : '#';
        rows.push(row);
      }
      return rows;
    };
    const host = read(h.game);
    expect(read(p.g)).toEqual(host);
    // (not vacuous: the fence stands, the gate and the yard are open)
    expect([p.g.world.walkable(c.bx, c.by), p.g.world.walkable(c.gx, c.gy), p.g.world.walkable(c.gx, c.by + 4)]).toEqual([false, true, true]);
    expect(host.join('').split('#').length - 1).toBeGreaterThan(2 * c.w);
    expect(o.errors).toEqual([]);
  }, 60_000);
});
