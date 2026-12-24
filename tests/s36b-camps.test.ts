// S3.6b (docs/design/server-s3.md "Build plan S3.6b" §2, "Camps"): a cleared camp pays every player who did their share,
// each as the acting one. In the solo game nothing changes (the pin below, recorded before the edit).
import './before-kiln'; // the pins are older than Kilncraft
import './before-beasts'; // the pin is older than the beasts' revised tables
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { MAT } from '../src/data/items';
import { charOf, type Actor } from '../src/game/actor';
import { campKind, campRuntime, campTrophy, spawnCamp } from '../src/game/camps';
import { applyElite, rollEliteMods } from '../src/game/elites';
import type { Game, Ref } from '../src/game/game';
import type { Camp } from '../src/game/world';
import { as, fresh, heard, withKeeper } from './s33b-kit';
import { coarse } from './tzpin';

const hash = (v: unknown) => createHash('sha1').update(coarse(v)).digest('hex').slice(0, 16);

/** Zone `zone`'s first camp filled anew, its dice set; `share` of each member's health goes to each ref, the last ref strikes the last blow. */
function clear(g: Game, zone: number, share: Record<Ref, number>, seed = 11) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  g.monsters = g.monsters.filter((m) => m.camp !== c.i);
  campRuntime(g).live.delete(c.i);
  g.r.state = seed;
  const members = spawnCamp(g, c).members;
  g.loot = [];
  const said = g.chat.length;
  const refs = Object.keys(share);
  for (const m of members) {
    for (const r of refs) m.contrib.set(r, m.maxHp * share[r]);
    m.hp = 1;
    m.contrib.set(refs[refs.length - 1], m.contrib.get(refs[refs.length - 1])! - 1);
    g.hitMonster(m, 1e9, refs[refs.length - 1]);
  }
  const banner = (l: { x: number; y: number }) => Math.abs(l.x - c.x - 0.5) < 0.6 && l.y >= c.y + 1.1 && l.y <= c.y + 1.7;
  return { c, members, lines: g.chat.slice(said), cache: g.loot.filter(banner) };
}

/** `clear` member by member: the leader made elite when asked, `beforeLast` run before the last blow (the last ref's). */
function stage(g: Game, zone: number, share: Record<Ref, number>, o: { elite?: boolean; beforeLast?: () => void } = {}) {
  const c = g.world.camps.find((x) => x.zone === zone)!;
  g.monsters = g.monsters.filter((m) => m.camp !== c.i);
  campRuntime(g).live.delete(c.i);
  g.r.state = 11;
  const members = spawnCamp(g, c).members;
  const lead = members.find((m) => m.leader)!;
  if (o.elite && !lead.elite) {
    const { mods, title } = rollEliteMods(new RNG(7));
    applyElite(lead, mods, title);
  }
  g.loot = [];
  const said = g.chat.length;
  const refs = Object.keys(share);
  const last = refs[refs.length - 1];
  for (const m of members) for (const r of refs) m.contrib.set(r, m.maxHp * share[r]);
  members.forEach((m, i) => {
    if (i === members.length - 1) o.beforeLast?.();
    m.hp = 1;
    m.contrib.set(last, m.contrib.get(last)! - 1);
    g.hitMonster(m, 1e9, last);
  });
  return { c, members, lines: g.chat.slice(said) };
}

/**
 * `ref`'s drops of the cache at the banner: its coin on its own spot, goods and gear at their two exact heights. (A
 * kill's coin lies at the monster's feet, half-way between tiles; its goods and gear are scattered.)
 */
function cacheOf(g: Game, c: Camp, ref: Ref) {
  const by = c.y + 1.2;
  return g.loot.filter((l) => l.owner === ref && (l.entry ? [by + 0.2, by + 0.3].includes(l.y) : l.x === c.x + 0.5 && l.y === by));
}

