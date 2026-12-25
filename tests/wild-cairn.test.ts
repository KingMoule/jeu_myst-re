import { describe, expect, it } from 'vitest';
import { xpForLevel } from '../src/data/skills';
import { quiet } from '../src/audio/field';
import { behaviorTakenMul, hazardMonsters, sidestep } from '../src/game/behaviors';
import { farMarks } from '../src/game/farmarks';
import type { Game, Monster, Ref } from '../src/game/game';
import { findTarget } from '../src/game/goalmarker';
import { realm2Chunk } from '../src/game/realm/chunk';
import { harnessRealm } from '../src/game/realm/harness';
import { RealmPlan } from '../src/game/realm/plan';
import { newGame } from '../src/game/save';
import { LEASH_R } from '../src/game/shares';
import { CAIRN_FLOOR, CAIRN_SEE, CAIRN_STONE, CAIRN_WAKE, STOMP_MUL, STOMP_R, STOMP_WIND, cairnHours, stompWindup, unstirred } from '../src/game/wild/cairn';
import { wildAbed, wildLeave } from '../src/game/wildbeasts';
import type { World } from '../src/game/world';
import { DAY_CYCLE_MS, dayPhase, timeOfDay } from '../src/render/daylight';
import { peopled } from './r2live-kit';
import { setup, tick } from './wild-kit';

const CAIRN = 'cairnback';
const hour = (phase: number) => () => (1000 + phase) * DAY_CYCLE_MS;
const DAY = hour(0.3);
const DUSK = hour(0.56);
const NIGHT = hour(0.8);
const DAWN = hour(0.95);

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** A cairn `dx` tiles west of the player, a heap by day after its first tick. */
function heap(dx: number, life = 1e7) {
  const s = setup(CAIRN, dx);
  s.g.wallClock = DAY;
  s.m.hp = s.m.maxHp = life;
  tick(s.g, 0.04);
  return s;
}
/** Every marked blow from here on (ordinary swings at a player do not go this way). */
function marks(g: Game) {
  const out: { ref: Ref; dmg: number }[] = [];
  const strike = g.monsterStrike.bind(g);
  g.monsterStrike = (m: Monster, ref: Ref, dmg: number, melee?: boolean) => {
    out.push({ ref, dmg });
    strike(m, ref, dmg, melee);
  };
  return out;
}
const floats = (g: Game, text: string) => g.floaters.filter((f) => f.text === text).length;
/** Keeps the player `d` tiles east of the beast, wherever it walks. */
const beside = (g: Game, m: Monster, d: number) => () => {
  g.p.x = m.x + d;
  g.p.y = m.y;
};

