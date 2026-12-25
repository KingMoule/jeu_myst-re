// Goods and gear this build does not know in the mailbox and at the Trading Post (src/game/aside.ts, save.ts sanitizeMarket,
// mail.ts collectAway, server/realmdocs.ts): they wait with their owner, bids give their gold back, one line says so.
import { describe, expect, it } from 'vitest';
import { openPlayer, type PlayerDoc } from '../server/realmdocs';
import { MAT, type Item } from '../src/data/items';
import { QUEST } from '../src/data/quests';
import { asideLine } from '../src/game/aside';
import { caravanTick, sponsorOwner } from '../src/game/caravans';
import { Game } from '../src/game/game';
import { claimedUniques, owedUniques } from '../src/game/questrewards';
import { countMat } from '../src/game/inventory';
import { newQuestSave } from '../src/game/quests';
import { migrate, newGame, saveJson } from '../src/game/save';

const SEED = 4242;
const blade = (base = 'zz_blade', uid = 'u1'): Item => ({ uid, base, tier: 1, ilvl: 1, rarity: 1, affixes: [], dmg: 3, armor: 0, hp: 0, name: 'A blade' }) as unknown as Item;
const order = (id: number, owner: string, side: string, mat: string, price: number, qty: number) => ({ id, owner, side, mat, price, qty, created: 0 }) as never;
const again = (s: ReturnType<typeof newGame>) => migrate(JSON.parse(saveJson(s, true)));
const doc = (p: unknown, world: unknown = {}) => ({ v: 2, id: 'x', n: 1, seq: 0, saveVersion: newGame('W', SEED).version, character: p, world }) as unknown as PlayerDoc;

