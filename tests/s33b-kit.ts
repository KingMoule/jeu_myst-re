// S3.3b tests' shared staging (docs/design/server-s3.md "Build plan S3.3b" §6): two players on the solo map, a rift or
// a colossus put near a place by state only, everything said to each player. No assertions here.
import { RNG } from '../src/core/rng';
import { charOf, type Actor, type PlayerWorld } from '../src/game/actor';
import { Game, type Monster } from '../src/game/game';
import { placeSite } from '../src/game/places';
import { newGame } from '../src/game/save';
import type { AgentState } from '../src/game/state';
import { spawnWorldBoss } from '../src/game/worldboss';
import type { PlaceSite } from '../src/game/world';

export const SEED = 3306;
/** A new solo game whose loot and damage rolls are seeded too (`Game.r` starts from the clock). */
export function fresh(seed = SEED): Game {
  const g = new Game(newGame('Wick', seed), seed);
  g.r = new RNG(7);
  return g;
}

/** Another player (ref `p:<name>`) where the first one stands, with a fresh PlayerWorld or the saved `mine`. */
export function second(g: Game, name = 'Bryn', mine?: PlayerWorld): Actor {
  const ch = newGame(name, SEED).player;
  ch.x = g.p.x;
  ch.y = g.p.y;
  return g.addActor(name.toLowerCase(), `p:${name}`, ch, mine);
}

/** `fn` as actor `a` (their reads and clicks). */
export const as = <T,>(g: Game, a: Actor, fn: () => T): T => g.withActor(a, fn);
export const site = (g: Game, id: string): PlaceSite => placeSite(g, id)!;

export function put(g: Game, a: Actor, x: number, y: number) {
  const c = charOf(g, a);
  c.x = x;
  c.y = y;
}

/** Player `a` stands within reach of place `id`. */
export function standBy(g: Game, a: Actor, id: string): PlaceSite {
  const s = site(g, id);
  const [x, y] = g.world.approachTile(s.x, s.y, s.x, s.y + 3)!;
  put(g, a, x + 0.5, y + 0.5);
  return s;
}

/** A rift open 6 tiles from place `id` (state only: tick with `placesTick(g, true)`; the sim would close it). */
export function openRift(g: Game, id: string, name = 'The Hollow Mother') {
  const s = site(g, id);
  const x = s.x + 5;
  const y = s.y + 3;
  Object.assign(g.s.rift, { active: true, x, y, zone: g.world.zoneAt(x, y), bossName: name, closesAt: g.now + 480, contrib: {} });
}
export function closeRift(g: Game) {
  g.s.rift.active = false;
}

/** A colossus 4 tiles from place `id`, staying there (it survives `g.update`). It is gone once `dead`. */
export function bossNear(g: Game, id: string): Monster {
  const s = site(g, id);
  const m = spawnWorldBoss(g, Math.floor(g.now / 3000) + 1, g.now + 900);
  m.x = m.homeX = s.x + 4.5;
  m.y = m.homeY = s.y + 0.5;
  return m;
}

/** The first adventurer, online and awake, 3 tiles from place `id`; every other one offline (nobody else sees it). */
export function witness(g: Game, id: string): AgentState {
  const s = site(g, id);
  const [w, ...rest] = g.s.agents;
  for (const a of rest) a.online = false;
  w.online = true;
  w.hp = Math.max(1, w.hp);
  w.x = s.x + 3.5;
  w.y = s.y + 0.5;
  return w;
}

/** Everything said (chat) and toasted from now on, with the ref of the player it was said to. */
export function heard(g: Game): { ref: string; text: string }[] {
  const out: { ref: string; text: string }[] = [];
  g.on('chat', (m: { text: string }) => out.push({ ref: g.actor.ref, text: m.text }));
  g.on('toast', (text: string) => out.push({ ref: g.actor.ref, text }));
  return out;
}

/** Two players and a keeper (realm phases run as it, parked in a corner), nothing able to engage the players. */
export function withKeeper(seed = SEED) {
  const g = fresh(seed);
  g.wallClock = () => 1797000000000;
  const a = g.actor;
  const b = second(g);
  const kch = newGame('Keeper', seed).player;
  kch.x = 1.5;
  kch.y = 1.5;
  const k = g.useKeeper(kch);
  a.rt.invuln = b.rt.invuln = 1e9;
  return { g, a, b, k };
}
