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
  { id: 't2', zone: 2, kinds: ['lurker', 'husk', 'toad'], label: 'Mirefen' },
  { id: 't3', zone: 3, kinds: ['golem', 'raider', 'imp'], label: 'Ashen Reach' },
  // (appended, never reordered: a band's place in this list seeds its notices)
  { id: 't4', zone: 4, kinds: ['wraith', 'troll', 'stalker'], label: 'Whitewold' },
];
export const BOUNTY_BAND: Record<string, BountyBand> = Object.fromEntries(BOUNTY_BANDS.map((b) => [b.id, b]));

/** One bounty per band every realm half-day (the ruins' realm day is 86400 s). */
export const BOUNTY_SLOT = 43200;
/** After the first kill, everyone who dealt damage in the last this-many seconds is paid (the share window). */
export const BOUNTY_SHARE = 600;
/**
 * Gold paid: this times the band's top level (§3c; Q7 rework: 22, not 30, so the gold stays ~10% under the fair value of
 * the same elite's own drop at that level, §8; checked in tests/bounties.test.ts).
 */
export const BOUNTY_GOLD_PER_LEVEL = 22;
/** A sharer (not the killer) is paid this part of the gold. */
export const BOUNTY_SHARER_CUT = 0.5;
/** Weakest Combat level a hunter may have (live and offline). */
export const BOUNTY_MIN_LEVEL = 8;
/** Seconds a pulled adventurer hunts before it chooses again (it is not pulled twice in a row). */
export const BOUNTY_HUNT = 600;
/**
 * The pull's bound (Q7 rework): a band's hunt takes at most one online adventurer of the band in BOUNTY_PULL_SHARE,
 * and never more than BOUNTY_PULL_MAX, live (hunters at once) and offline (the hunting party of a slot).
 */
export const BOUNTY_PULL_SHARE = 8;
export const BOUNTY_PULL_MAX = 3;
/** Affixes a notice may give its target (one each). */
export const BOUNTY_MODS: EliteModId[] = ['hardened', 'swift', 'vampiric', 'frenzied', 'volatile', 'warded'];
/**
 * What the target's affix does to the pay: a harder one pays more (`gold`, times the band's gold) and its spoil is
 * likelier to beat a rare (`loot`, the rarity bonus of the roll; keep it under 2, where `rollRarity` opens its top tier).
 * Both average 1 over the six, so the board pays what it always did; even the best paid stays under §8's fair value.
 */
export const BOUNTY_AFFIX: Record<EliteModId, { gold: number; loot: number }> = {
  hardened: { gold: 1.1, loot: 1.5 },
  swift: { gold: 1.1, loot: 1.4 },
  warded: { gold: 1.05, loot: 1.1 },
  vampiric: { gold: 1, loot: 1 },
  frenzied: { gold: 0.95, loot: 0.7 },
  volatile: { gold: 0.8, loot: 0.3 },
};
/** A few words for a bounty's card on what its affix does to the spoil (never a number): the harder, the better. */
export function spoilWord(mod: EliteModId): string {
  const { loot } = BOUNTY_AFFIX[mod];
  if (loot >= 1.3) return 'A hard trait like this leaves a better spoil.';
  return loot < 0.9 ? 'An easier trait than most, so a plainer spoil.' : 'The harder the trait, the better the spoil.';
}
/** Notice epithets per affix: "Wanted: Grimtooth the Restless". */
export const BOUNTY_COLOR = '#e8c46a';
/** Claims kept in the save (most recent first): three half-days of every band. */
export const BOUNTY_LOG = 12;

/**
 * What the claimer says on the kill (said only when an adventurer really landed the killing blow on the notice's
 * target). {mob} the target's name, {kind} its kind, {zone} where it fell.
 */
export const BOUNTY_CLAIM_LINES = [
  'took the bounty on {mob}. the board owes me',
  '{mob} is down in {zone}. that bounty is mine',
  'bounty done: {mob}. that {kind} fought like it knew',
  'claimed {mob}. anyone who chipped in, the board pays you too',
  'got {mob} before anyone else did. sorry, {zone}',
];
/** The same, about the affix the target really bore: drawn with the lines above, kept on the claim and on its card. */
export const BOUNTY_TALES: Record<EliteModId, string[]> = {
  hardened: ['{mob} would not go down. I have dents in my dents', 'like chopping an anvil, but {mob} fell in the end'],
  swift: ['{mob} was never where I swung. it only had to be once', 'blinked and {mob} was behind me. glad that {kind} is done'],
  vampiric: ['{mob} drank back half of what I dealt. not the other half', 'every bite made {mob} stronger. so I stopped getting bitten'],
  frenzied: ['{mob} got angrier the closer it came to falling. what a finish', 'never corner a {kind} in {zone}. {mob} went wild at the end'],
  volatile: ['{mob} went off like a powder keg. I can still smell my eyebrows', 'tip for {zone}: when {mob} drops, do not stand there'],
  warded: ['broke the ward on {mob}, and it raised another. rude', 'half that fight was with the shield, not with {mob}'],
};
/** What a sharer (dealt damage, did not land the blow) says, sometimes. {who} the claimer. */
export const BOUNTY_SHARE_LINES = ['{who} got the last hit on {mob}, but I was there. share is fair', 'nice one {who}. {mob} had it coming', '{who} gets the thanks, I get a share, {mob} gets nothing. fair', 'I softened it up for you, {who}', 'who hit {mob} first? me. who hit it last? {who}. it is always about last'];
/** The event line every listener sees. */
export const BOUNTY_EVENT = '{who} claimed the bounty on {mob} in {zone}.';
/** The notice line when a new bounty is posted (no article before {mod}: it may start with a vowel sound). */
export const BOUNTY_POSTED = 'A new bounty is posted: {mob} ({mod} {kind}) in {zone}.';
/** "a" or "an" for the word that follows (same rule as the merchants' calling lines). */
export const articleFor = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