describe('goods this build does not know, elsewhere than in the bags', () => {
  it('solo: the mailbox, a sell order, a listing wait with the player; a bid gives its gold back; others are as they were', () => {
    const s = newGame('Wick', SEED);
    const mk = s.market;
    Object.assign(mk.mailbox, { gold: 5, mats: { zz_later: 7, ore_copper: 3 }, items: [blade(), blade('sword', 'u2')] });
    mk.orders = [order(1, 'player', 'sell', 'zz_later', 4, 9), order(2, 'player', 'buy', 'zz_later', 3, 10), order(3, 'player', 'sell', 'ore_copper', 4, 2), order(4, 'a1', 'sell', 'zz_later', 4, 2)];
    mk.listings = [{ id: 5, seller: 'player', sellerName: 'Wick', item: blade('zz_hat', 'u3'), price: 9, created: 0 } as never];
    let t = again(s);
    expect(t.market.mailbox).toMatchObject({ gold: 35, mats: { ore_copper: 3 }, items: [{ base: 'sword' }] });
    expect([t.market.orders.map((o) => o.id), t.market.listings]).toEqual([[3], []]);
    expect(t.player.aside).toHaveLength(4);
    // (once: a second load adds nothing)
    t = again(t);
    expect([t.player.aside!.length, t.market.mailbox.gold]).toEqual([4, 35]);
    MAT.zz_later = { ...MAT.ore_copper, id: 'zz_later' };
    try {
      const back = again(t);
      expect([countMat(back.player.inv, 'zz_later'), back.player.aside!.length]).toEqual([16, 2]);
    } finally {
      delete MAT.zz_later;
    }
  });

  it('realm: a character\'s mailbox, and what the realm holds for them from the book, wait with them as they join', () => {
    const got = openPlayer(doc(newGame('Wick', SEED).player, { mailbox: { gold: 2, mats: { zz_later: 7, ore_copper: 1 }, items: [blade()] } }), { time: 0, agents: [] });
    expect(got.world.mailbox).toEqual({ gold: 2, mats: { ore_copper: 1 }, items: [] });
    expect(got.character.aside).toHaveLength(2);

    const s = newGame('Keeper', SEED);
    const ref = 'p:1';
    s.market.orders = [order(1, ref, 'sell', 'zz_later', 4, 9), order(2, ref, 'buy', 'zz_later', 3, 10), order(3, ref, 'sell', 'zz_later', 5, 1)];
    s.market.listings = [{ id: 4, seller: ref, sellerName: 'Wick', item: blade('zz_hat', 'u3'), price: 9, created: 0 } as never];
    const t = again(s);
    expect(t.player.aside).toBeUndefined();
    expect(t.market.away![ref]).toMatchObject({ gold: 30, mats: { zz_later: 10 }, items: [{ base: 'zz_hat' }] });
    const g = new Game(t, SEED);
    const said: string[] = [];
    g.on('chat', (m: { text?: string }) => said.push(m.text ?? ''));
    const a = g.addActor('p-one', ref, got.character, got.world);
    const ch = a.id && g.withActor(a, () => g.p);
    expect((ch as typeof got.character).aside).toHaveLength(4);
    expect(said.filter((x) => x === asideLine(ch as typeof got.character))).toHaveLength(1);
    expect(g.s.market.away).toBeUndefined();
  });

  it('a sponsored wagon that was on the road as the game closed: its cargo waits with who sent it, here or not', () => {
    const s = newGame('Wick', SEED);
    s.sponsorCargo = { mat: 'zz_later', qty: 12 };
    const g = new Game(again(s), SEED);
    const said: string[] = [];
    g.on('chat', (m: { text?: string }) => said.push(m.text ?? ''));
    caravanTick(g, 0.25);
    expect([g.s.sponsorCargo, g.p.aside]).toEqual([undefined, [{ kind: 'mat', id: 'zz_later', qty: 12 }]]);
    expect(said).toContain(asideLine(g.p));

    const ref = 'p:1';
    s.sponsorCargo = { mat: 'zz_later', qty: 12, by: ref };
    const h = new Game(again(s), SEED);
    caravanTick(h, 0.25);
    expect([h.s.sponsorCargo, h.p.aside, h.s.market.away?.[ref]?.mats]).toEqual([undefined, undefined, { zz_later: 12 }]);
    const pl = newGame('Bryn', SEED).player;
    h.addActor('p-one', ref, pl, {} as never);
    expect(pl.aside).toEqual([{ kind: 'mat', id: 'zz_later', qty: 12 }]);
  });

  it('the crates of a wagon they sent, up on the book, wait with them too; those of the road folk are let go', () => {
    const s = newGame('Wick', SEED);
    s.market.orders = [order(1, sponsorOwner('player'), 'sell', 'zz_later', 4, 9), order(2, sponsorOwner('p:1'), 'sell', 'zz_later', 4, 5), order(3, 'caravan', 'sell', 'zz_later', 4, 2), order(4, sponsorOwner('player'), 'sell', 'ore_copper', 4, 2)];
    const t = again(s);
    expect([t.player.aside, t.market.away?.['p:1']?.mats, t.market.orders.map((o) => o.id)]).toEqual([[{ kind: 'mat', id: 'zz_later', qty: 9 }], { zz_later: 5 }, [4]]);
  });

  it("the homestead's storehouse, day's yield, stall and rack: what is not known waits, what is stays where it was", () => {
    const s = newGame('Wick', SEED);
    const h = { at: 0, lv: { storehouse: 1 }, visits: 0, store: { zz_later: 7, ore_copper: 3 }, ready: { zz_soon: 2 }, stall: { id: 'zz_later', n: 4, price: 9 }, rack: { raw: 'zz_fish', n: 5, at: 0 } };
    s.homestead = h as never;
    let t = again(s);
    const left = [['zz_later', 7], ['zz_soon', 2], ['zz_later', 4], ['zz_fish', 5]];
    expect(t.player.aside?.map((e) => e.kind === 'mat' && [e.id, e.qty])).toEqual(left);
    expect(t.homestead).toMatchObject({ store: { ore_copper: 3 }, ready: {} });
    expect([t.homestead!.stall, t.homestead!.rack]).toEqual([undefined, undefined]);
    t = again(t);
    expect(t.player.aside).toHaveLength(4);
    // a character of a realm, whose home comes with them
    const got = openPlayer(doc(newGame('Wick', SEED).player, { homestead: h }), { time: 0, agents: [] });
    expect(got.character.aside).toHaveLength(4);
    // damaged ones: nothing kept, nothing thrown
    for (const bad of [null, 7, [], { store: 3, ready: null, stall: 'x', rack: [] }]) expect(again(Object.assign(newGame('Wick', SEED), { homestead: bad })).player.aside).toBeUndefined();
  });

  it('says how many wait, and nothing when none do', () => {
    const p = newGame('Wick', SEED).player;
    expect(asideLine(p)).toBeNull();
    p.aside = [{ kind: 'mat', id: 'zz_later', qty: 40 }];
    expect(asideLine(p)).toMatch(/^One of your things/);
    p.aside.push({ kind: 'item', item: blade() });
    expect(asideLine(p)).toMatch(/^2 of your things/);
  });

  it('a unique that waits is not owed again', () => {
    const g = new Game(newGame('Wick', SEED), SEED);
    g.p.quests = { ...newQuestSave(), d: Object.keys(QUEST) };
    const [first, ...rest] = claimedUniques(g);
    expect(owedUniques(g).map((u) => u.id)).toContain(first);
    g.p.aside = [{ kind: 'item', item: { ...blade(), uniqueId: first } as Item }];
    expect(owedUniques(g).map((u) => u.id)).toEqual(rest);
  });
});
