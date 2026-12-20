/**
 * Rotating notices, bounties (Quests Q7, docs/design/quests.md §3c and §4). Pure data.
 * Each band posts one bounty every realm half-day on an affixed elite of one of its kinds; adventurers in the band
 * hunt it too. The ids below (bands, kinds) are content IDs: add, never rename.
 */
import type { EliteModId } from './elites';

export interface BountyBand {
  /** Content ID (saved in claims). */
  id: string;
  /** Solo zone the target walks in (ZONES index). */
  zone: number;
  /** Monster kinds a notice may name (solo kinds with spawners in that zone). */
  kinds: string[];
  /** Short label for the notice card. */
  label: string;
}

export const BOUNTY_BANDS: BountyBand[] = [
  { id: 't1', zone: 1, kinds: ['boar', 'wolf', 'bandit'], label: 'Greenwood' },
  { id: 't2', zone: 2, kinds: ['lurker', 'husk', 'mud_gulper'], label: 'Mirefen' },
  { id: 't3', zone: 3, kinds: ['golem', 'raider', 'kindlehound'], label: 'Ashen Reach' },
];
export const BOUNTY_BAND: Record<string, BountyBand> = Object.fromEntries(BOUNTY_BANDS.map((b) => [b.id, b]));

/** One bounty per band every realm half-day (the ruins' realm day is 86400 s). */
export const BOUNTY_SLOT = 43200;
/** After the first kill, everyone who dealt damage in the last this-many seconds is paid (the share window). */
export const BOUNTY_SHARE = 600;
/** Gold paid: this times the band's top level (§3c). */
export const BOUNTY_GOLD_PER_LEVEL = 30;
/** A sharer (not the killer) is paid this part of the gold. */
export const BOUNTY_SHARER_CUT = 0.5;
/** Affixes a notice may give its target (one each). */
export const BOUNTY_MODS: EliteModId[] = ['hardened', 'swift', 'vampiric', 'frenzied', 'volatile', 'warded'];
/** Notice epithets per affix: "Wanted: Grimtooth the Restless". */
export const BOUNTY_COLOR = '#e8c46a';
/** Claims kept in the save (most recent first). */
export const BOUNTY_LOG = 9;

/**
 * What the claimer says on the kill (said only when an adventurer really landed the killing blow on the notice's
 * target). {mob} the target's name, {kind} its kind, {zone} where it fell.
 */
export const BOUNTY_CLAIM_LINES = [
  'took the bounty on {mob}. the board owes me',
  '{mob} is down in {zone}. that notice is mine',
  'bounty done: {mob}. that {kind} fought like it knew',
  'claimed {mob}. anyone who chipped in, the board pays you too',
  'got {mob} before anyone else did. sorry, {zone}',
];
/** What a sharer (dealt damage, did not land the blow) says, sometimes. {who} the claimer. */
export const BOUNTY_SHARE_LINES = ['{who} got the last hit on {mob}, but I was there. share is fair', 'nice one {who}. {mob} had it coming'];
/** The event line every listener sees. */
export const BOUNTY_EVENT = '{who} claimed the bounty on {mob} in {zone}.';
/** The notice line when a new bounty is posted. */
export const BOUNTY_POSTED = 'A new bounty is posted: {mob}, a {mod} {kind} in {zone}.';
