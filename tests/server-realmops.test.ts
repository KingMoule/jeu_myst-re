// S2.3: the panels' ops through the realm server (src/game/ops.ts, server/realm.ts `op`, src/net/realmview.ts).
// Headless, in Node, temp folders only; the realm's loop is off and the test ticks it. A scripted client (the real
// RealmClient and a bound local Game, as main.ts builds it) picks a name, crafts at a forge, buys and sells at a vendor,
// equips, stashes, places and cancels market orders, lists and takes down gear, all through the panels' own calls
// (`g.craftStart`, `act(g, 'marketBuy', ...)`), with the server's state and the client's copy matching after each.
// Invalid ops are refused (empty or foreign slots, out of range, no gold, slots that changed, another's order), and a
// hostile client cannot dupe: rapid duplicate ops spend once, ops after leaving do nothing, every item stays unique.
// Also: the mirrored GameState (market, contracts, season), a live plan change, the click's predicted walk, the
// guard that puts back a local change, and the explored mask saved with the character.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASES, MAT } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { RNG } from '../src/core/rng';
import { makeItem, vendorPrice } from '../src/game/loot';
import { addItem, addMat, countMat } from '../src/game/inventory';
import { startServer, VERSION, type ServerApp } from '../server/app';
import { adminKeyFile } from '../server/auth';
import { defaultConfig, type ServerConfig } from '../server/config';
import { NameError, type RealmHost } from '../server/realm';
import { RealmClient, type RealmClientEnv } from '../src/net/realmclient';
import { Game } from '../src/game/game';
import { HARNESS_START, buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { bindGame, PREDICT_WAIT } from '../src/net/realmview';
import { act, entryKey, REFUSAL } from '../src/game/ops';
import { PartyApi } from '../src/ui/partyapi';
import { offer } from '../src/game/quests';
import { BOOK_GOAL, QUEST, REALM_CLOSED_QUESTS } from '../src/data/quests';
import { GOAL_ORDER } from '../src/game/goals';
const C4 = 'q_bread_bristles';
const QUEST_C1 = 'q_palisade';
/** How the realm knows the one player here (their client is `player` to itself). */
const ME = 'p:1';
import { checkName } from '../src/game/realm/wire';
import { mailboxOf } from '../src/game/mail';
import type { PlayerState } from '../src/game/state';
import type { Item } from '../src/data/items';
import { oneActs } from './s36-kit';

const root = mkdtempSync(join(tmpdir(), 'hm-realmops-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const configFor = (o: Partial<ServerConfig> = {}): ServerConfig => {
  const home = join(root, 'home');
  return { ...defaultConfig(home, join(root, 'app')), port: 0, folk: 0, buildDir: join(root, 'no-build'), dataDir: join(home, 'data'), ...o };
};
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function admin(app: ServerApp, path: string, body: unknown): Promise<any> {
  const key = readFileSync(adminKeyFile((app.storage as unknown as { dataDir: string }).dataDir), 'utf8').trim();
  const text = JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request({ socketPath: app.adminPath, path, method: 'POST', headers: { 'X-HM-Admin': key, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) } }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => ok(JSON.parse(t)));
    });
    req.on('error', fail);
    req.end(text);
  });
}
const invite = async (app: ServerApp, label: string) => {
  const r = await admin(app, '/api/admin/invites', { label });
  return { id: r.player.id as string, key: String(r.link).split('#k=')[1] };
};
const envFor = (app: ServerApp, key: string): RealmClientEnv => ({
  api: (path, init) => fetch(app.url + path, { method: init.method ?? 'GET', body: init.body, headers: { 'X-HM-Key': key, 'Content-Type': 'application/json' } }),
  wsUrl: (t) => `ws://127.0.0.1:${app.port}/ws?t=${encodeURIComponent(t)}`,
  WebSocket: globalThis.WebSocket,
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)),
});

/** Every item id the character holds (bags, vault, gear) and the market lists: each must appear once. */
function uids(p: PlayerState, listings: { item: Item }[]): string[] {
  const out: string[] = [];
  for (const e of [...p.inv, ...p.stash]) if (e?.kind === 'item') out.push(e.item.uid);
  for (const it of Object.values(p.equip)) if (it) out.push(it.uid);
  for (const l of listings) out.push(l.item.uid);
  return out;
}
const unique = (xs: string[]) => new Set(xs).size === xs.length;
/** A test's own piece of gear, its id its own (ids are the realm's; this process also holds the client's Game). */
let made = 0;
const gear = (r: RNG, base: string, rarity: 0 | 1 = 1) => Object.assign(makeItem(r, base, 1, 3, rarity), { uid: `test_${++made}` });

