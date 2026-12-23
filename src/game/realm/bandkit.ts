// Company on the shared realm (docs/design/realm-parties.md §3.3): the shapes and numbers its parts share, no behaviour.
// Who holds what: `Sim.band` (band.ts) runs it on the server; a page keeps what the server tells it (`gs.band`) here.
// DOM-free; types only are taken from the game, so nothing of the realm comes with it.
import type { Personality } from '../../data/names';
import type { Game, Monster, Ref } from '../game';
import type { AgentState } from '../state';
import type { Act } from './folkkit';

/**
 * §2.1, §2.3, §2.6, §2.7. `most`: out with players, the whole realm; `each`: with one player (one only when `thin` or more
 * are out); `look`: s between two looks for who would come; `good`: s a name stands; `draws`: errands drawn a look; `near`:
 * tiles to the kill to be paid; `active`: s since a blow (of who has not struck it); `apart`: s until they part; `still`: s until they sit; `bored`: s
 * until they leave somebody still; `after`: s they stay when it is done; `long`: s of an outing; `idleBeast`: s without a
 * blow on the named beast; `trail`: tiles kept; `jump`: tiles that cut it; `reach`: tiles a tally's beasts are looked for;
 * `often`: chance from which a good is worth coming for.
 */
export const BAND = { most: 12, each: 2, thin: 10, look: 5, good: 35, draws: 6, near: 14, active: 10, apart: 240, still: 20, bored: 300, after: 120, long: 2700, idleBeast: 900, trail: 64, jump: 24, reach: 12, often: 0.15 } as const;
/** §2.5: of a beast each of a company is paid the part they did, and this much of what the others did. Only the gate (scripts/bandgate.ts) moves it. */
export const OTHERS = 0.3;
/** §2.6: a beast's health grows by this for each mate who struck it (further players: shares.ts `ELITE_HP_STEP`). */
export const MATE_HP_STEP = 0.6;

/** What an outing is for: the running tally, or a named beast (its monster id). */
export type Key = 'tally' | `beast:${string}`;
/** Why they would come (§2.1's table, in its order). The words: data/bandlines.ts `WHY_WORDS`. */
export type Why = 'way' | 'beast' | 'friend' | 'before' | 'fight' | 'coin' | 'goods' | 'save';
/** Somebody who would come. `n`: the number in 'a<n>'. `of`: the good they need ('goods'), what they save for ('save'). */
export interface Offer { key: Key; n: number; name: string; lv: number; pers: Personality; why: Why; of?: string }
export type MateDoing = 'coming' | 'with' | 'fighting' | 'sitting' | 'waiting' | 'resting' | 'leaving';
export interface MateRow { n: number; name: string; lv: number; hp: number /* 0-100 */; far: number /* tiles */; doing: MateDoing }
/** `bond`: bonds.ts `opinionLabel`. `next`: the step ahead (bandrules.ts `nextStep`: 'warm', 'friend', 'devoted'), `more` outings to it. `kept`: it was written down (bandmemory.ts `remember`): they will remember it. */
export interface EndMate { name: string; kills: number; gold: number; bond: string; next: string | null; more: number; fell: 0 | 1; kept: 0 | 1 }
export interface EndCard { id: number; key: Key; mob: string; secs: number; kills: number; xp: number; gold: number; gear: number; mates: EndMate[] }
/** `gs.band`: the player's own, once a second when it changed; null: the switch is off. `mob`: a monster id. */
export interface BandMirror { run: { key: Key; mob: string; done: 0 | 1; mates: MateRow[] } | null; offers: Offer[]; end: EndCard | null }

const MIRRORS = new WeakMap<Game, BandMirror>();
/** A page's copy of `gs.band` (net/realmview.ts sets it and emits `band`). On the server ask `Sim.band.view`. */
export function setBand(g: Game, m: BandMirror | null): void {
  if (m) MIRRORS.set(g, m);
  else MIRRORS.delete(g);
}
export function bandOf(g: Game): BandMirror | null {
  return MIRRORS.get(g) ?? null;
}

