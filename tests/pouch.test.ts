// The pouch (docs/design/items2.md §2.9): parts and finds go behind the last bag slot and take no room, and all that
// counts or takes a good reads them. On the made-up shelf, so that no change of a real good moves it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/data/book/shelves', async () => ({ SHELVES: [(await import('./fixtures/bookshelf')).FIXTURE] }));
import { pouched } from '../src/data/itembook';
import { PACK_STEP } from '../src/data/leather';
import { RECIPE } from '../src/data/recipes';
import { tiePouch } from '../src/game/bookdrops';
import { SOLO_REF } from '../src/game/actor';
import { oddAsk, playerHandIn } from '../src/game/contracts';
import { Game } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { STACK_MAX, addMat, bagSize, canAddMat, countMat, freeSlots, isPouched, removeMat } from '../src/game/inventory';
import { packBlock, sewPack } from '../src/game/leatherwork';
import { PACK } from '../src/data/leather';
import { destroySlot, sortBags } from '../src/game/playerops';
import { migrate, newGame } from '../src/game/save';
import { INV_SIZE } from '../src/game/state';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { ViewEncoder } from '../src/game/realm/wire';
import { RealmView, bindGame } from '../src/net/realmview';

const SEED = 5117;
let g: Game;
const inv = () => g.p.inv;
const full = (x = g) => {
  for (let i = 0; i < bagSize(x.p.inv); i++) x.p.inv[i] = { kind: 'mat', id: 'ore_copper', qty: STACK_MAX };
};
/** The pouch as it stands: behind every bag slot, and nothing empty in it. */
const pouch = (x = g) => x.p.inv.slice(bagSize(x.p.inv)).map((e) => (e?.kind === 'mat' && e.pouch ? [e.id, e.qty] : null));
beforeEach(() => void (g = new Game(newGame('Wick', SEED), SEED)));

