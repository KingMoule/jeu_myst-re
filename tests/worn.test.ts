// What gear shows on the shared realm: packed into the add row's last number, unpacked onto the page's figures.
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import type { Item, Rarity, Slot } from '../src/data/items';
import { xpForLevel } from '../src/data/skills';
import { Game } from '../src/game/game';
import { makeItem } from '../src/game/loot';
import type { FolkAdd } from '../src/game/realm/folkkit';
import { FolkEncoder } from '../src/game/realm/folkwire';
import { buildHarnessWorld, harnessRealm, harnessState } from '../src/game/realm/harness';
import { wear, wornCode } from '../src/game/realm/worn';
import type { AgentState } from '../src/game/state';
import { peopled } from './r2live-kit';
import { FolkView, othersOf, wornGuessed } from '../src/net/folkview';
import { figureOf, PLAYER_CLOTH } from '../src/render/figures';

type Worn = Partial<Record<Slot, Item>>;
const it0 = (b: string, t: number, r: number = 0) => makeItem(new RNG(1), b, t, 1, r as Rarity);
const cloth = { tunic: '#8b2e2e', hair: '#2b1d0e', skin: '#f1c6a5' };
const seen = (g: Worn) => [figureOf(cloth, 0, g), g.offhand && [g.offhand.base, g.offhand.tier, g.offhand.rarity]];
const metal = (t: number, r = 0): Worn => ({ head: it0('helm', t, r), chest: it0('cuirass', t, r), legs: it0('greaves', t), hands: it0('gauntlets', t), feet: it0('boots', t), offhand: it0('shield', t, r) });
const hide = (t: number, r = 0): Worn => ({ head: it0('lth_hood', t, r), chest: it0('lth_jerkin', t, r), hands: it0('lth_gloves', t), feet: it0('lth_boots', t) });

function page(): Game {
  const cfg = harnessRealm();
  return new Game(harnessState('Page', 7), 7, cfg, buildHarnessWorld(cfg));
}
/** `n` adventurers about the player, live, and somebody else walking by who is not: how many come to a realm goes by the clock. */
function crowd(n: number) {
  const g = peopled(n + 1);
  const all = g.sim.agents.slice(0, n);
  g.sim.folk!.live = (a) => all.includes(a);
  g.sim.folk!.body = () => undefined;
  all.forEach((a, i) => {
    a.x = g.p.x - 14 + 3 * (i % 10);
    a.y = g.p.y - 8 + 3 * Math.floor(i / 10);
    g.sim.setOnline(a, true);
    g.sim.grid.move(a);
  });
  for (const a of g.sim.agents.slice(n)) {
    [a.x, a.y] = [g.p.x + 1, g.p.y + 1];
    g.sim.setOnline(a, true);
    g.sim.grid.move(a);
  }
  return { g, all, enc: new FolkEncoder(g) };
}
const num = (a: AgentState) => Number(a.id.slice(1));

