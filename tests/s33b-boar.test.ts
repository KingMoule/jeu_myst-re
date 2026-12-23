// S3.3b Old Rootgrubber: one boar of the realm, woken by one player, each paid player's own first kill. docs/design/
// server-s3.md "Build plan S3.3b" §4 "Old Rootgrubber". Staging: tests/s33b-kit.ts; kills: set m.contrib, then
// m.hp = 1 and g.hitMonster(m, 1e6, ref) (the blow adds 1 to the striker's entry).
import { describe, expect, it } from 'vitest';
import { PLACE_LORE, ROOTGRUBBER_GOLD } from '../src/data/places';
import { charOf, mine, type Actor } from '../src/game/actor';
import type { Game, Monster } from '../src/game/game';
import { GOALS } from '../src/game/goals';
import { SLEEP_RANGE, ensurePlaces, placeFound, placesRuntime, placesTick, rootgrubber, usePlace } from '../src/game/places';
import { as, fresh, heard, put, second, site, standBy } from './s33b-kit';

/** Two players on the solo map, both tough enough that the wallow warns neither. */
function two() {
  const g = fresh();
  const a = g.actor;
  const b = second(g);
  charOf(g, a).xp.combat = 9000;
  charOf(g, b).xp.combat = 9000;
  return { g, a, b };
}

/** `p` stands by the wallow and clicks it. */
function click(g: Game, p: Actor) {
  const den = standBy(g, p, 'gw_den');
  return as(g, p, () => usePlace(g, den));
}

/** `p` wakes him: the boar. */
function wake(g: Game, p: Actor): Monster {
  expect(click(g, p)).toBe('wake');
  return rootgrubber(g)!;
}

/** The boar dies to `striker`'s blow, the damage already on him split as `shares` (fractions of his health). */
function fell(g: Game, m: Monster, striker: string, shares: [Actor, number][]) {
  for (const [p, share] of shares) m.contrib.set(p.ref, m.maxHp * share);
  m.hp = 1;
  g.hitMonster(m, 1e6, striker);
  expect(m.dead).toBe(true);
}

/** `p` walks SLEEP_RANGE + 2 tiles off the wallow. */
function walkOff(g: Game, p: Actor) {
  const den = site(g, 'gw_den');
  put(g, p, den.x + SLEEP_RANGE + 2, den.y);
}

const found = (g: Game, p: Actor) => as(g, p, () => placeFound(g, 'gw_den'));
const hoards = (g: Game, p: Actor) => g.loot.filter((l) => l.owner === p.ref && l.gold === ROOTGRUBBER_GOLD);
const FELL = "Old Rootgrubber fell to someone else's blade";
const LUMBERS = 'lumbers back into the wallow';
const DOWN = 'Old Rootgrubber is down!';