describe('the panels through the realm server (S2.3)', () => {
  let app: ServerApp;
  let host: RealmHost;
  let me: { id: string; key: string };
  let client: RealmClient;
  let cg: Game;
  let bound: ReturnType<typeof bindGame>;
  const answers: { o: string; ok: boolean; err?: string; msg?: string }[] = [];

  /** Ticks the realm and lets the client take every send (its game stepping too). */
  const flow = async (ticks = 4) => {
    for (let k = 0; k < ticks; k++) {
      host.tick();
      if (k % 2) await sleep(1);
      cg?.update(1 / 20);
    }
    for (let k = 0; k < 20; k++) await sleep(2);
    cg?.update(1 / 60);
  };
  /** Runs `fn` (a panel's call) and waits for its op's answer, then for the state that follows. */
  const ask = async (fn: () => unknown) => {
    const n = answers.length;
    fn();
    for (let k = 0; k < 3000 && answers.length === n; k++) await sleep(2); // a condition, not a fixed time: a loaded machine is slow
    expect(answers.length, 'an answer came').toBe(n + 1);
    await flow();
    return answers[n];
  };
  /** The server's character and the client's copy agree (bags, vault, gear, gold). */
  const same = () => {
    const sp = host.game.p;
    expect(JSON.stringify(cg.p.inv)).toBe(JSON.stringify(sp.inv));
    expect(JSON.stringify(cg.p.stash)).toBe(JSON.stringify(sp.stash));
    expect(JSON.stringify(cg.p.equip)).toBe(JSON.stringify(sp.equip));
    expect(cg.p.gold).toBe(sp.gold);
  };
  /** The player stands at a station of the server's world (the client follows on the next send). */
  const standAt = async (id: string) => {
    const st = host.world.stations.find((s) => s.id === id);
    expect(st, `a ${id} in the capital`).toBeTruthy();
    const p = host.game.p;
    host.game.path = [];
    host.game.action = null;
    p.x = st!.x + 0.5;
    p.y = st!.y + 0.5;
    await flow();
  };
  const slotOf = (p: PlayerState, uid: string) => p.inv.findIndex((e) => e?.kind === 'item' && e.item.uid === uid);

  // (the book's ops are tried on C4, which the realm does not offer yet: opened for this file)
  beforeAll(() => void REALM_CLOSED_QUESTS.delete(C4));
  beforeAll(async () => {
    app = await startServer(configFor({ realm: true }), { log: () => {}, deps: { realm: { warm: 'none', loop: false, maxPlayers: 1, graceMs: 0 }, realmHelloMs: 2000 } });
    await app.realmReady;
    host = oneActs(app.realm!);
    host.game.wallClock = () => 1_800_000_000_000;
    me = await invite(app, 'tester');
  }, 120_000);
  afterAll(() => {
    client?.close();
    return app?.close();
  });

  it('a new character needs a valid name (2-16 letters, digits, spaces, dashes)', async () => {
    expect(checkName('  Ada   Vell ')).toEqual({ name: 'Ada Vell' });
    expect(checkName('A')).toEqual({ why: 'short' });
    expect(checkName('x'.repeat(17))).toEqual({ why: 'short' });
    expect(checkName('<b>hi</b>')).toEqual({ why: 'chars' });
    expect(checkName('1234')).toEqual({ why: 'chars' });
    const c = new RealmClient(envFor(app, me.key), VERSION);
    await expect(c.connect()).rejects.toThrow('name:name');
    c.name = 'no<script>';
    await expect(c.connect()).rejects.toThrow('name:chars');
    c.close();
    expect(host.player).toBeNull();
  });

  it('joins with a name and plays the panels: craft, vendor, equip, vault, market', async () => {
    client = new RealmClient(envFor(app, me.key), VERSION);
    client.name = 'Tester';
    await client.connect();
    const v = client.view;
    expect(host.game.p.name).toBe('Tester');
    // the client's game, as main.ts builds it
    const cfg = harnessRealm();
    const world = buildHarnessWorld(cfg, HARNESS_START, v.sites.plan as never);
    const state = harnessState(v.player!.name);
    state.player = v.player!;
    state.time = v.time;
    cg = new Game(state, 7, cfg, world);
    bound = bindGame(cg, v, client);
    const prev = v.onOpAnswer;
    v.onOpAnswer = (o, ok, err, msg) => (answers.push({ o, ok, err, msg }), prev?.(o, ok, err, msg));
    const toasts: string[] = [];
    cg.on('toast', (t: string) => toasts.push(t));
    // the mirrored GameState is the server's
    expect(v.gs).toHaveProperty('market');
    expect(v.gs).toHaveProperty('contracts');
    expect(JSON.stringify(cg.s.market)).toBe(JSON.stringify(host.game.s.market));
    expect(JSON.stringify(cg.s.contracts)).toBe(JSON.stringify(host.game.s.contracts));

    const g = host.game;
    const p = g.p;
    p.gold = 2000;
    const r = new RNG(9);
    const sword = gear(r, BASES.find((b) => b.slot === 'weapon')!.id, 1);
    const cap = gear(r, BASES.find((b) => b.slot === 'head' && !b.leather)!.id, 0);
    addItem(p.inv, sword);
    addItem(p.inv, cap);
    const smelt = RECIPES.find((x) => x.id === 'smelt_1')!;
    addMat(p.inv, smelt.inputs[0].id, 6);
    g.emit('inv');
    await flow();
    same();

    // ---- craft at the forge: the panel's own call (a Game method the client sends as an op)
    await standAt('forge');
    const bars0 = countMat(p.inv, smelt.outMat!.id);
    const a1 = await ask(() => cg.craftStart(smelt.id, 2));
    expect(a1).toMatchObject({ o: 'craftStart', ok: true });
    expect(g.action?.type).toBe('craft');
    for (let k = 0; k < 40 && g.action; k++) await flow(10);
    expect(countMat(p.inv, smelt.outMat!.id)).toBe(bars0 + 2);
    expect(p.stats.crafted).toBe(2);
    await flow();
    same();
    // a craft that stops half way: queued, then stopped from the panel
    expect((await ask(() => cg.craftStart(smelt.id, 3))).ok).toBe(true);
    cg.stopAction();
    await flow();
    expect(g.action).toBeNull();

    // ---- the capital's General Goods: a click on it walks there and opens it, then its ops pass
    const shop = cg.world.stations.find((s) => s.id === 'vendor')!;
    const openAt = async (st: typeof shop) => {
      cg.clickWorld(st.bx + 0.5, st.by + 0.5);
      for (let k = 0; k < 400 && cg.openStation?.id !== st.id; k++) await flow(4);
      expect(cg.openStation?.id).toBe(st.id);
      expect(Math.hypot(p.x - st.x - 0.5, p.y - st.y - 0.5)).toBeLessThan(3);
    };
    await openAt(shop);
    const gold0 = p.gold;
    const minnows = countMat(p.inv, 'food_minnow');
    expect((await ask(() => cg.buyFromVendor('food_minnow', 2))).ok).toBe(true);
    expect(p.gold).toBe(gold0 - 28);
    expect(countMat(p.inv, 'food_minnow')).toBe(minnows + 2);
    const capSlot = slotOf(p, cap.uid);
    const gold1 = p.gold;
    expect((await ask(() => cg.sellToVendor(capSlot))).ok).toBe(true);
    expect(p.gold).toBe(gold1 + vendorPrice(cap));
    expect(slotOf(p, cap.uid)).toBe(-1);
    same();

    // ---- the Contract Board: notices hang on it, a click opens it, a notice is filled there
    const note = g.s.contracts.open.find((c) => !c.forYou)!;
    expect(note, 'a notice on the board').toBeTruthy();
    expect(cg.s.contracts.open.some((c) => c.id === note.id)).toBe(true);
    addMat(p.inv, note.mat, note.qty);
    g.emit('inv');
    await flow();
    await openAt(cg.world.stations.find((s) => s.id === 'contracts')!);
    const purse = p.gold;
    expect((await ask(() => act(cg, 'playerHandIn', note.id))).ok).toBe(true);
    expect(p.gold).toBeGreaterThan(purse);
    same();

    // ---- equip and unequip
    expect((await ask(() => cg.equip(slotOf(cg.p, sword.uid)))).ok).toBe(true);
    expect(p.equip.weapon?.uid).toBe(sword.uid);
    expect(cg.p.equip.weapon?.uid).toBe(sword.uid);
    expect(cg.stats.dmg).toBe(g.stats.dmg);
    expect((await ask(() => cg.unequip('weapon'))).ok).toBe(true);
    expect(p.equip.weapon).toBeUndefined();
    expect((await ask(() => cg.equip(slotOf(cg.p, sword.uid)))).ok).toBe(true);
    same();

    // ---- the vault: deposit and withdraw
    await standAt('vault');
    const barSlot = p.inv.findIndex((e) => e?.kind === 'mat' && e.id === smelt.outMat!.id);
    expect((await ask(() => cg.stashDeposit(barSlot))).ok).toBe(true);
    expect(countMat(p.stash, smelt.outMat!.id)).toBe(2);
    expect(p.inv[barSlot]).toBeNull();
    const sSlot = p.stash.findIndex((e) => e?.kind === 'mat' && e.id === smelt.outMat!.id);
    expect((await ask(() => cg.stashWithdraw(sSlot))).ok).toBe(true);
    expect(countMat(p.inv, smelt.outMat!.id)).toBe(2);
    expect((await ask(() => cg.stashDepositMats())).ok).toBe(true);
    expect(countMat(p.inv, smelt.outMat!.id)).toBe(0);
    same();

    // ---- the market: a buy order placed and cancelled, gear listed and taken down
    await standAt('market');
    const gold2 = p.gold;
    const ore = smelt.inputs[0].id;
    expect(await ask(() => expect(act(cg, 'marketBuy', ore, 5, 4)).toBe(0))).toMatchObject({ ok: true });
    const mine = g.s.market.orders.filter((o) => o.owner === ME);
    expect(mine.length).toBe(1);
    expect(mine[0]).toMatchObject({ side: 'buy', mat: ore, qty: 4, price: 5 });
    expect(p.gold).toBe(gold2 - 20);
    // the mirrored book shows it (about a second later)
    await flow(24);
    expect(cg.s.market.orders.some((o) => o.id === mine[0].id && o.owner === 'player')).toBe(true);
    expect((await ask(() => act(cg, 'cancelMyOrder', mine[0].id))).ok).toBe(true);
    expect(g.s.market.orders.some((o) => o.owner === ME)).toBe(false);
    expect(p.gold).toBe(gold2);
    // a sell order from the bags
    addMat(p.inv, 'ore_tin' in MAT ? 'ore_tin' : ore, 3);
    g.emit('inv');
    await flow();
    const sellMat = 'ore_tin' in MAT ? 'ore_tin' : ore;
    expect((await ask(() => act(cg, 'marketSell', sellMat, 9, 3))).ok).toBe(true);
    expect(countMat(p.inv, sellMat)).toBe(0);
    const so = g.s.market.orders.find((o) => o.owner === ME && o.side === 'sell')!;
    expect(so).toMatchObject({ mat: sellMat, qty: 3 });
    expect((await ask(() => act(cg, 'cancelMyOrder', so.id))).ok).toBe(true);
    // gear listed and taken down
    const trinket = gear(r, BASES.find((b) => b.slot === 'feet' && !b.leather)!.id, 1);
    addItem(p.inv, trinket);
    g.emit('inv');
    await flow();
    expect((await ask(() => act(cg, 'listGear', slotOf(cg.p, trinket.uid), 250))).ok).toBe(true);
    const lst = g.s.market.listings.find((l) => l.item.uid === trinket.uid)!;
    expect(lst).toMatchObject({ seller: ME, price: 250 });
    expect(slotOf(p, trinket.uid)).toBe(-1);
    expect((await ask(() => act(cg, 'delistMine', lst.id))).ok).toBe(true);
    expect(slotOf(p, trinket.uid)).toBeGreaterThanOrEqual(0);
    await flow(24);
    same();
    expect(JSON.stringify(cg.s.market)).toBe(JSON.stringify(g.s.market));
    expect(unique(uids(p, g.s.market.listings))).toBe(true);
    expect(bound.stats().reverted).toBe(0);
    expect(answers.every((a) => a.ok)).toBe(true);
    expect(toasts.filter((t) => /did not work|too far/i.test(t))).toEqual([]);
    const st = (await (await fetch(`${app.url}/status`)).json()) as any;
    expect(st.realm.ops.ok).toBeGreaterThanOrEqual(answers.length);
  }, 180_000);

  it('refuses invalid ops: empty or foreign slots, out of range, no gold, slots that changed, another one\'s order', async () => {
    const g = host.game;
    const p = g.p;
    const toasts: string[] = [];
    cg.on('toast', (t: string) => toasts.push(t));
    const empty = p.inv.findIndex((e) => !e);
    // nothing in the slot
    expect(await ask(() => cg.equip(empty))).toMatchObject({ ok: false, err: 'refused' });
    expect(await ask(() => act(cg, 'destroySlot', empty))).toMatchObject({ ok: false, err: 'refused' });
    // out of the bags, or a shape that does not fit
    expect(await ask(() => client.op('equip', [9999]))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => client.op('equip', ['1']))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => client.op('marketBuy', ['ore_copper', -5, 3]))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => client.op('nonsense', []))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => client.op('toString', []))).toMatchObject({ ok: false, err: 'bad' });
    // not in the realm yet
    expect(await ask(() => client.op('beginDelve', [1]))).toMatchObject({ ok: false, err: 'solo' });
    // out of range: the vault from the market's door
    await standAt('market');
    const any = p.inv.findIndex((e) => !!e);
    expect(await ask(() => cg.stashDeposit(any))).toMatchObject({ ok: false, err: 'range' });
    expect(toasts.some((t) => /too far/i.test(t))).toBe(true);
    // no gold: a buy order beyond the purse, a vendor's goods
    p.gold = 3;
    g.emit('gold');
    await flow();
    expect(await ask(() => act(cg, 'marketBuy', 'ore_copper', 50, 10))).toMatchObject({ ok: false, err: 'gold' });
    expect(g.s.market.orders.some((o) => o.owner === ME)).toBe(false);
    host.world.stations.push({ ...host.world.stations.find((s) => s.id === 'market')!, id: 'vendor', name: 'General Goods' });
    expect(await ask(() => cg.buyFromVendor('food_trout', 10))).toMatchObject({ ok: false, err: 'said' }); // the game said why
    expect(toasts).toContain('Not enough gold');
    expect(p.gold).toBe(3);
    // another adventurer's order: never ours to cancel
    const book = g.s.market;
    book.orders.push({ id: 99999, owner: 'ag_x', side: 'sell', mat: 'ore_copper', price: 7, qty: 5, created: g.now } as never);
    expect(await ask(() => act(cg, 'cancelMyOrder', 99999))).toMatchObject({ ok: false, err: 'gone' });
    expect(book.orders.some((o) => o.id === 99999)).toBe(true);
    book.orders = book.orders.filter((o) => o.id !== 99999);
    // the slot changed since the client looked (another item there now): refused, nothing sold
    const it = gear(new RNG(3), BASES.find((b) => b.slot === 'hands' && !b.leather)!.id, 0);
    const k = p.inv.findIndex((e) => !e);
    p.inv[k] = { kind: 'item', item: it };
    const gold = p.gold;
    expect(await ask(() => client.op('sellToVendor', [k], { 0: 'it_not_this_one' }))).toMatchObject({ ok: false, err: 'moved' });
    expect(p.gold).toBe(gold);
    expect(p.inv[k]).toMatchObject({ kind: 'item' });
    p.gold = 2000;
    g.emit('inv');
    await flow();
    same();
    expect(bound.stats().reverted).toBe(0);
  }, 120_000);

  it('a hostile client cannot dupe: rapid duplicates spend once, everything stays unique', async () => {
    const g = host.game;
    const p = g.p;
    await standAt('market');
    // the stand-in vendor and the vault within reach of the same spot
    const at = host.world.stations.find((s) => s.id === 'market')!;
    host.world.stations.push({ ...at, id: 'vault', name: 'Vault' });
    const r = new RNG(11);
    const a = gear(r, BASES.find((b) => b.slot === 'chest' && !b.leather)!.id, 1);
    const b = gear(r, BASES.find((b) => b.slot === 'legs' && !b.leather)!.id, 1);
    addItem(p.inv, a);
    addItem(p.inv, b);
    g.emit('inv');
    await flow();
    const burst = async (o: string, args: unknown[], times: number) => {
      const n = answers.length;
      const x = o === 'stashWithdraw' ? { 0: entryKey(cg.p.stash[args[0] as number]) } : { 0: entryKey(cg.p.inv[args[0] as number]) };
      for (let i = 0; i < times; i++) client.op(o, args, x);
      for (let k = 0; k < 600 && answers.length < n + times; k++) await sleep(2);
      await flow();
      return answers.slice(n);
    };
    // the same item sold five times at once: one sale
    const gold0 = p.gold;
    const sold = await burst('sellToVendor', [slotOf(cg.p, a.uid)], 5);
    expect(sold.filter((x) => x.ok).length).toBe(1);
    expect(p.gold).toBe(gold0 + vendorPrice(a));
    // listed five times: one listing
    const listed = await burst('listGear', [slotOf(cg.p, b.uid), 300], 5);
    expect(listed.filter((x) => x.ok).length).toBe(1);
    expect(g.s.market.listings.filter((l) => l.item.uid === b.uid).length).toBe(1);
    // its listing bought by an adventurer, the proceeds in the mailbox: claimed five times, paid once
    const lst = g.s.market.listings.find((l) => l.item.uid === b.uid)!;
    lst.seller = ME;
    mailboxOf(g).gold += 500;
    const gold1 = p.gold;
    const n = answers.length;
    for (let i = 0; i < 5; i++) act(cg, 'claimMailbox');
    for (let k = 0; k < 600 && answers.length < n + 5; k++) await sleep(2);
    await flow();
    expect(p.gold).toBe(gold1 + 500);
    expect(mailboxOf(g).gold).toBe(0);
    // another seller's listing bought five times at once: one item, one price
    lst.seller = 'ag_y';
    const gold2 = p.gold;
    const n2 = answers.length;
    for (let i = 0; i < 5; i++) act(cg, 'buyGearListing', lst.id);
    for (let k = 0; k < 600 && answers.length < n2 + 5; k++) await sleep(2);
    await flow();
    expect(answers.slice(n2).filter((x) => x.ok).length).toBe(1);
    expect(p.gold).toBe(gold2 - lst.price);
    expect(slotOf(p, b.uid)).toBeGreaterThanOrEqual(0);
    // into the vault and back out five times at once: in the bags once
    const dep = await burst('stashDeposit', [slotOf(cg.p, b.uid)], 5);
    expect(dep.filter((x) => x.ok).length).toBe(1);
    const sk = p.stash.findIndex((e) => e?.kind === 'item' && e.item.uid === b.uid);
    const wd = await burst('stashWithdraw', [sk], 5);
    expect(wd.filter((x) => x.ok).length).toBe(1);
    // the equip/unequip dance, interleaved fast: never two
    const sk2 = slotOf(cg.p, b.uid);
    for (let i = 0; i < 6; i++) client.op(i % 2 ? 'unequip' : 'equip', i % 2 ? ['legs'] : [sk2]);
    await sleep(200);
    await flow();
    expect(unique(uids(p, g.s.market.listings))).toBe(true);
    expect(uids(p, g.s.market.listings).filter((u) => u === b.uid).length).toBe(1);
    expect(uids(p, g.s.market.listings).filter((u) => u === a.uid).length).toBe(0);
    await flow(24);
    same();
  }, 120_000);

  it('mirrors the realm, applies a plan change live, predicts a click\'s walk and puts back a local change', async () => {
    const g = host.game;
    const v = client.view;
    // a change in the realm's book reaches the client's market about a second later
    g.s.market.orders.push({ id: 77777, owner: 'ag_z', side: 'buy', mat: 'ore_copper', price: 3, qty: 9, created: g.now } as never);
    await flow(24);
    expect(cg.s.market.orders.some((o) => o.id === 77777)).toBe(true);
    g.s.market.orders = g.s.market.orders.filter((o) => o.id !== 77777);
    // a land woven in on the server: the client's plan and walk mask follow
    const plan = host.big.plan;
    const shut = plan.regions().find((x) => !x.woven);
    expect(shut).toBeTruthy();
    let worldEvents = 0;
    cg.on('world', () => worldEvents++);
    host.big.weave(shut!.id as never);
    await flow(14);
    const cplan = (cg.world as unknown as { big: typeof host.big }).big.plan;
    expect(cplan.state()).toEqual(plan.state());
    expect(bound.stats().planChanges).toBe(1);
    expect(worldEvents).toBe(1);
    // a patch keeps the objects of the entries it did not change (a panel holding one still sees it)
    const held = cg.p.inv.find((e) => !!e)!;
    host.game.p.gold += 1;
    host.game.emit('gold');
    await flow();
    expect(cg.p.gold).toBe(host.game.p.gold);
    expect(cg.p.inv.includes(held)).toBe(true);
    // the guard: a local change to the character the server never made is put back within a second
    const gold = host.game.p.gold;
    cg.p.gold += 12345;
    cg.p.inv[0] = null;
    for (let k = 0; k < 70; k++) cg.update(1 / 60);
    expect(cg.p.gold).toBe(gold);
    expect(bound.stats().reverted).toBe(1);
    same();
    // a click's walk starts at once along a path planned here, before the server says anything
    const p = host.game.p;
    let goal: [number, number] | null = null;
    for (let k = 0; k < 40 && !goal; k++) {
      const x = Math.floor(p.x + Math.cos(k * 0.7) * 9);
      const y = Math.floor(p.y + Math.sin(k * 0.7) * 9);
      if (host.world.walkable(x, y) && !host.world.nodeOn(x, y) && !host.world.stations.some((s) => x >= s.bx && x < s.bx + s.w && y >= s.by && y <= s.by + s.h) && cg.world.findPath(cg.p.x, cg.p.y, x, y)) goal = [x, y];
    }
    expect(goal).toBeTruthy();
    const from = { x: cg.p.x, y: cg.p.y };
    cg.clickWorld(goal![0] + 0.5, goal![1] + 0.5);
    expect(cg.path.length).toBeGreaterThan(0);
    for (let k = 0; k < 6; k++) cg.update(1 / 60);
    expect(Math.hypot(cg.p.x - from.x, cg.p.y - from.y)).toBeGreaterThan(0.2); // moving already
    expect(bound.stats().predicted).toBe(1);
    // then the server's walk takes over, and the two end on the same tile
    for (let k = 0; k < 20 * 6; k++) {
      host.tick();
      if (k % 2) await sleep(1);
      for (let f = 0; f < 3; f++) cg.update(1 / 60);
    }
    await flow();
    for (let f = 0; f < 60; f++) cg.update(1 / 60);
    expect(Math.hypot(cg.p.x - p.x, cg.p.y - p.y)).toBeLessThan(0.2);
    expect(PREDICT_WAIT).toBeGreaterThan(0);
    // the explored mask is the character's: the server's, mirrored to the client
    expect(host.game.actor.mine.realm2?.explored).toBeTruthy();
    expect(cg.s.realm2?.explored).toBe(host.game.actor.mine.realm2?.explored);
    expect(v.gaps).toBe(0);
  }, 120_000);

  it('the Questbook through the server: take, pin and claim a quest; bad shapes refused; both sides agree', async () => {
    const g = host.game;
    const p = g.p;
    // the book opens with goal `gear`; C4's stations stand in the capital
    p.goalsDone = [...new Set([...p.goalsDone, ...GOAL_ORDER.slice(0, GOAL_ORDER.findIndex((x) => x.id === BOOK_GOAL) + 1).map((x) => x.id)])];
    for (const id of ['field', 'hearth', 'contracts'] as const) expect(host.world.stations.some((s) => s.id === id), id).toBe(true);
    g.emit('goals');
    await flow();
    expect(offer(g).map((d) => d.id)).toContain(C4);
    const quests = () => expect(JSON.stringify(cg.p.quests)).toBe(JSON.stringify(p.quests));
    // the book's calls (ui/questbook.ts questOp is `act`), sent as ops
    expect(await ask(() => act(cg, 'questWelcome'))).toMatchObject({ o: 'questWelcome', ok: true });
    expect(await ask(() => act(cg, 'questAccept', C4))).toMatchObject({ o: 'questAccept', ok: true });
    expect(await ask(() => act(cg, 'questPin', C4))).toMatchObject({ o: 'questPin', ok: true });
    expect(p.quests!.pin).toBe(C4);
    expect(p.quests!.a[C4]).toMatchObject({ s: 0 });
    quests();
    // strict shapes: an unknown quest, a number, an extra argument; and the runner's own refusals (with its words)
    expect(await ask(() => cg.remoteOp!('questAccept', ['q_nope']))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => cg.remoteOp!('questPin', [7]))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => cg.remoteOp!('questClaim', [C4, 1]))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => cg.remoteOp!('questSeen', [[C4, C4]]))).toMatchObject({ ok: false, err: 'bad' });
    expect(await ask(() => act(cg, 'questAccept', C4))).toMatchObject({ ok: false, err: 'refused', msg: 'That quest is not on offer.' });
    expect(await ask(() => act(cg, 'questClaim', C4))).toMatchObject({ ok: false, err: 'refused' });
    // every step done (the realm's side), then the claim pays on the server and the copy follows
    p.quests!.a[C4].s = QUEST[C4].steps.length;
    g.emit('quests');
    await flow();
    const gold0 = p.gold;
    expect(await ask(() => act(cg, 'questClaim', C4))).toMatchObject({ o: 'questClaim', ok: true });
    expect(p.gold).toBe(gold0 + QUEST[C4].reward.gold!);
    expect(p.quests!.d).toContain(C4);
    expect(p.quests!.pin).toBeUndefined();
    expect(await ask(() => act(cg, 'questTitle', QUEST[C4].reward.title))).toMatchObject({ ok: true });
    expect(p.quests!.title).toBe(QUEST[C4].reward.title);
    // and off again (a saved book reloads with its keys in its own order: the rejoin test below compares the JSON)
    expect(await ask(() => act(cg, 'questTitle', null))).toMatchObject({ ok: true });
    expect(p.quests!.title).toBeUndefined();
    await flow();
    quests();
    expect(cg.p.gold).toBe(p.gold);
  }, 120_000);

  it('Q6: the Questbook through the server, again: set aside and resume, a stand-in hand-over, a claim with its reward chest, a title and a keepsake', async () => {
    const g = host.game;
    const p = g.p;
    const quests = () => expect(JSON.stringify(cg.p.quests)).toBe(JSON.stringify(p.quests));
    // C4 is done from the test above: let it run again from the book's own state (its run is a plain record)
    p.quests!.d = p.quests!.d.filter((x) => x !== C4);
    g.emit('quests');
    await flow();
    expect(await ask(() => act(cg, 'questAccept', C4))).toMatchObject({ ok: true });
    p.quests!.a[C4].s = 2;
    p.quests!.a[C4].c = 1;
    await flow();
    // set aside (an op), refused the second time; taken again it resumes where it was
    expect(await ask(() => act(cg, 'questAbandon', C4))).toMatchObject({ o: 'questAbandon', ok: true });
    expect(p.quests!.a[C4]).toMatchObject({ s: 2, c: 1, x: 1 });
    expect(await ask(() => act(cg, 'questAbandon', C4))).toMatchObject({ ok: false });
    quests();
    expect(await ask(() => act(cg, 'questAccept', C4))).toMatchObject({ ok: true });
    expect(p.quests!.a[C4]).toMatchObject({ s: 2, c: 1 });
    expect(p.quests!.a[C4].x).toBeUndefined();
    // nobody waits for anything on C4's step: the hand-over is refused with the runner's words
    expect(await ask(() => act(cg, 'questHandOver', C4))).toMatchObject({ ok: false, err: 'refused', msg: 'Nobody here is waiting for that.' });
    // C1's potions step, with the factor of the stockade standing in (a fake outpost market where the player stands)
    p.quests!.a[QUEST_C1] = { s: 4, c: 0, t: g.now, who: undefined, p: undefined, x: undefined };
    if (!host.world.stations.some((s) => s.id === 'market' && s.site === 'outpost')) {
      const f = host.world.stations.find((s) => s.id === 'forge')!;
      host.world.stations.push({ id: 'market', site: 'outpost', name: 'Factor', x: f.x, y: f.y, bx: f.bx, by: f.by, w: f.w, h: f.h } as never);
    }
    const mk = host.world.stations.find((s) => s.id === 'market' && s.site === 'outpost')!;
    p.x = mk.x + 0.5;
    p.y = mk.y + 0.5;
    g.path = [];
    await flow();
    expect(await ask(() => act(cg, 'questHandOver', QUEST_C1))).toMatchObject({ ok: false, err: 'refused' }); // no draughts yet
    addMat(p.inv, 'pot_heal_2', 3);
    await flow();
    expect(await ask(() => act(cg, 'questHandOver', QUEST_C1))).toMatchObject({ o: 'questHandOver', ok: true });
    expect(countMat(p.inv, 'pot_heal_2')).toBe(0);
    expect(p.quests!.a[QUEST_C1].s).toBe(5);
    // the last step done on the realm's side, then the claim: gold, a chest piece, a title, a keepsake; the client agrees
    p.quests!.a[QUEST_C1].s = QUEST[QUEST_C1].steps.length;
    g.emit('quests');
    await flow();
    const gold0 = p.gold;
    const gear0 = p.inv.filter((e) => e?.kind === 'item').length + mailboxOf(g).items.length;
    expect(await ask(() => act(cg, 'questClaim', QUEST_C1))).toMatchObject({ o: 'questClaim', ok: true });
    expect(p.gold).toBe(gold0 + QUEST[QUEST_C1].reward.gold!);
    expect(p.inv.filter((e) => e?.kind === 'item').length + mailboxOf(g).items.length).toBe(gear0 + 1);
    expect(p.quests!.titles).toContain('Stakewright');
    expect(g.s.ledger.gearIn?.quest).toBeGreaterThan(0);
    await flow();
    quests();
    expect(JSON.stringify(cg.p.inv)).toBe(JSON.stringify(p.inv));
    expect(cg.p.gold).toBe(p.gold);
    expect(cg.s.market.mailbox.items.length).toBe(mailboxOf(g).items.length);
    // the book's wire shape is bounded: the whole quests block is a few hundred bytes
    expect(JSON.stringify(p.quests).length).toBeLessThan(1500);
  }, 120_000);

  // S2.4 (docs/design/s24-ops.md "Build plan" §6): the homestead's, guild's and party's panels through the server
  it('S2.4: a croft op answers range in the realm (no croft on its map); a bad shape is bad; nothing changes on either side', async () => {
    const g = host.game;
    expect(g.s.homestead).toBeUndefined();
    expect(await ask(() => act(cg, 'homeClaim'))).toMatchObject({ o: 'homeClaim', ok: false, err: 'range' });
    expect(await ask(() => cg.remoteOp!('homeBuild', ['castle']))).toMatchObject({ ok: false, err: 'bad' });
    expect(g.s.homestead).toBeUndefined();
    expect(cg.s.homestead).toBeUndefined();
    same();
  }, 60_000);

  it('S2.4: guild founding and joining are not sent (solo toast); donate, leave, build answer the game\'s refusal; the guild tab shows the server\'s guilds and names', async () => {
    const g = host.game;
    const toasts: string[] = [];
    cg.on('toast', (t: string) => toasts.push(t));
    // founding is the solo game's for now: no op goes out, the client says so
    const sent = answers.length;
    act(cg, 'guildFound', 'Test Hall');
    await flow();
    expect(toasts).toContain(REFUSAL.solo);
    expect(answers.length).toBe(sent);
    expect(g.sim.guilds.playerGuild).toBeFalsy();
    // the others are real ops: the seat is in no guild, so the game refuses
    expect(await ask(() => act(cg, 'guildDonate', 100))).toMatchObject({ ok: false, err: 'refused' });
    expect(await ask(() => act(cg, 'guildBuild', 'ring'))).toMatchObject({ ok: false, err: 'refused', msg: 'You are not in a guild.' });
    // the guild tab: the server's guilds, names and levels reach the client
    const a = g.sim.addAgent(30);
    const book = { list: [{ id: 'g_t', name: 'Test Wardens', tag: 'TW', color: '#88aacc', ethos: 'warband', founded: 0, founder: a.id, leader: a.id, members: [a.id], bank: 500, renown: 0 }], nextId: 2 };
    g.s.guilds = book as typeof g.s.guilds;
    g.sim.guilds.reindex();
    await flow(24);
    expect(cg.s.guilds!.list[0].name).toBe('Test Wardens');
    expect(cg.sim.guilds.nameOf(a.id)).toBe(a.name);
    expect(cg.sim.guilds.guildOf(a.id)?.id).toBe('g_t');
    expect(cg.sim.guilds.totalLevels(cg.s.guilds!.list[0])).toBe(g.sim.guilds.totalLevels(book.list[0] as never));
    // clean for the tests after
    g.s.guilds!.list = [];
    g.sim.guilds.reindex();
    await flow(24);
    expect(cg.s.guilds!.list.length).toBe(0);
  }, 60_000);

  it('S2.4: an adventurer\'s party offer reaches the client\'s invite card; accept, make leader, leave through PartyApi; the frame shows the server\'s party', async () => {
    const g = host.game;
    const p = g.p;
    const api = new PartyApi(cg);
    const P = g.sim.parties;
    const a = g.sim.addAgent(20);
    g.sim.setOnline(a, true);
    a.x = p.x + 1;
    a.y = p.y + 1;
    a.toggleAt = g.now + 99999;
    a.task = { kind: 'fight', until: g.now + 9999 };
    P.sendInvite(a);
    await flow(24);
    expect(api.invite()).toMatchObject({ fromRef: a.id, from: a.name });
    expect(await ask(() => api.accept())).toMatchObject({ o: 'partyAccept', ok: true });
    expect(P.playerParty?.members).toContain(a.id);
    await flow(24);
    expect(api.view()?.members.map((m) => m.ref)).toEqual(P.view(ME)!.members.map((m) => (m.ref === ME ? 'player' : m.ref)));
    expect(api.invite()).toBeNull();
    // the adventurer leads a new pair: the player is handed the lead (the realm's side), then gives it back through the panel
    expect(await ask(() => api.setLeader(a.id))).toMatchObject({ ok: false, err: 'refused', msg: 'Only the party leader can do that.' });
    expect(P.setLeader(ME, a.id).ok).toBe(true);
    expect(P.playerParty!.members[0]).toBe(ME);
    expect(await ask(() => api.setLeader(a.id))).toMatchObject({ o: 'partyLead', ok: true });
    expect(P.playerParty!.members[0]).toBe(a.id);
    expect(await ask(() => api.kick(a.id))).toMatchObject({ ok: false, err: 'refused', msg: 'Only the party leader can do that.' });
    expect(await ask(() => api.leave())).toMatchObject({ o: 'partyLeave', ok: true });
    expect(P.playerParty).toBeNull();
    await flow(24);
    expect(api.view()).toBeNull();
  }, 60_000);

  it('after leaving, ops do nothing; the character, its name and its explored mask come back as they were', async () => {
    const g = host.game;
    const pid = me.id;
    const explored = g.actor.mine.realm2!.explored!;
    // S2.4: the seat is in a party and holds a party and a guild offer when its player goes
    const P = g.sim.parties;
    const m = g.sim.addAgent(20);
    g.sim.setOnline(m, true);
    m.x = g.p.x + 1;
    m.y = g.p.y + 1;
    m.toggleAt = g.now + 99999;
    m.task = { kind: 'fight', until: g.now + 9999 };
    P.sendInvite(m);
    expect(P.acceptInvite()).toBe(true);
    expect(P.playerParty).toBeTruthy();
    P.invite = { party: null, from: m.id, goal: 'Hunting', expires: g.now + 30 } as never;
    g.sim.guilds.invite = { guild: { id: 'g_t', name: 'Test Wardens', tag: 'TW', color: '#88aacc', ethos: 'warband', founded: 0, founder: m.id, leader: m.id, members: [m.id], bank: 500, renown: 0 }, expires: g.now + 90 } as never;
    const before = JSON.stringify(g.p);
    const ws = client.ws!;
    client.close();
    for (let k = 0; k < 200 && host.player; k++) await sleep(10);
    expect(host.player).toBeNull();
    // the seat was freed: out of its party, its offers dropped
    expect(P.playerParty).toBeNull();
    expect(P.invite).toBeNull();
    expect(g.sim.guilds.invite).toBeNull();
    // the old socket is gone; the realm takes no op for a player who left
    expect(ws.readyState).toBeGreaterThanOrEqual(2);
    expect(host.op(pid, 'sellToVendor', [0])).toEqual({ err: 'not_in' });
    expect(host.op(pid, 'claimMailbox', [])).toEqual({ err: 'not_in' });
    expect([g.s.realm2, g.actor.mine.realm2]).toEqual([undefined, undefined]); // the keeper has no map memory
    // the name is taken by them: another player cannot have it
    await expect(host.join('someone-else', 'tester')).rejects.toBeInstanceOf(NameError);
    expect(host.player).toBeNull();
    // they come back: the same character, its mask restored
    const ch = await host.join(pid);
    expect(ch.name).toBe('Tester');
    expect(JSON.stringify({ ...ch, x: 0, y: 0 })).toBe(JSON.stringify({ ...JSON.parse(before), x: 0, y: 0 }));
    expect(g.actor.mine.realm2?.explored).toBe(explored);
    expect(unique(uids(ch, g.s.market.listings))).toBe(true);
    await host.leave(pid);
  }, 60_000);

  it('a leave still saving when the player joins again does not drop them (a dropped socket and its quick reconnect)', async () => {
    const pid = me.id;
    await host.join(pid);
    const leaving = host.leave(pid); // not awaited: the save is under way
    await host.join(pid);
    await leaving;
    expect(host.player).toBe(pid);
    // a leave with nobody back still lets go
    await host.leave(pid);
    expect(host.player).toBeNull();
  }, 60_000);
});