/** `ref` has one whole cache: coin, goods and at most one piece of gear, in the sizes of a full one. */
function whole(g: Game, c: Camp, leadGold: number, ref: Ref) {
  const k = campKind(c);
  const cache = cacheOf(g, c, ref);
  const coin = cache.filter((l) => !l.entry);
  const goods = cache.flatMap((l) => (l.entry?.kind === 'mat' ? [l.entry] : []));
  const gear = cache.flatMap((l) => (l.entry?.kind === 'item' ? [l.entry.item] : []));
  expect([coin.length, goods.length, gear.length <= 1]).toEqual([1, 1, true]);
  expect(coin[0].gold).toBeGreaterThanOrEqual(Math.round(leadGold * 1.5));
  expect(coin[0].gold).toBeLessThanOrEqual(Math.round(leadGold * 2.5));
  expect(goods[0].id).toBe(k.cache.mat);
  expect(goods[0].qty).toBeGreaterThanOrEqual(k.cache.min);
  expect(goods[0].qty).toBeLessThanOrEqual(k.cache.max);
  return { cache, gold: coin[0].gold, qty: goods[0].qty, gear };
}

const campsOf = (g: Game, a: Actor) => charOf(g, a).stats.camps ?? 0;
const toastOf = (c: Camp) => `Camp cleared: ${campKind(c).name}! ${campKind(c).leaderName}'s cache lies by the banner.`;
const cacheLine = (c: Camp, gold: number, qty: number) => `${campKind(c).leaderName}'s cache: ${gold}g and ${qty} ${MAT[campKind(c).cache.mat].name}, by the camp's banner.`;
const clearedIn = (lines: { text: string; kind: string }[]) => {
  const l = lines.filter((x) => x.text.includes('has been cleared'));
  expect(l.map((x) => x.kind)).toEqual(['event']);
  return l[0].text;
};
/** What `ref` was told about a cache or a trophy. */
const toldOfLoot = (said: { ref: string; text: string }[], ref: Ref) => said.filter((s) => s.ref === ref && /cache|Camp cleared|trophy/.test(s.text)).map((s) => s.text);