describe('the pouch', () => {
  it('holds what beasts drop and finds, and none of what is made, dug or bought', () => {
    expect(['zz_tuft', 'zz_bud', 'zz_crown'].every(pouched)).toBe(true);
    expect(['zz_ochre', 'zz_salt', 'zz_hook', 'zz_brew', 'hide', 'ore_copper'].some(pouched)).toBe(false);
  });
  it('takes a part when the bags are full, and leaves their slots alone', () => {
    full();
    expect(canAddMat(inv(), 'zz_tuft', 5)).toBe(true);
    expect(canAddMat(inv(), 'hide', 1)).toBe(false);
    g.giveMat(SOLO_REF, 'zz_tuft', 5);
    g.giveMat(SOLO_REF, 'zz_tuft', 2);
    expect(pouch()).toEqual([['zz_tuft', 7]]);
    expect([bagSize(inv()), freeSlots(inv())]).toEqual([INV_SIZE, 0]);
    expect(addMat(inv(), 'zz_tuft', STACK_MAX)).toBe(0);
    expect(pouch()).toEqual([['zz_tuft', STACK_MAX], ['zz_tuft', 7]]);
  });
  it('is no satchel: a pouch of parts does not end the goal of sewing one', () => {
    const goal = GOALS.find((x) => x.id === 'satchel')!;
    for (let i = 0; i < PACK_STEP; i++) inv().push({ kind: 'mat', id: 'zz_tuft', qty: STACK_MAX, pouch: 1 });
    expect([inv().length, goal.check(g)]).toEqual([INV_SIZE + PACK_STEP, false]);
  });
  it('is spoken of once', () => {
    const said: string[] = [];
    const toasts: string[] = [];
    g.on('chat', (m: { text: string }) => said.push(m.text));
    g.on('toast', (t: string) => toasts.push(t));
    for (const id of ['hide', 'zz_tuft', 'zz_bud']) tiePouch(g, id);
    expect(said.filter((t) => t.includes('tie a pouch'))).toHaveLength(1);
    expect(toasts.filter((t) => t.includes('tie a pouch'))).toHaveLength(1);
  });
  it('gives to a row, an odd ask and a sale, and the last of a stack leaves no hole', () => {
    addMat(inv(), 'zz_tuft', 4);
    addMat(inv(), 'zz_bud', 3);
    expect(g.craftHave('zz_tuft')).toBe(4);
    addMat(inv(), 'hide', 1);
    expect(g.maxCraftable(RECIPE.zz_wrap)).toBe(1);
    const c = Array.from({ length: 600 }, (_, i) => oddAsk(g.s, i, 0)).find((x) => x?.mat === 'zz_tuft')!;
    g.s.contracts.open = [c];
    const st = g.world.station('contracts');
    [g.p.x, g.p.y] = [st.x, st.y + 1];
    playerHandIn(g, c.id);
    expect(countMat(inv(), 'zz_tuft')).toBe(4 - c.qty);
    removeMat(inv(), 'zz_tuft', 4 - c.qty);
    expect(pouch()).toEqual([['zz_bud', 3]]);
    const gold = g.p.gold;
    g.sellToVendor(bagSize(inv()));
    expect(g.p.gold).toBeGreaterThan(gold);
    expect(inv()).toHaveLength(INV_SIZE);
  });
  it('stays behind a pack sewn on, and behind the bags when they are sorted', () => {
    full();
    for (const id of ['zz_tuft', 'zz_bud', 'zz_crown']) addMat(inv(), id, 1);
    expect(packBlock(inv(), PACK.tan_pack_1)).toBeNull();
    expect(sewPack(inv(), PACK.tan_pack_1)).toBe(PACK_STEP);
    expect([bagSize(inv()), freeSlots(inv())]).toEqual([INV_SIZE + PACK_STEP, PACK_STEP]);
    expect(packBlock(inv(), PACK.tan_pack_1)).toBeTruthy();
    sortBags(g);
    expect(bagSize(inv())).toBe(INV_SIZE + PACK_STEP);
    expect(pouch()).toEqual([['zz_bud', 1], ['zz_crown', 1], ['zz_tuft', 1]]);
  });
  it('gives a stack to the Vault and takes it back; "Deposit materials" leaves it be', () => {
    addMat(inv(), 'zz_tuft', 4);
    addMat(inv(), 'zz_bud', 2);
    addMat(inv(), 'ore_copper', 9);
    expect(g.stashDepositMats()).toBeGreaterThan(0);
    expect(pouch()).toEqual([['zz_tuft', 4], ['zz_bud', 2]]);
    const size = g.p.stash.length;
    expect(g.stashDeposit(bagSize(inv()))).toBe(true);
    expect(pouch()).toEqual([['zz_bud', 2]]);
    expect(g.p.stash).toHaveLength(size);
    const at = g.p.stash.findIndex((e) => e?.kind === 'mat' && e.id === 'zz_tuft');
    expect(isPouched(g.p.stash[at])).toBe(false);
    full();
    expect(g.stashWithdraw(at)).toBe(true);
    expect(pouch()).toEqual([['zz_bud', 2], ['zz_tuft', 4]]);
    expect(destroySlot(g, bagSize(inv()))).toBe(true);
    expect(pouch()).toEqual([['zz_tuft', 4]]);
  });
  it('is kept by a save', () => {
    addMat(inv(), 'zz_tuft', 4);
    tiePouch(g, 'zz_tuft');
    const s = migrate(JSON.parse(JSON.stringify(g.s)));
    expect(s.player.inv).toEqual(g.s.player.inv);
    expect(s.player.stats.pouch).toBe(1);
  });
});

describe('on the shared realm', () => {
  it('the page sees what goes in and what comes out', () => {
    const cfg = harnessRealm();
    const make = (name: string) => new Game(harnessState(name, 7), 7, cfg, buildHarnessWorld(cfg));
    const [server, page] = [make('Wick'), make('Page')];
    const enc = new ViewEncoder(server, () => ({}));
    server.on('inv', () => enc.touch());
    const v = new RealmView();
    v.apply({ t: 'snap', d: JSON.parse(JSON.stringify(enc.snap())) });
    bindGame(page, v, { send: () => {} });
    const send = () => {
      v.apply({ t: 'd', d: JSON.parse(JSON.stringify(enc.delta())) });
      expect(page.p.inv).toEqual(server.p.inv);
    };
    full(server);
    server.giveMat(SOLO_REF, 'zz_tuft', 3);
    send();
    expect(pouch(page)).toEqual([['zz_tuft', 3]]);
    server.giveMat(SOLO_REF, 'zz_tuft', 1);
    server.giveMat(SOLO_REF, 'zz_bud', 1);
    send();
    expect(pouch(page)).toEqual([['zz_tuft', 4], ['zz_bud', 1]]);
    destroySlot(server, bagSize(server.p.inv));
    send();
    expect(pouch(page)).toEqual([['zz_bud', 1]]);
  });
});
