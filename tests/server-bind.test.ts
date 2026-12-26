// The page binds after its first snapshot has come (src/main.ts): all of that snapshot must be in its Game at once, not once the
// server next changes something of the same kind (the sites change every few minutes at best).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { RealmView, bindGame, mirroredKeys } from '../src/net/realmview';
import { WICK, as, layOut, open, v1, viewer, type Opened } from './s36-kit';

const undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of undo.splice(0).reverse()) await f();
});
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** The page of Wick (tests/fixtures/realm-v1.json: ruins searched, places found, blocks laid, a mailbox), bound as main.ts does. */
async function joined(folk: number) {
  const dir = mkdtempSync(join(tmpdir(), 'hm-bind-'));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  await layOut(dir, v1());
  const o: Opened = await open(dir, { folk });
  undo.push(() => o.close());
  await o.host.join(WICK, 'Wick');
  as(o.host, WICK, (g) => g.say('Mara', 'Anyone at the forge?', 'world'));
  const socket = viewer(o.host, WICK);
  const view = new RealmView();
  view.apply({ t: 'snap', d: wire(socket.snap()) });
  const cfg = harnessRealm();
  const state = harnessState(view.player!.name);
  state.player = view.player!;
  state.time = view.time;
  const g = new Game(state, undefined, cfg, buildHarnessWorld(cfg, HARNESS_START, view.sites.plan as never));
  bindGame(g, view, { send: () => {} });
  return { o, socket, view, g };
}

describe('the notice board', () => {
  it('is drawn again when what an op changed arrives, and by nothing else', async () => {
    const { view, g } = await joined(0);
    let drawn = 0;
    let due: unknown;
    g.on('contracts', () => ((drawn += 1), (due = g.s.contracts.wildHunt?.due)));
    const hear = (gs: object) => view.apply({ t: 'd', d: { k: view.seq + 1, time: view.time + 0.1, gs } });
    const row = { slot: 1, name: 'A', to: 'gullwick', toName: 'Gullwick', gold: 5 };
    hear({ contracts: { ...wire(g.s.contracts), wildHunt: { due: [row] } } });
    expect([drawn, due]).toEqual([1, [row]]);
    hear({ rivalry: wire(g.s.rivalry ?? null) });
    expect(drawn).toBe(1);
    hear({ contracts: { ...wire(g.s.contracts), wildHunt: {} } });
    expect([drawn, due]).toEqual([2, undefined]);
  });
});

describe('the snapshot a page joins with', () => {
  it('is in its Game as soon as it is bound: the sites, every mirrored key, the mailbox', async () => {
    const { o, view, g } = await joined(0);
    const s = wire(g.s) as unknown as Record<string, unknown>;
    for (const k of ['camps', 'ruins', 'places', 'works']) expect(s[k] ?? null, k).toEqual(wire(view.sites[k]) ?? null);
    for (const k of mirroredKeys()) if (k in view.gs) expect(s[k] ?? null, k).toEqual(wire(view.gs[k]) ?? null);
    // (not vacuous: this player has some of each)
    expect(g.s.places!.found).toEqual(['gw_lookout', 'mf_shrine']);
    expect(Object.keys(g.s.ruins!.d).length).toBe(2);
    expect(g.s.works!.laid).toEqual({ wk_brindle_way: 50 });
    expect(g.s.realm2?.explored).toBeTruthy();
    expect(g.s.market.mailbox.gold).toBe(55);
    expect(o.errors).toEqual([]);
  }, 60_000);

  it('the adventurers and their book too; the chat so far is there once, a reconnect does not repeat it', async () => {
    const { o, socket, view, g } = await joined(40);
    expect(g.s.agents.length).toBe(o.host.game.s.agents.length);
    expect(g.s.market.orders.length).toBe(o.host.game.s.market.orders.length);
    const said = () => g.chat.filter((m) => m.text === 'Anyone at the forge?').length;
    expect(view.chatTail.length).toBeGreaterThan(0);
    expect([g.chat.length, said()]).toEqual([view.chatTail.length, 1]);
    view.apply({ t: 'snap', d: wire(socket.snap()) });
    expect(said()).toBe(1);
  }, 60_000);
});