describe('S3.6b: a cleared camp', () => {
  it('solo: alone, beside an adventurer who strikes last, and with too small a share: the same as ever', () => {
    const g = fresh();
    const w = g.s.agents[0];
    w.online = true;
    const got: unknown[] = [];
    for (const [zone, share] of [[1, { player: 1 }], [2, { player: 0.5, [w.id]: 0.5 }], [2, { [w.id]: 0.4, player: 0.6 }], [3, { player: 0.1, [w.id]: 0.9 }]] as [number, Record<Ref, number>][]) {
      const r = clear(g, zone, share, 11 + got.length);
      got.push([r.lines.map((l) => [l.from, l.text, l.kind, l.color]), g.loot.map((l) => [l.owner, l.x, l.y, l.gold, l.entry && (l.entry.kind === 'mat' ? [l.entry.id, l.entry.qty] : l.entry.item.name)]), g.r.state, g.p.stats.camps, w.gold]);
    }
    const pin = `${hash(got)}`;
    if (process.env.S36_PRINT) console.log(pin, JSON.stringify(got.map((x) => (x as unknown[][])[1].length)));
    expect(pin).toBe('3b9567a30fe89117');
  });

  it('two players and a keeper, 50/50, the last blow struck by either or by an adventurer: each has a whole cache of their own at the banner (coin, goods, perhaps gear) that only they can take, `stats.camps` one more, their own toast and "cache" line; the line of the clearing names both, once', () => {
    const { g, a, b, k } = withKeeper();
    const w = g.s.agents[0];
    w.online = true;
    const said = heard(g);
    const cases: Record<Ref, number>[] = [
      { [b.ref]: 0.5, [a.ref]: 0.5 },
      { [a.ref]: 0.5, [b.ref]: 0.5 },
      { [a.ref]: 0.5, [b.ref]: 0.5, [w.id]: 0 },
    ];
    let gear = 0;
    cases.forEach((share, i) => {
      const before = [campsOf(g, a), campsOf(g, b)];
      const mark = said.length;
      const r = as(g, k, () => clear(g, 1, share, 11 + i));
      const leadGold = r.members.find((m) => m.leader)!.gold;
      expect(clearedIn(r.lines)).toMatch(/ by (Wick, Bryn|Bryn, Wick)\./);
      expect([campsOf(g, a), campsOf(g, b)]).toEqual([before[0] + 1, before[1] + 1]);
      const heardNow = said.slice(mark);
      for (const [p, other] of [[a, b], [b, a]]) {
        const mine = whole(g, r.c, leadGold, p.ref);
        gear += mine.gear.length;
        expect(toldOfLoot(heardNow, p.ref)).toEqual([toastOf(r.c), cacheLine(r.c, mine.gold, mine.qty)]);
        for (const l of mine.cache) {
          const gold = charOf(g, p).gold;
          const coin = l.gold;
          expect(as(g, other, () => g.pickUp(l))).toBe(false);
          expect(l.gold).toBe(coin);
          expect(as(g, p, () => g.pickUp(l))).toBe(true);
          expect(charOf(g, p).gold).toBe(gold + coin);
        }
      }
    });
    expect(gear).toBeGreaterThan(0);
  });

  it('a player with less than MIN_SHARE (15 %) of all the damage is not paid, not told, not counted, and is not named', () => {
    const { g, a, b, k } = withKeeper();
    const w = g.s.agents[0];
    w.online = true;
    const said = heard(g);
    const cases: Record<Ref, number>[] = [
      { [b.ref]: 0.14, [a.ref]: 0.86 },
      { [a.ref]: 0.86, [b.ref]: 0.14 },
      // (14 % of all the damage, though more than 15 % of the players')
      { [a.ref]: 0.5, [b.ref]: 0.14, [w.id]: 0.36 },
    ];
    for (const share of cases) {
      const before = campsOf(g, b);
      const mark = said.length;
      const r = as(g, k, () => clear(g, 2, share));
      whole(g, r.c, r.members.find((m) => m.leader)!.gold, a.ref);
      expect(cacheOf(g, r.c, b.ref)).toEqual([]);
      expect(toldOfLoot(said.slice(mark), b.ref)).toEqual([]);
      expect(campsOf(g, b)).toBe(before);
      const line = clearedIn(r.lines);
      expect(line).toContain('Wick');
      expect(line).not.toContain('Bryn');
    }
    // (the same staging just over the line pays them)
    const r = as(g, k, () => clear(g, 2, { [a.ref]: 0.84, [b.ref]: 0.16 }));
    whole(g, r.c, r.members.find((m) => m.leader)!.gold, b.ref);
  });

  it('a player who has left the game by then is "a stranger" in the line and is paid nothing, now or at their next join; the others are paid as if they were there', () => {
    const { g, a, b, k } = withKeeper();
    const w = g.s.agents[0];
    w.online = true;
    const said = heard(g);
    let mark = 0;
    let kept = '';
    const held = () => JSON.stringify([b.ch.gold, b.ch.inv, b.ch.stats.camps ?? 0]);
    const bag = () => w.bag[campKind(g.world.camps.find((x) => x.zone === 2)!).cache.mat] ?? 0;
    let bagBefore = 0;
    const r = as(g, k, () =>
      stage(g, 2, { [b.ref]: 0.4, [w.id]: 0.25, [a.ref]: 0.35 }, {
        beforeLast: () => {
          g.removeActor(b.id);
          kept = held();
          bagBefore = bag();
          mark = said.length;
        },
      }),
    );
    const cache = campKind(r.c);
    const line = clearedIn(r.lines);
    expect(line).toContain(' by a stranger, Wick, ');
    expect(line).toContain(w.name);
    expect(line).not.toContain('Bryn');
    expect(cacheOf(g, r.c, b.ref)).toEqual([]);
    expect(toldOfLoot(said.slice(mark), b.ref)).toEqual([]);
    expect(held()).toBe(kept);
    // the player and the adventurer still there: a whole share each
    const mine = whole(g, r.c, r.members.find((m) => m.leader)!.gold, a.ref);
    expect(toldOfLoot(said.slice(mark), a.ref)).toEqual([toastOf(r.c), cacheLine(r.c, mine.gold, mine.qty)]);
    expect(campsOf(g, a)).toBe(1);
    expect(bag() - bagBefore).toBeGreaterThanOrEqual(cache.cache.min);
    expect(bag() - bagBefore).toBeLessThanOrEqual(cache.cache.max);
    // the next join brings nothing
    mark = said.length;
    const loot = g.loot.length;
    const back = g.addActor(b.id, b.ref, b.ch, b.mine);
    expect(JSON.stringify([back.ch.gold, back.ch.inv, back.ch.stats.camps ?? 0])).toBe(kept);
    expect(g.loot.length).toBe(loot);
    expect(cacheOf(g, r.c, back.ref)).toEqual([]);
    expect(toldOfLoot(said.slice(mark), back.ref)).toEqual([]);
  });

  it("an elite leader's trophy lies there for the player who did the most, theirs alone; if that player has left, there is none (never the next one's)", () => {
    const trophy = campTrophy(1)!;
    const lying = (g: Game) => g.loot.filter((l) => l.entry?.kind === 'item' && l.entry.item.uniqueId === trophy.id);
    const { g, a, b, k } = withKeeper();
    const said = heard(g);
    // the trophy's own dice follow the moment: find one at which it drops
    let found: ReturnType<typeof stage> | undefined;
    let t = 0;
    let mark = 0;
    for (let i = 0; i < 60 && !found; i++) {
      g.s.time = t = 2000 + i * 53;
      mark = said.length;
      const r = as(g, k, () => stage(g, 1, { [b.ref]: 0.6, [a.ref]: 0.4 }, { elite: true }));
      if (lying(g).length) found = r;
    }
    expect(found).toBeTruthy();
    const c = found!.c;
    const [l, ...more] = lying(g);
    expect(more).toEqual([]);
    expect([l.owner, l.x, l.y]).toEqual([b.ref, c.x + 0.5, c.y + 1.6]);
    const toldTrophy = (ref: Ref) => said.slice(mark).filter((s) => s.ref === ref && s.text.includes('trophy')).length;
    expect([toldTrophy(a.ref), toldTrophy(b.ref)]).toEqual([0, 2]);
    expect(as(g, a, () => g.pickUp(l))).toBe(false);
    expect(as(g, b, () => g.pickUp(l))).toBe(true);

    // the same moment and camp, with a second player and an adventurer behind: there, then gone
    for (const leaves of [false, true]) {
      const two = withKeeper();
      const w = two.g.s.agents[0];
      w.online = true;
      two.g.s.time = t;
      const told = heard(two.g);
      const r = as(two.g, two.k, () =>
        stage(two.g, 1, { [two.b.ref]: 0.5, [w.id]: 0.2, [two.a.ref]: 0.3 }, { elite: true, beforeLast: () => leaves && two.g.removeActor(two.b.id) }),
      );
      expect(lying(two.g).map((x) => x.owner)).toEqual(leaves ? [] : [two.b.ref]);
      if (!leaves) continue;
      expect(clearedIn(r.lines)).toContain(' by a stranger, ');
      whole(two.g, r.c, r.members.find((m) => m.leader)!.gold, two.a.ref);
      expect(told.filter((s) => s.text.includes('trophy'))).toEqual([]);
      expect(r.lines.filter((x) => x.text.includes('trophy'))).toEqual([]);
      expect((w.deeds ?? []).filter((d) => d.text.startsWith('Took ['))).toEqual([]);
    }
  });

  it('what a player finds is rolled with their own magic find, not that of the one who struck last', () => {
    const HUGE = 1e7; // every roll at this much is a legendary
    for (const [mfA, mfB] of [[0, HUGE], [HUGE, 0]]) {
      const { g, a, b, k } = withKeeper();
      for (const p of [a, b]) {
        charOf(g, p).xp.combat = 1e9; // no level-up, so nothing works the stats out again mid-clear
        as(g, p, () => g.recalc());
      }
      const found: Record<Ref, number[]> = { [a.ref]: [], [b.ref]: [] };
      for (let seed = 11; seed < 23; seed++) {
        a.rt.stats.magicFind = mfA;
        b.rt.stats.magicFind = mfB;
        // (a strikes the last blow)
        const r = as(g, k, () => clear(g, 2, { [b.ref]: 0.5, [a.ref]: 0.5 }, seed));
        expect([a.rt.stats.magicFind, b.rt.stats.magicFind]).toEqual([mfA, mfB]);
        for (const p of [a, b]) found[p.ref].push(...whole(g, r.c, r.members.find((m) => m.leader)!.gold, p.ref).gear.map((it) => it.rarity));
      }
      for (const [p, mf] of [[a, mfA], [b, mfB]] as [Actor, number][]) {
        expect(found[p.ref].length).toBeGreaterThan(0);
        if (mf === HUGE) expect(found[p.ref].every((x) => x === 4)).toBe(true);
        else expect(found[p.ref].every((x) => x < 4)).toBe(true);
      }
    }
  });
});