describe('what they wear, as one number', () => {
  it('every tier, leather and rarity comes back looking as it did', () => {
    for (let t = 0; t <= 4; t++)
      for (let r = 0; r <= 5; r++)
        for (const g of [metal(t, r), hide(t, r), { ...hide(t, r), legs: it0('greaves', 4 - t), offhand: it0('shield', t, 5 - r) }, { head: it0('helm', t, r) }, { chest: it0('cuirass', t, r) }]) {
          const c = wornCode(g);
          expect(Number.isInteger(c) && c > 0 && c < 2 ** 32).toBe(true);
          const back: Worn = {};
          wear(back, JSON.parse(JSON.stringify(c)));
          expect(seen(back)).toEqual(seen(g));
        }
    const bare: Worn = {};
    wear(bare, wornCode({ weapon: it0('sword', 3, 3), ring: it0('ring', 0) }));
    expect(bare).toEqual({});
  });

  it('a code nobody could have sent dresses them all the same: no throw, no piece out of the pictures', () => {
    const odd: unknown[] = [-1, NaN, null, 'x', 1.5, 2 ** 40, {}, Infinity, 0xffffffff, ...Array.from({ length: 500 }, (_, i) => (i * 2654435761) >>> 0)];
    for (const c of odd) {
      const g: Worn = {};
      wear(g, c as number);
      for (const it of Object.values(g)) expect([it.tier >= 0 && it.tier <= 4, it.rarity >= 0 && it.rarity <= 5]).toEqual([true, true]);
      const back: Worn = {};
      wear(back, wornCode(g));
      expect(seen(back)).toEqual(seen(g));
    }
  });

  it('an adventurer dressed anew in view is told once, and the page dresses the same figure without a halt', () => {
    const { g, all, enc } = crowd(3);
    const a = all[0];
    a.gear = { weapon: it0('sword', 1, 1), ...metal(1) };
    const p = page();
    const v = new FolkView();
    v.apply(enc.diff(true, true)!, 10);
    v.step(p, 10, 0.016);
    const ghost = p.sim.byId(a.id)!;
    expect(seen(ghost.gear)).toEqual(seen(a.gear));
    expect(wornGuessed(ghost)).toBe(false);
    expect(enc.diff(false)).toBeNull();

    // each piece that shows is news; one that does not (a ring) is not
    for (const put of [{ head: it0('helm', 3, 2) }, { chest: it0('cuirass', 4, 3) }, { feet: it0('lth_boots', 2) }, { offhand: it0('shield', 2, 4) }, { weapon: it0('bow', 0, 2) }] as Worn[]) {
      Object.assign(a.gear, put);
      expect(enc.diff(false)!.a!.map((r) => r[0])).toEqual([num(a)]);
      expect(enc.diff(false)).toBeNull();
    }
    a.gear.ring = it0('ring', 0, 3);
    expect(enc.diff(false)).toBeNull();

    // half a tile on, in new gear: the page sees them walk there
    a.gear.chest = it0('cuirass', 3, 4);
    const x0 = a.x;
    a.x += 0.5;
    g.sim.grid.move(a);
    g.sim.runtimeOf(a).path = [[Math.floor(a.x), Math.floor(a.y)]];
    v.apply(enc.diff(false)!, 10.2);
    v.step(p, 10.1, 0.016);
    expect(p.sim.byId(a.id)).toBe(ghost);
    expect(ghost.x).toBeCloseTo(x0 + 0.25, 1);
    expect(seen(ghost.gear)).toEqual(seen(a.gear));
  });

  it("another player's plates are told whole, over the cloth all players have; a level tells anew and keeps their figure", () => {
    const { g, enc } = crowd(1);
    g.sim.folk = null;
    const me = g.addActor('p_w', 'p:1', { ...harnessState('Wick', 1).player, x: g.p.x, y: g.p.y });
    const b = g.addActor('p_b', 'p:2', { ...harnessState('Bryn', 2).player, x: g.p.x + 4, y: g.p.y });
    const say = () => g.withActor(me, () => enc.diff(false));
    b.ch.equip = { weapon: it0('sword', 2, 1), ...metal(2, 3) };
    const p = page();
    const v = new FolkView();
    v.apply(say()!, 10);
    v.step(p, 10, 0.016);
    const [o] = othersOf(p);
    expect(o.look.tunic).toBe(PLAYER_CLOTH);
    expect(seen(o.gear)).toEqual(seen(b.ch.equip));
    b.ch.equip.legs = undefined;
    b.ch.xp.combat = xpForLevel(31);
    v.apply(say()!, 10.1);
    v.step(p, 10.1, 0.016);
    expect(othersOf(p)[0]).toBe(o);
    expect([o.gear.legs, p.sim.combatLevel(o)]).toEqual([undefined, 31]);
    expect(say()).toBeNull();
  });

  it('a page of an older server guesses as before, until a newer one tells', () => {
    const { all, enc } = crowd(1);
    all[0].gear = { head: it0('helm', 4, 3), chest: it0('cuirass', 4, 3) };
    const row = enc.diff(true, true)!.a![0];
    // (the fourteen an older page knows stand where they stood)
    expect(row).toHaveLength(15);
    expect(row.slice(8, 14)).toEqual([all[0].look.tunic, all[0].look.hair, all[0].look.skin, 0, 0, 1]);
    const p = page();
    const v = new FolkView();
    v.apply({ a: [row.slice(0, 14) as unknown as FolkAdd] }, 10);
    v.step(p, 10, 0.016);
    const a = p.sim.byId(all[0].id)!;
    expect([wornGuessed(a), a.gear.head?.base, a.gear.chest]).toEqual([true, 'helm', undefined]);
    v.apply({ a: [row] }, 11);
    v.step(p, 11, 0.016);
    expect([wornGuessed(a), a.gear.head?.tier, a.gear.chest?.tier]).toEqual([false, 4, 4]);
  });

  it('a screen of 60: at most 11 bytes more for each as they come into view, none after', () => {
    const { all, enc } = crowd(60);
    all.forEach((a, i) => (a.gear = { weapon: it0('sword', i % 5, i % 5), ...(i % 4 ? metal(i % 5, i % 6) : hide(i % 5, i % 6)) }));
    const rows = enc.diff(true, true)!.a!;
    expect(rows).toHaveLength(60);
    const now = JSON.stringify(rows).length / 60;
    const was = JSON.stringify(rows.map((r) => r.slice(0, 14))).length / 60;
    console.info(`an add row: ${was.toFixed(1)} -> ${now.toFixed(1)} bytes (60 in view)`);
    expect(now - was).toBeLessThanOrEqual(11);
    expect(enc.diff(false)).toBeNull();
    const key = enc.diff(true)!;
    expect([key.a, key.u!.length, key.u!.every((r) => r.length === 6)]).toEqual([undefined, 60, true]);
  });
});
