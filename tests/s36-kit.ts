// S3.6 tests' shared staging (docs/design/server-s3.md "Build plan S3.6"): a data folder laid out from the fixture of a
// realm the S2 host wrote (tests/fixtures/realm-v1.json: Wick, who has played and owns everything the realm kept for
// "the player", and Bryn, who came for ten minutes), hosts opened on it with no loop, and one client's view of a host,
// frame by frame, as server/realmws.ts makes it. No assertions here.
import { readFileSync } from 'node:fs';
import type { Actor } from '../src/game/actor';
import type { Game } from '../src/game/game';
import { ViewEncoder, type Intent } from '../src/game/realm/wire';
import { RealmHost, type RealmOptions } from '../server/realm';
import { openStorage, type Storage, type StorageDeps } from '../server/storage';

export const WICK = 'p_aaaaaaaaaa';
export const BRYN = 'p_bbbbbbbbbb';
export const CLOCK = 1_800_000_000_000;

export interface V1Docs {
  state: Record<string, any>;
  names: { v: number; names: Record<string, string> };
  players: Record<string, Record<string, any>>;
}
/** The three kinds of document of the S2 realm, a fresh copy each time. */
export const v1 = (): V1Docs => JSON.parse(readFileSync(new URL('./fixtures/realm-v1.json', import.meta.url), 'utf8'));

export const doc = (name: string) => `realms/realm2/${name}`;

/** Writes `docs` into a new data folder. */
export async function layOut(dataDir: string, docs: V1Docs): Promise<void> {
  const st = await openStorage({ dataDir, saveVersionsKeep: 2 });
  await st.writeDoc(doc('state'), docs.state);
  await st.writeDoc(doc('names'), docs.names);
  for (const [pid, d] of Object.entries(docs.players)) await st.writeDoc(doc(`players/${pid}`), d);
  await st.close();
}

export interface Opened {
  storage: Storage;
  host: RealmHost;
  errors: unknown[];
  lines: string[];
  close(): Promise<void>;
}
/** A host on a data folder: no loop (tests tick), chunks made as they are needed, the moon's clock pinned. */
export async function open(dataDir: string, o: Partial<RealmOptions> = {}, deps: StorageDeps = {}): Promise<Opened> {
  const errors: unknown[] = [];
  const lines: string[] = [];
  const storage = await openStorage({ dataDir, saveVersionsKeep: 2 }, deps);
  const host = await RealmHost.open({ storage, log: (l) => lines.push(l), warm: 'none', loop: false, onError: (e) => errors.push(e), ...o });
  host.game.wallClock = () => CLOCK;
  return { storage, host, errors, lines, close: async () => (await host.close(), await storage.close()) };
}

/** `fn` as the player `pid` of this host (S2: the one player always acts). */
export function as<T>(host: RealmHost, pid: string, fn: (g: Game) => T): T {
  const h = host as unknown as { as?: (pid: string, fn: () => T) => T };
  return h.as ? h.as(pid, () => fn(host.game)) : fn(host.game);
}

/**
 * For the tests of one player written before S3.6: between the ticks their player acts (`host.game.p`, `host.game.path`...)
 * from the end of their join to the start of their leave, as on the S2 host. Call it before anyone joins. The ticks, the
 * sends and everyone's saves are the host's own.
 */
export function oneActs(host: RealmHost): RealmHost {
  const g = host.game;
  const h = host as unknown as { seats: { in: Map<string, { actor: Actor }> } };
  const sit = (a: Actor) => {
    g.actor.ch = g.s.player;
    g.actor = a;
    g.s.player = a.ch;
  };
  const join = host.join.bind(host);
  const leave = host.leave.bind(host);
  host.join = async (pid, name) => {
    const ch = await join(pid, name);
    const seat = h.seats.in.get(pid);
    if (seat && g.actor !== seat.actor) sit(seat.actor);
    return ch;
  };
  host.leave = (pid) => {
    if (h.seats.in.has(pid)) sit(g.keeper!);
    return leave(pid);
  };
  return host;
}

/** All the coin, goods and gear of a realm's `state` and its characters, mailboxes and what is on the book, as one line. */
export function wealth(t: { state: Record<string, any>; people: { character: Record<string, any>; world: Record<string, any> }[] }): string {
  let gold = 0;
  const mats: Record<string, number> = {};
  const items: string[] = [];
  const mat = (id: string, q: number) => void (mats[id] = (mats[id] ?? 0) + q);
  const entry = (e: any) => (!e ? 0 : e.kind === 'item' ? items.push(e.item.uid) : mat(e.id, e.qty));
  const box = (m: any) => {
    if (!m) return;
    gold += m.gold;
    for (const [id, q] of Object.entries(m.mats)) mat(id, q as number);
    for (const it of m.items) items.push(it.uid);
  };
  const mk = t.state.market;
  for (const o of mk.orders) o.side === 'buy' ? (gold += o.price * o.qty) : mat(o.mat, o.qty);
  for (const l of mk.listings) items.push(l.item.uid);
  box(mk.mailbox);
  for (const m of Object.values(mk.away ?? {})) box(m);
  for (const { character: c, world } of t.people) {
    gold += c.gold;
    for (const e of [...c.inv, ...c.stash]) entry(e);
    for (const it of Object.values(c.equip)) if (it) items.push((it as any).uid);
    box(world?.mailbox);
  }
  return JSON.stringify([Math.round(gold * 100) / 100, Object.entries(mats).filter(([, q]) => q).sort(), items.sort()]);
}

/** What the socket of `pid` would send: `snap` once, then one `frame` after every second tick. */
export function viewer(host: RealmHost, pid: string) {
  const h = host as unknown as { siteState(pid: string): Record<string, unknown>; mirrorState(pid: string): Record<string, unknown>; chatTail(pid: string): unknown[]; touches: number; touchesOf?(pid: string): number };
  const touches = () => (h.touchesOf ? h.touchesOf(pid) : h.touches);
  const enc = new ViewEncoder(host.game, () => h.siteState(pid), {}, { mirror: () => h.mirrorState(pid), chat: () => h.chatTail(pid) });
  let touched = touches();
  let sends = 0;
  return {
    snap: () => as(host, pid, () => enc.snap()),
    frame(ticks = 2): Record<string, unknown> {
      for (let i = 0; i < ticks; i++) host.tick();
      if (touches() !== touched || ++sends % enc.keyEvery === 0) (touched = touches()), enc.touch();
      const ev = host.takeEvents(pid);
      return as(host, pid, () => enc.delta(ev));
    },
    touch: () => enc.touch(),
  };
}

/** The character stands at (x, y), at rest. */
export function put(host: RealmHost, pid: string, x: number, y: number) {
  as(host, pid, (g) => {
    g.p.x = x + 0.5;
    g.p.y = y + 0.5;
    g.path = [];
    g.action = null;
  });
}
export const intent = (host: RealmHost, pid: string, it: Intent) => host.intent(pid, it);