describe('S3.3b Old Rootgrubber', () => {
  it('b wakes him (combat xp 9000, standing by gw_den): target and boarBy are b\'s ref; a\'s click then is "none"; rootgrubber(g) is the same monster for both', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    expect(m.target).toBe(b.ref);
    expect(placesRuntime(g).boarBy).toBe(b.ref);
    expect(click(g, a)).toBe('none');
    expect(as(g, a, () => rootgrubber(g))).toBe(m);
    expect(as(g, b, () => rootgrubber(g))).toBe(m);
  });

  it('the under-levelled warning is each player\'s own: a "warn", then b "warn" (not "wake"), then a "wake"', () => {
    const { g, a, b } = two();
    charOf(g, a).xp.combat = 0;
    charOf(g, b).xp.combat = 0;
    expect(click(g, a)).toBe('warn');
    expect(click(g, b)).toBe('warn');
    expect(rootgrubber(g)).toBeNull();
    expect(click(g, a)).toBe('wake');
  });

  it('a and b at half his health each: gw_den found for both (g.s.places and b.mine.places); each owns one ROOTGRUBBER_GOLD pile and one more gear item of rarity 1 or more in their own bags (saved with them: he pays once); GOALS "rootgrubber" check true for both', () => {
    const { g, a, b } = two();
    const m = wake(g, a);
    const goal = GOALS.find((x) => x.id === 'rootgrubber')!;
    for (const p of [a, b]) {
      expect(found(g, p)).toBe(false);
      expect(as(g, p, () => goal.check(g))).toBe(false);
    }
    const fine = (p: Actor) => charOf(g, p).inv.filter((e) => e?.kind === 'item' && e.item.rarity >= 1).length;
    const had = new Map([a, b].map((p) => [p, fine(p)]));
    fell(g, m, a.ref, [[a, 0.5], [b, 0.5]]);
    expect(g.s.places?.found).toContain('gw_den');
    expect(b.mine.places?.found).toContain('gw_den');
    for (const p of [a, b]) {
      expect(hoards(g, p).length).toBe(1);
      expect(fine(p)).toBe(had.get(p)! + 1);
      expect(as(g, p, () => goal.check(g))).toBe(true);
    }
  });

  it('b already beat him (gw_den in b.mine found): a and b at half each: a gets the first-kill hoard, b none of it (no ROOTGRUBBER_GOLD pile, no "Old Rootgrubber is down!" toast), b\'s kill still counts (stats.kills +1)', () => {
    const { g, a, b } = two();
    as(g, b, () => ensurePlaces(mine(g)).found.push('gw_den'));
    const m = wake(g, a);
    const kills = [a, b].map((p) => charOf(g, p).stats.kills);
    const out = heard(g);
    fell(g, m, a.ref, [[a, 0.5], [b, 0.5]]);
    const told = (p: Actor, start: string) => out.filter((h) => h.ref === p.ref && h.text.startsWith(start)).length;
    expect(found(g, a)).toBe(true);
    expect(hoards(g, a).length).toBe(1);
    expect(told(a, DOWN)).toBe(1);
    expect(told(a, PLACE_LORE.gw_den)).toBe(1);
    expect(hoards(g, b).length).toBe(0);
    expect(told(b, DOWN)).toBe(0);
    expect(told(b, PLACE_LORE.gw_den)).toBe(0);
    expect(charOf(g, a).stats.kills).toBe(kills[0] + 1);
    expect(charOf(g, b).stats.kills).toBe(kills[1] + 1);
  });

  it('b dealt under 5%: a paid and found; b not found, hears "Old Rootgrubber fell to someone else\'s blade..." once, a does not; b may wake him again', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    const kills = [a, b].map((p) => charOf(g, p).stats.kills);
    const out = heard(g);
    fell(g, m, a.ref, [[a, 0.97], [b, 0.03]]);
    expect(charOf(g, a).stats.kills).toBe(kills[0] + 1);
    expect(hoards(g, a).length).toBe(1);
    expect(found(g, a)).toBe(true);
    expect(charOf(g, b).stats.kills).toBe(kills[1]);
    expect(hoards(g, b).length).toBe(0);
    expect(found(g, b)).toBe(false);
    expect(out.filter((h) => h.text.startsWith(FELL)).map((h) => h.ref)).toEqual([b.ref]);
    expect(rootgrubber(g)).toBeNull();
    const again = wake(g, b);
    expect(again).not.toBe(m);
    // a has found him now: unpaid on this one, they are told nothing
    fell(g, again, b.ref, [[b, 0.97], [a, 0.03]]);
    expect(found(g, b)).toBe(true);
    expect(out.filter((h) => h.text.startsWith(FELL)).map((h) => h.ref)).toEqual([b.ref]);
  });

  it('an adventurer kills him alone (m.contrib empty of players): his waker b hears the line once, a (never on him) hears nothing; nobody has found gw_den; a may wake him', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    expect(m.contrib.size).toBe(0);
    const out = heard(g);
    fell(g, m, g.s.agents[0].id, []);
    expect(out.filter((h) => h.ref === b.ref && h.text.startsWith(FELL)).length).toBe(1);
    expect(out.filter((h) => h.ref === a.ref)).toEqual([]);
    expect(found(g, a)).toBe(false);
    expect(found(g, b)).toBe(false);
    expect(wake(g, a)).not.toBe(m);
  });

  it('b woke him, a struck him: b walks SLEEP_RANGE + 2 tiles off, placesTick(g, true): still awake; a walks off too: asleep (dead, rootgrubber null), "lumbers back into the wallow" said once to each', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    standBy(g, a, 'gw_den');
    g.hitMonster(m, 5, a.ref);
    expect(m.contrib.has(a.ref)).toBe(true);
    expect(m.dead).toBe(false);
    const out = heard(g);
    walkOff(g, b);
    placesTick(g, true);
    expect(rootgrubber(g)).toBe(m);
    expect(m.dead).toBe(false);
    expect(out.filter((h) => h.text.includes(LUMBERS))).toEqual([]);
    walkOff(g, a);
    placesTick(g, true);
    expect(m.dead).toBe(true);
    expect(rootgrubber(g)).toBeNull();
    placesTick(g, true);
    expect(out.filter((h) => h.text.includes(LUMBERS)).map((h) => h.ref).sort()).toEqual([a.ref, b.ref].sort());
  });

  it('a bystander does not keep him awake: b woke him and walks off, a stands by the wallow without a blow: asleep, only b is told', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    standBy(g, a, 'gw_den');
    walkOff(g, b);
    const out = heard(g);
    placesTick(g, true);
    expect(m.dead).toBe(true);
    expect(rootgrubber(g)).toBeNull();
    expect(out.filter((h) => h.text.includes(LUMBERS)).map((h) => h.ref)).toEqual([b.ref]);
  });

  it('his waker b leaves the game (removeActor("bryn")), nobody else on him: asleep at the next placesTick, no line to a, no crash', () => {
    const { g, a, b } = two();
    const m = wake(g, b);
    standBy(g, a, 'gw_den');
    g.removeActor('bryn');
    const out = heard(g);
    expect(() => placesTick(g, true)).not.toThrow();
    expect(m.dead).toBe(true);
    expect(rootgrubber(g)).toBeNull();
    expect(out).toEqual([]);
  });

  it('his waker falls (hp 0) or goes below the Stair (rt.delve = {} as never), alone on him: asleep at the next placesTick', () => {
    const gone: ((g: Game, b: Actor) => void)[] = [(g, b) => (charOf(g, b).hp = 0), (_g, b) => (b.rt.delve = {} as never)];
    for (const leave of gone) {
      const { g, a, b } = two();
      const m = wake(g, b);
      standBy(g, a, 'gw_den');
      placesTick(g, true);
      expect(rootgrubber(g)).toBe(m);
      leave(g, b);
      placesTick(g, true);
      expect(m.dead).toBe(true);
      expect(rootgrubber(g)).toBeNull();
    }
  });
});