describe('the cairn (ticket W1-B: src/game/wild/cairn.ts)', () => {
  it('by day a heap: it neither moves nor notices anyone, however near and however long, and a blow does CAIRN_STONE', () => {
    const { g, m } = heap(0.6);
    const [x, y, hp] = [m.x, m.y, g.p.hp];
    tick(g, 60, () => void (g.p.y = y + Math.sin(g.now * 3) * 0.5));
    expect([m.heaped, m.upAt, m.target, m.x, m.y]).toEqual([true, undefined, null, x, y]);
    expect(g.p.hp).toBeGreaterThanOrEqual(hp);
    expect(behaviorTakenMul(g, m, 'player')).toBe(CAIRN_STONE);
    let was = m.hp;
    g.hitMonster(m, 1000, 'player');
    const dull = was - m.hp;
    g.hitMonster(m, 1000, 'player');
    expect(floats(g, 'stone!')).toBe(1);
    expect(m.target).toBeNull();
    // cracked, it does not mend where it lies
    const cracked = m.hp;
    tick(g, 30);
    expect([m.hp, m.heaped]).toEqual([cracked, true]);
    // the same blow on one that is up
    m.heaped = undefined;
    was = m.hp;
    g.hitMonster(m, 1000, 'player');
    expect(dull / (was - m.hp)).toBeCloseTo(CAIRN_STONE, 6);
  });

  it('nothing on the page names a heap that has not stirred: no goal arrow, no far mark, no blow of the hotbar turned on it unasked, no voice', () => {
    const { g, m } = heap(1);
    g.monsters.splice(0, g.monsters.length, m);
    Object.assign(g, { chunked: true });
    m.elite = { mods: [], color: '#fff', shield: 0 } as unknown as Monster['elite'];
    const told = () => [unstirred(m), farMarks(g).length, g.nearestMonster(5) === m, quiet(m)];
    const arrow = () => findTarget({ monster: true }, { px: g.p.x, py: g.p.y, nodes: [], stations: [], monsters: [{ ...m, elite: undefined }] })?.label;
    expect([...told(), arrow()]).toEqual([true, 0, false, true, undefined]);
    // getting up, it is a beast like any other
    m.upAt = g.now + 1;
    expect([...told(), arrow()]).toEqual([false, 1, true, false, 'Cairnback']);
  });

  it('by day, no blow takes it under CAIRN_FLOOR; the one that gets there gets it up, and it fights whoever struck it with the life it has left, then settles where it was with its life back once nobody is at it', () => {
    const { g, m } = heap(1.2, 1000);
    const hit = marks(g);
    // one blow that would have killed it twice over
    g.hitMonster(m, 1e9, 'player');
    expect([m.dead ?? false, m.hp, m.heaped, m.target]).toEqual([false, 1000 * CAIRN_FLOOR, true, 'player']);
    expect(m.upAt).toBeCloseTo(g.now + CAIRN_WAKE, 9);
    expect(floats(g, 'stirs...')).toBe(1);
    // the shares count the life taken, not the blow
    expect(m.contrib.get('player')).toBeCloseTo(1000 * (1 - CAIRN_FLOOR), 6);
    // stirring: still stone, and still not under its floor
    expect(behaviorTakenMul(g, m, 'player')).toBe(CAIRN_STONE);
    g.hitMonster(m, 1e9, 'player');
    expect([m.hp, m.target, m.upAt !== undefined]).toEqual([500, 'player', true]);
    expect(m.contrib.get('player')).toBeCloseTo(500, 6);
    tick(g, CAIRN_WAKE + 0.1);
    expect([m.heaped, m.upAt, m.roseHp, m.stomps, m.target]).toEqual([undefined, undefined, 500, 1, 'player']);
    expect(hit.map((h) => h.ref)).toEqual(['player']);
    expect(behaviorTakenMul(g, m, 'player')).toBe(1);
    const hp = g.p.hp;
    tick(g, 4);
    expect(g.p.hp).toBeLessThan(hp);
    // nobody at it any more (as at a leash, a death, a player gone)
    const safe = g.world.safeAt.bind(g.world);
    g.world.safeAt = () => true;
    tick(g, 0.02);
    g.world.safeAt = safe;
    g.p.x += 40;
    const [x, y] = [m.x, m.y];
    tick(g, 1);
    expect([m.heaped, m.hp, m.contrib.size, m.roseHp, m.stomps, m.target]).toEqual([true, 1000, 0, undefined, undefined, null]);
    expect(gap(m, { x, y })).toBeLessThan(0.1);
  });

  it('led past its leash it settles just inside it, so whoever gets it up next can still fight it', () => {
    const { g, m, x, y } = heap(1.2, 1000);
    const w = g.world as World;
    for (let dy = -2; dy <= 2; dy++) for (let dx = 0; dx <= 24; dx++) w.solid[w.idx(Math.floor(x) + dx, Math.floor(y) + dy)] = 0;
    g.hitMonster(m, 1e9, 'player');
    tick(g, CAIRN_WAKE + 0.1);
    for (let k = 0; k < 2000 && !m.heaped; k++) tick(g, 0.02, beside(g, m, 1.5));
    const out = () => gap(m, { x: m.homeX, y: m.homeY });
    expect(m.heaped).toBe(true);
    expect(out()).toBeGreaterThan(LEASH_R - 0.5);
    expect(out()).toBeLessThanOrEqual(LEASH_R);
    g.p.x = m.x - 1.2;
    g.p.y = m.y;
    g.hitMonster(m, 1e9, 'player');
    tick(g, CAIRN_WAKE + 1);
    expect([m.heaped, m.target, m.hp]).toEqual([undefined, 'player', 500]);
  });

  it('it leaves gear as often as the kinds that hunt (20 in 100), though its `aggro` is 0', () => {
    const { g, m } = heap(1.2);
    const asked: number[] = [];
    const chance = g.r.chance.bind(g.r);
    g.r.chance = (p: number) => (asked.push(p), chance(p));
    m.def = { ...m.def, drops: [] };
    g.rewardPlayerKill(m);
    expect(asked[0]).toBeCloseTo(0.2, 9);
  });

  it('at dusk it is up after CAIRN_WAKE by itself, sees at CAIRN_SEE; at dawn one in a fight ends its fight first', () => {
    const { g, m } = heap(20);
    g.wallClock = DUSK;
    tick(g, 0.02);
    expect([m.heaped, floats(g, 'stirs...')]).toEqual([true, 1]);
    expect(m.upAt).toBeCloseTo(g.now + CAIRN_WAKE, 9);
    tick(g, CAIRN_WAKE - 0.1);
    expect(m.heaped).toBe(true);
    tick(g, 0.2);
    expect([m.heaped, m.target, m.roseHp]).toEqual([undefined, null, 1e7]);
    tick(g, 3, beside(g, m, CAIRN_SEE + 0.2));
    expect(m.target).toBeNull();
    tick(g, 0.6, beside(g, m, CAIRN_SEE - 0.2));
    expect(m.target).toBe('player');
    // dawn finds it fighting: it goes on, and so does day
    g.wallClock = DAWN;
    g.p.x = m.x + 1.2;
    m.hp = 6e6;
    tick(g, 2);
    g.wallClock = DAY;
    tick(g, 2);
    expect([m.heaped, m.target, m.hp]).toEqual([undefined, 'player', 6e6]);
    m.target = null;
    tick(g, 0.02);
    expect([m.heaped, m.hp, m.stompOff]).toEqual([true, 1e7, undefined]);
  });

  it('struck as the hour turns, before it has stirred: it gets up by itself, and fights with what is left of it', () => {
    const { g, m } = heap(1.2, 1000);
    g.wallClock = DUSK;
    g.hitMonster(m, 100, 'player');
    const left = m.hp;
    expect([left < 1000, m.target]).toEqual([true, null]);
    tick(g, 0.02);
    const at = m.upAt;
    expect(at).toBeDefined();
    g.hitMonster(m, 100, 'player');
    expect([m.target, m.upAt]).toEqual(['player', at]);
    const rising = m.hp;
    expect(rising).toBeLessThan(left);
    tick(g, CAIRN_WAKE + 0.1);
    expect([m.heaped, m.roseHp, m.target, floats(g, 'stirs...')]).toEqual([undefined, rising, 'player', 1]);
  });

  it('the ring: as it gets up, and once more at half the life it got up with; STOMP_MUL to whoever stands within STOMP_R as it lands, nothing outside', () => {
    const { g, m } = heap(STOMP_R - 0.3, 1000);
    const hit = marks(g);
    g.hitMonster(m, 1e9, 'player');
    expect(hazardMonsters(g)).toContain(m);
    tick(g, CAIRN_WAKE - 0.1);
    expect(hit).toEqual([]);
    expect(stompWindup(g.now, m)).toBeGreaterThan(0.8);
    tick(g, 0.2);
    expect(hit).toEqual([{ ref: 'player', dmg: m.dmg * STOMP_MUL }]);
    expect([m.stompOff, floats(g, 'Stamped!')]).toEqual([undefined, 1]);
    tick(g, 3);
    expect(m.stompOff).toBeUndefined();
    // half of what it got up with
    m.hp = m.roseHp! / 2;
    const spot = { x: m.x, y: m.y };
    const hp = g.p.hp;
    m.atkTimer = 0;
    tick(g, 0.02);
    expect(m.stompOff).toBeCloseTo(g.now + STOMP_WIND + 0.4, 9);
    expect(stompWindup(g.now, m)).toBe(0);
    expect(hazardMonsters(g)).toContain(m);
    // its foot up, it neither walks nor swings
    tick(g, STOMP_WIND + 0.3);
    expect([m.x, m.y, g.p.hp >= hp, hit.length]).toEqual([spot.x, spot.y, true, 1]);
    tick(g, 0.2);
    expect(hit.length).toBe(2);
    // never a third
    m.hp = 1;
    tick(g, 2);
    expect([m.stompOff, hit.length]).toEqual([undefined, 2]);

    // out of the ring as it lands: nothing
    const far = heap(STOMP_R + 0.3, 1000);
    const none = marks(far.g);
    far.g.wallClock = NIGHT;
    tick(far.g, CAIRN_WAKE + 0.1);
    expect([far.m.heaped, none.length]).toEqual([undefined, 0]);
  });

  it('a ring whose owner dies while it fills never lands', () => {
    const { g, m } = heap(1.2, 1000);
    const hit = marks(g);
    g.hitMonster(m, 1e9, 'player');
    tick(g, CAIRN_WAKE + 0.1);
    m.hp = 100;
    tick(g, 0.6);
    expect(m.stompOff).toBeDefined();
    g.hitMonster(m, 1e9, 'player');
    expect(m.dead).toBe(true);
    expect(hazardMonsters(g)).not.toContain(m);
    tick(g, 3);
    expect(hit.length).toBe(1);
  });

  it('two players on one: cracked by one and finished to its floor by the other, both counted, both under the ring', () => {
    const { g, m } = heap(1.2, 1000);
    const ch = newGame('Bryn', 9).player;
    ch.x = m.x - 1.2;
    ch.y = m.y;
    ch.hp = 1e9;
    ch.xp.combat = xpForLevel(60);
    const b = g.addActor('bryn', 'p:Bryn', ch);
    const hit = marks(g);
    g.hitMonster(m, 200, 'player');
    const first = 1000 - m.hp;
    expect([first > 0, m.hp > 500, m.target]).toEqual([true, true, null]);
    g.hitMonster(m, 1e9, b.ref);
    expect([m.hp, m.target]).toEqual([500, b.ref]);
    expect(m.contrib.get('player')).toBeCloseTo(first, 6);
    expect(m.contrib.get(b.ref)).toBeCloseTo(500 - first, 6);
    tick(g, CAIRN_WAKE + 0.1);
    expect(hit.map((h) => h.ref).sort()).toEqual(['p:Bryn', 'player']);
  });

  it('an adventurer helping: its blow cracks the heap and leaves it lying, the one that reaches the floor gets it up on the adventurer', () => {
    const { g, m } = heap(1.2, 1000);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, x: m.x - 1.2, y: m.y, hp: 1e9 });
    const hit = marks(g);
    g.hitMonster(m, 100, a.id);
    expect([m.hp < 1000, m.target, m.upAt]).toEqual([true, null, undefined]);
    g.hitMonster(m, 1e9, a.id);
    expect([m.hp, m.target]).toEqual([500, a.id]);
    tick(g, CAIRN_WAKE + 0.1);
    expect([m.heaped, m.target]).toEqual([undefined, a.id]);
    expect(hit.map((h) => h.ref)).toContain(a.id);
  });

  it('adventurers step out of the ring; they leave a heap be by day and hunt it by night', () => {
    const { g, m } = heap(20, 1000);
    expect([wildLeave(g, m), wildAbed(g, m.def)]).toEqual([true, true]);
    g.wallClock = NIGHT;
    expect(wildAbed(g, m.def)).toBe(false);
    tick(g, 0.02);
    // (stirring, it is a heap yet)
    expect(wildLeave(g, m)).toBe(true);
    const who = { id: 'a', x: m.x + 0.8, y: m.y };
    tick(g, CAIRN_WAKE - 0.2, () => void sidestep(g, who, 4, 0.02, 1));
    expect(gap(who, m)).toBeGreaterThan(STOMP_R);
    tick(g, 0.3);
    expect(wildLeave(g, m)).toBe(false);
  });

  it('one that appears by night lies heaped and stirs at once, so its first ring is seen', () => {
    const { g, m } = setup(CAIRN, 1.2);
    g.wallClock = NIGHT;
    const hit = marks(g);
    tick(g, 0.02);
    expect([m.heaped, floats(g, 'stirs...')]).toEqual([true, 1]);
    expect(m.stompOff).toBeCloseTo(g.now + CAIRN_WAKE, 9);
    tick(g, CAIRN_WAKE + 0.1);
    expect([m.heaped, m.stomps, hit.length]).toEqual([undefined, 1, 1]);
    // risen once, it does not lie down again before day
    m.target = null;
    g.p.x += 40;
    tick(g, 1);
    expect([m.heaped, floats(g, 'stirs...')]).toEqual([undefined, 1]);
  });

  it('by day, its quarry dead or gone, it turns on another who struck it and is near enough to notice; else it lies down', () => {
    const { g, m } = heap(1.2, 1000);
    const ch = newGame('Bryn', 9).player;
    ch.x = m.x - 1.2;
    ch.y = m.y;
    ch.hp = 1e9;
    ch.xp.combat = xpForLevel(60);
    const b = g.addActor('bryn', 'p:Bryn', ch);
    const a = g.s.agents[0];
    Object.assign(a, { online: true, x: m.x, y: m.y + 1.2, hp: 1e9 });
    g.hitMonster(m, 100, 'player');
    g.hitMonster(m, 100, a.id);
    g.hitMonster(m, 1e9, b.ref);
    tick(g, CAIRN_WAKE + 0.1);
    expect(m.target).toBe(b.ref);
    Object.assign(a, { x: m.x, y: m.y + 3 });
    const left = m.hp;
    // the one it was on dies: the nearest of the others who struck it
    g.withActor(b, () => g.playerDie(m.name));
    tick(g, 0.02);
    expect([m.target, m.heaped, m.hp]).toEqual(['player', undefined, left]);
    // that one walks somewhere safe (a leash would forget who struck it)
    const safe = g.world.safeAt.bind(g.world);
    g.world.safeAt = (x, y) => x === g.p.x && y === g.p.y;
    tick(g, 0.02);
    expect([m.target, m.hp, m.contrib.has('player')]).toEqual([a.id, left, true]);
    // the last logs off, and nobody who struck it is near: somebody who did not is no matter
    g.world.safeAt = safe;
    g.p.x = m.x + CAIRN_SEE + 1;
    a.online = false;
    tick(g, 0.04);
    expect([m.heaped, m.hp, m.target]).toEqual([true, 1000, null]);
  });

  it('after a stamp its next swing waits: whoever steps back in is not hit unwarned', () => {
    const { g, m } = heap(1.2, 1000);
    const hit = marks(g);
    g.hitMonster(m, 1e9, 'player');
    for (let k = 0; k < 200 && !hit.length; k++) tick(g, 0.02);
    expect(m.atkTimer).toBeGreaterThanOrEqual(0.8);
    const hp = g.p.hp;
    tick(g, 0.76);
    expect(g.p.hp).toBeGreaterThanOrEqual(hp);
    tick(g, 0.2);
    expect(g.p.hp).toBeLessThan(hp);
  });

  it('its hours are dusk and night exactly as timeOfDay tells them', () => {
    const told = (wall: number) => ['Dusk', 'Night'].includes(timeOfDay(dayPhase(wall)).part);
    const wrong: number[] = [];
    const ask = (wall: number) => void (cairnHours(wall) === told(wall) || wrong.push(wall));
    // a whole day, minute by minute, and either side of every change of part
    for (let t = 0; t < 86_400_000; t += 60_000) ask(1_800_000_000_000 + t);
    for (const at of [0, 0.06, 0.55, 0.7, 0.93]) for (const by of [-1, 0, 1]) ask(1000 * DAY_CYCLE_MS + Math.round(at * DAY_CYCLE_MS) + by);
    expect(wrong).toEqual([]);
  });

  it('left half beaten as its chunk falls asleep, it is forgotten: the one met on coming back is a whole heap', () => {
    const g = peopled(0);
    g.wallClock = DAY;
    const cfg = harnessRealm();
    const plan = new RealmPlan({ seed: cfg.seed, mapW: cfg.mapW, mapH: cfg.mapH, chunk: cfg.chunk, genVersion: cfg.genVersion });
    let at: { x: number; y: number } | undefined;
    for (let cy = 0; cy < 32 && !at; cy++) for (let cx = 0; cx < 32 && !at; cx++) at = realm2Chunk(plan, cx, cy).spawners.find((s) => s.def.id === CAIRN);
    const world = g as unknown as { followWorld(perTick?: number): void };
    const go = (x: number, y: number) => {
      g.p.x = x;
      g.p.y = y;
      world.followWorld(99);
    };
    const near = () => g.monsters.find((q) => q.def.id === CAIRN && !q.dead && gap(q, at!) < 8)!;
    go(at!.x + 0.5, at!.y + 0.5);
    const m = near();
    g.updateMonsters(0.02);
    g.hitMonster(m, m.maxHp * 0.2, 'player');
    expect([m.heaped, m.hp < m.maxHp]).toEqual([true, true]);
    go(at!.x > 1000 ? at!.x - 600 : at!.x + 600, at!.y);
    expect([m.dead, g.monsters.includes(m)]).toEqual([true, false]);
    go(at!.x + 0.5, at!.y + 0.5);
    const again = near();
    g.updateMonsters(0.02);
    expect([again === m, again.heaped, again.hp === again.maxHp]).toEqual([false, true, true]);
  }, 60000);
});
