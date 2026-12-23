// Realm 2.0 R1.0 (docs/design/map2.md §9, population2.md §11, server-s1.md §10): one object picks a realm's size,
// seed, zones and population rules. The solo browser game runs on `soloRealm()`, today's world and population exactly;
// the server's big realm (`plan: 'realm2'`) builds on it from R1.1 on. Never saved in the player's GameState: the
// solo config follows from the save's seed, and the server keeps its realm's config in `realms/<id>/`.
import { ZONES, type ZoneDef } from '../data/monsters';
import { MAP_H, MAP_W, World } from './world';
import type { GameWorld, WorldLike } from './worldlike';

/** The solo realm's world seed (every save carries it in `GameState.seed`). */
export const WORLD_SEED = 1337;

/** Simulation level of detail (population2.md §4): radii in tiles, caps in adventurers, steps in seconds. */
export interface RealmLod {
  on: boolean;
  live: number;
  liveOut: number;
  near: number;
  nearOut: number;
  liveCap: number;
  nearCap: number;
  nearStep: number;
  farStep: number;
}

/** The pace governor (population2.md §3): how far the adventurers may lead the players. */
export interface RealmPace {
  on: boolean;
  leadMin: number;
  leadMax: number;
}

/** What adventurers with money to spare want for their homes (docs/design/realm-purse.md; homes.ts). */
export interface RealmHomes {
  /** Gold they keep by them: only one with more than this thinks of the house. */
  purse: number;
  /** A visit to the Post: goods tried at random, bids at most; a bid is `over` x what the good goes for, at most `price` x its worth (nothing dearer is asked for); its share of the purse, its units at most. */
  tries: number;
  kinds: number;
  price: number;
  over: number;
  share: number;
  qty: number;
  /** The first good they try is one for the cellar or the stove (`CELLAR`). */
  cellar: boolean;
  /** Work on the house: this often (s, about), for this part of what they have over `purse`, at most `first` or as much as was put in before; under `least` they wait. */
  every: number;
  part: number;
  first: number;
  least: number;
}

/** Population rules (population2.md §11): the most adventurers, the first ones, their lifetime in days. */
export interface RealmPop {
  cap: number;
  p0: number;
  life: readonly [number, number];
  lod: RealmLod;
  pace: RealmPace;
  /** Absent (the solo realm): no homes, and nothing drawn for them. */
  homes?: RealmHomes;
}

export interface RealmConfig {
  id: string;
  /** 'solo': today's 200x200 world.ts map; 'realm2': the chunked Map 2.0 world (R1.1+, server only). */
  plan: 'solo' | 'realm2';
  seed: number;
  /** Bumped by a terrain-moving change after a realm launches (map2.md §4.1); 0 for solo, whose world may change. */
  genVersion: number;
  mapW: number;
  mapH: number;
  /** Generation chunk side in tiles; 0 = one flat map (solo). */
  chunk: number;
  /** The zones: the families and their bands (solo: ZONES). */
  zones: readonly ZoneDef[];
  pop: RealmPop;
}

/** Today's population: REALM_CAP, SEED_POPULATION and the 2-30 day stays of sim.ts (a test keeps them equal). */
const SOLO_POP: RealmPop = {
  cap: 160,
  p0: 84,
  life: [2, 30],
  // off: every online adventurer is simulated in full, as today (the radii are population2's, for reference)
  lod: { on: false, live: 64, liveOut: 80, near: 128, nearOut: 144, liveCap: 1200, nearCap: 4000, nearStep: 15, farStep: 120 },
  pace: { on: false, leadMin: 3, leadMax: 12 },
};

/** The solo realm on `seed` (the save's): today's size, zones and population. */
export function soloRealm(seed = WORLD_SEED): RealmConfig {
  return { id: 'solo', plan: 'solo', seed, genVersion: 0, mapW: MAP_W, mapH: MAP_H, chunk: 0, zones: ZONES, pop: SOLO_POP };
}

/** The world a realm config describes. Solo: today's `World`, from the per-seed template cache. */
export function buildWorld(cfg: RealmConfig): World {
  if (cfg.plan !== 'solo') throw new Error(`realm plan '${cfg.plan}' is a BigWorld: use buildRealmWorld (R1.4)`);
  if (cfg.mapW !== MAP_W || cfg.mapH !== MAP_H || cfg.chunk) throw new Error('a solo realm is one MAP_W x MAP_H map');
  return new World(cfg.seed);
}

/** Builders of the worlds of other plans, registered by their modules (the solo bundle never imports them). */
const realmWorlds = new Map<RealmConfig['plan'], (cfg: RealmConfig) => WorldLike>();

/** Register the world builder of a plan (`realm/bigworld.ts` registers 'realm2' when imported). */
export function registerRealmWorld(plan: RealmConfig['plan'], build: (cfg: RealmConfig) => WorldLike): void {
  realmWorlds.set(plan, build);
}

/**
 * The world of any realm behind `WorldLike` (R1.4): solo builds today's `World`; 'realm2' a `BigWorld` (chunk store,
 * portals, hierarchical paths), once `src/game/realm/bigworld.ts` is imported (the server and the dev harness do).
 */
export function buildRealmWorld(cfg: RealmConfig): WorldLike {
  if (cfg.plan === 'solo') return buildWorld(cfg);
  const build = realmWorlds.get(cfg.plan);
  if (!build) throw new Error(`realm plan '${cfg.plan}': import src/game/realm/bigworld first`);
  return build(cfg);
}

/** Builders of the game worlds (`Game.world`) of other plans (`realm/harness.ts` registers 'realm2' when imported). */
const gameWorlds = new Map<RealmConfig['plan'], (cfg: RealmConfig) => GameWorld>();

/** Register the game world builder of a plan (R1.5: the dev harness's chunked world). */
export function registerGameWorld(plan: RealmConfig['plan'], build: (cfg: RealmConfig) => GameWorld): void {
  gameWorlds.set(plan, build);
}

/**
 * The map a `Game` plays on (R1.5): solo builds today's `World`; 'realm2' the harness's chunked world (a `BigWorld`
 * with its awake chunks' nodes, spawners and hub stations), once `src/game/realm/harness.ts` is imported (the browser
 * loads it lazily behind `?realm=big`, so the solo bundle never carries it).
 */
export function buildGameWorld(cfg: RealmConfig): GameWorld {
  if (cfg.plan === 'solo') return buildWorld(cfg);
  const build = gameWorlds.get(cfg.plan);
  if (!build) throw new Error(`realm plan '${cfg.plan}': import src/game/realm/harness first`);
  return build(cfg);
}
