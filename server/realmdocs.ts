// S3.6a (docs/design/server-s3.md "Build plan S3.6" §3): the realm's three kinds of document. THE KERNEL: the shapes, the
// versions and their migrations; the bodies marked `todo` are ticket S3.6a-W1.1.
import type { RegionId } from '../src/data/realm2';
import type { PlayerWorld } from '../src/game/actor';
import type { ContractsState } from '../src/game/contracts';
import type { Ref } from '../src/game/game';
import type { GameState, PlayerState } from '../src/game/state';

const todo = (..._: unknown[]): never => {
  throw new Error('S3.6a-W1.1');
};
/** The realm document's format (`realms/<id>/state`); a newer one is refused (never overwritten). 2 (S3.6a): `seq`, `next`, `carry`. */
export const REALM_DOC_VERSION = 2;
/** A player document's format (`realms/<id>/players/<pid>`). 2 (S3.6a): `n`, `seq`, `world`. */
export const PLAYER_DOC_VERSION = 2;
/** The register's format (`realms/<id>/names`). 2 (S3.6a): `next`, `who`. */
export const NAMES_DOC_VERSION = 2;

type Rec = Record<string, unknown>;
const record = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

/** `realms/<id>/state`. */
export interface RealmDoc {
  v: number;
  id: string;
  seed: number;
  genVersion: number;
  /** The save's number: one more at every save and every leave. */
  seq: number;
  /** The next character's public number (also in the register: the greater counts). */
  next: number;
  /** Everyone in the realm, and those who left and are not in `players/` yet, as of this save. By player id. */
  carry: Record<string, PlayerDoc>;
  /** Woven lands, built works, lit beacons (RealmPlan.state). */
  plan: { woven: RegionId[]; built: string[]; lit: string[] };
  /** Game times by the realm's own ids (chunk * 256 + n): regional elites away until, camps held until. */
  timers: { elites: [number, number][]; camps: [number, number][] };
  /** The game's rng, so a restart goes on with the same rolls. */
  rng: number;
  /** The realm's half of its GameState: no player, nothing of a player's own (save.ts `saveJson` form; `SAVE_VERSION` inside). */
  world: Rec;
}

/** `realms/<id>/players/<pid>`. */
export interface PlayerDoc {
  v: number;
  id: string;
  /** Their public number: the realm's records name them `p:<n>`. 0: not numbered yet (a version 1 document). */
  n: number;
  /** The save it is from (`RealmDoc.seq`). */
  seq: number;
  /** The character (position included, `x`, `y`), and their own world, in the GameState's `SAVE_VERSION`. */
  character: PlayerState;
  saveVersion: number;
  world: PlayerWorld;
}

/** `realms/<id>/names`. */
export interface NamesDoc {
  v: number;
  next: number;
  who: Record<string, { n: number; name: string }>;
}

export const refFor = (n: number): Ref => `p:${n}`;

/**
 * Migrations of the realm document: `REALM_MIGRATIONS[n]` upgrades a doc from version n to n + 1. Never edit a
 * released one; add the next. 1 -> 2 is only the frame: what was "the player's" in `world` goes to a character's
 * document, which needs them (`splitV1`, called by the host's boot).
 */
export const REALM_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  1: (d) => void Object.assign(d, { seq: 0, next: 1, carry: {} }),
};
/** Migrations of a player document, same rules. The character inside also runs through save.ts `migrate`. */
export const PLAYER_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  1: (d) => {
    Object.assign(d, { n: 0, seq: 0, world: typeof d.explored === 'string' ? { realm2: { explored: d.explored } } : {} });
    delete d.explored;
  },
};
/** Migrations of the register, same rules. */
export const NAMES_MIGRATIONS: Record<number, (doc: Rec) => void> = {
  // 1 -> 2: `names` was lowercased name -> player id; everyone is numbered in the order they came
  1: (d) => {
    const who: NamesDoc['who'] = {};
    let next = 1;
    for (const [name, pid] of Object.entries(record(d.names) ? d.names : {})) if (typeof pid === 'string' && !who[pid]) who[pid] = { n: next++, name };
    Object.assign(d, { next, who });
    delete d.names;
  },
};

export const migrateRealmDoc = (raw: unknown): RealmDoc => todo(raw);
export const migrateNamesDoc = (raw: unknown): NamesDoc => todo(raw);
/** `pid`: whose it must be; another character's document is refused. */
export const migratePlayerDoc = (raw: unknown, pid?: string): PlayerDoc => todo(raw, pid);
/** What of a contracts record is a player's own (the rest is the board's, on the realm). */
export const OWN_CONTRACTS = ['rep', 'title', 'rivalLost', 'byPlayer', 'gearDone', 'grandsDone', 'gatherGifts', 'sponsorAt', 'sponsored', 'grand'] as const satisfies readonly (keyof ContractsState)[];
/** The game's context a repair needs: the realm's clock and adventurers (a rival, a lender). */
export type RepairContext = Pick<GameState, 'time' | 'agents'>;
/** Every part through the game's own repairs; `lost`: the parts left out. A character that cannot be read throws. */
export const openPlayer = (d: PlayerDoc, at: RepairContext): { character: PlayerState; world: PlayerWorld; lost: string[] } => todo(d, at);
/** Whose was everything an S2 realm kept for "the player"? */
export const pickHeir = (docs: PlayerDoc[]): PlayerDoc | null => todo(docs);
/** Moves all that was "the player's" out of an S2 realm's `world`, into `heir.world`. */
export const splitV1 = (world: Rec, heir: PlayerDoc | null): void => todo(world, heir);