/** An op's answer. `gone`: they have left, or would not come any more; `full`: no place (§2.7); `blocked`: too soon, or it is done; `none`: nothing of the kind. */
export type AskWord = 'ok' | 'gone' | 'full' | 'blocked' | 'none';
/** A stored errand: `at` only for a ground (a counter's tile is chosen when they go). */
export interface Drawn { act: Act; at: [number, number] | null; yields: string }
/** What a mate does now. `path`: tiles, the next one first; `pace`: tiles a second (§2.3). */
export type Order = { do: 'walk'; path: [number, number][]; pace: number } | { do: 'to'; at: [number, number]; pace: number }
  | { do: 'strike'; m: Monster } | { do: 'eat' } | { do: 'sit' } | { do: 'stand' };

/** What the rest of the game asks of a company (`Sim.band`; null: solo, a page, or the switch is off). band.ts is it, tests/band-kit.ts fakes it. */
export interface BandLink {
  /** Once a tick, right after `folk.tick`. */
  tick(dt: number): void;
  /** Is this adventurer with a player, from the yes to the parting? Then nothing else is booked for them (§2.2). */
  has(a: AgentState): boolean;
  /** Are these two out together (either may be the player)? Then neither robs the other of a kill (bonds.ts). */
  together(a: Ref, b: Ref): boolean;
  /** Asked each tick for a live mate (folk.ts `liveStep`). */
  order(a: AgentState): Order;
  /** Who of a company is paid for `m`, which `killer` felled, and their weight (§2.5), the player among them; null: no company struck it, all is as ever. Asked before `killed`. */
  pay(m: Monster, killer: Ref): ReadonlyMap<Ref, number> | null;
  /** The player whose company `ref` is of, a player themselves; undefined: in none. */
  side(ref: Ref): Ref | undefined;
  /** How many of a company struck it, the player among them (0: none did): its health step for each past the first, Hackthorn's second coat from two on (§2.6). */
  strikers(m: Monster): number;
  /** Their log-off waits for the fight (60 s at most). */
  hold(a: AgentState): boolean;
  /** `ref` just struck `m` (the blow counted, `m` not dead yet even if it fells it), or, without `m`, was struck. On every blow: cheap. */
  blow(ref: Ref, m?: Monster): void;
  /** `m` is down, its pay given. */
  killed(m: Monster): void;
  /** A player or a mate was struck down (they are home already). */
  fell(ref: Ref): void;
  /** A player leaves the realm, or an adventurer logs off (they may be nobody's mate): just gone, no parting errand. */
  gone(ref: Ref): void;
  /** What a kill gave somebody (`gear`: pieces), for the end card. `item`: a rare piece among them that nobody was told of. */
  earned(ref: Ref, xp: number, gold: number, gear: number, item?: string): void;
  /** The acting player's ops (ops.ts `bandAsk`, `bandPart`, `bandSeen`): a page sends a key and a number, all else is looked up here. */
  ask(key: string, n: number): AskWord;
  part(): AskWord;
  seen(id: number): AskWord;
  /** What `ref`'s page is told. */
  view(ref: Ref): BandMirror;
}

/** What a company asks of the bodies: Folk has it (ticket B1.5), tests/band-kit.ts fakes it. */
export interface BandBodies {
  /** Their next errand: drawn the first time it is asked for, then the same one until they set out for it (§2.1). */
  drawn(a: AgentState): Drawn;
  /** Their present stop is stretched to this game time: they set out for nothing (§2.1, `BAND.good`). */
  stay(a: AgentState, until: number): void;
  /** Could they leave now: the body's part of §2.1 (inside the town, not at the supper nor called to it, not at work on a ground)? */
  idle(a: AgentState): boolean;
  /** §2.2, on joining: what they owe a counter is booked at once, unheard; their place there is free; `paid()` is cleared. */
  join(a: AgentState): void;
  /** §2.2, on parting: a trade, on foot from where they stand, then the stored errand (none if that was a trade too). */
  free(a: AgentState): void;
  /** Near a player: tile paths, real blows. */
  live(a: AgentState): boolean;
  /** A clear straight line of tiles from where they stand; null: something is in the way. */
  straight(a: AgentState, to: readonly [number, number]): [number, number][] | null;
}
