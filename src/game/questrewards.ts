// Quests Q5: the rewards a claim pays beyond gold and xp (docs/design/quests.md §3b "Rewards", §6 "Economy").
// - Reward chests (`waycache` in the design; only ever "reward chest" in the game): one piece of gear rolled as an
//   upgrade. The slot is the one the player is weakest in (or one of the chest's `slots`); a weapon keeps the worn
//   weapon's family, armour keeps the worn piece's kind (leather or plate). Item level: the top of the band (up to 6
//   more for a player past it). Rarity: rare at least (epic from item level 30), never below the rarity already worn in
//   that slot. A roll that would be the worn piece again (same base, same affixes) is rerolled once.
// - The chase item: a chest with `chase` may hold that unique instead, at its odds plus the shared pity (+5% for each
//   chase chest opened without a unique, capped at 30% in all, back to 0 on a unique): `PlayerState.quests.pity`.
// - A chest with `owed` (Q11b, the Long Round) may hold one of the uniques the player is owed (`owedUniques`), at OWED_ODDS
//   plus the same pity; with nothing owed it is a plain full chest and leaves the pity alone. `follow`: its item level is
//   the player's Combat level, never above what their deepest floor of the Hollow Stair gives, never below FOLLOW_FLOOR.
// - A missed chase item is not lost: every other chase chest that misses its own, and every bounty paid
//   (questboard.ts payPlayer), may turn up one the player is owed (`rollOwed`: flat OWED_ODDS, only a unique its item
//   level allows). With nothing owed neither draws anything. A chest that pays one settles the pity; a bounty leaves it.
// - Rolls draw only at claim, from their own stream (a hash of the realm seed, the quest, its accept time and the
//   claim count), never from the game's rng: claiming changes nothing else's dice, and a reload can't reroll a chest.
// - Every item a chest pays goes in the ledger at its fair value (`gearIn.quest`), next to the gold (`goldIn.quest`).
import { RNG } from '../core/rng';
import { BASE, BASES, DROP_BASES, SLOTS, type Item, type Rarity, type Slot, type WeaponKind } from '../data/items';
import { LEATHER_PATTERNS } from '../data/leather';
import { UNIQUE, type UniqueDef } from '../data/uniques';
import { QUEST, type ChestSpec, type QuestDef } from '../data/quests';
import { asideUniques } from './aside';
import { depthIlvl } from './dungeon';
import { itemName, itemValue, makeItem, rollRarity, tierForIlvl } from './loot';
import { isSpecial, itemColor, itemRarityName, makeUnique } from './sets';
import { virtueValue } from './talismanry';
import { mailboxOf } from './mail';
import { teleLoot } from './telemetry';
import type { Game } from './game';
import type { QuestSave } from './quests';
import { refOf } from './actor';

/** Pity: each chase chest opened without its unique adds this to the next one's odds... */
export const PITY_STEP = 0.05;
/** ...up to this much in all (base odds included). */
export const PITY_CAP = 0.3;
/** Most item levels a chest gives above its band's top (for a player who has outgrown the band). */
export const CHEST_OVER = 6;
/** Q11b: an `owed` chest's own odds of paying a unique the player is owed (the shared pity adds to them). */
export const OWED_ODDS = 0.05;
/** Q11b: the lowest item level of a `follow` chest. */
export const FOLLOW_FLOOR = 48;

/** The chest spec of a reward (`true` is a plain full chest). */
export const chestSpec = (c: true | ChestSpec | undefined): ChestSpec | null => (c === undefined ? null : c === true ? {} : c);

/** The odds that a chase chest holds its unique (an `owed` one: one of the `owed` uniques due), with the pity built up so far. */
export function chaseOdds(spec: ChestSpec | null, pity: number, owed = 0): number {
  if (spec?.owed) return owed ? Math.min(PITY_CAP, OWED_ODDS + PITY_STEP * pity) : 0;
  if (!spec?.chase || !UNIQUE[spec.chase]) return 0;
  return Math.min(PITY_CAP, (spec.odds ?? 0) + PITY_STEP * pity);
}

/** The chase item a chest may hold for this player: the worn weapon's family unique when the spec has one (R3), else its default. */
export const chaseOf = (g: Game, spec: ChestSpec): string | undefined => (g.p.equip.weapon && spec.chaseBy?.[g.p.equip.weapon.base]) || spec.chase;

/** Every unique a chest may hold, for one player or another: its chase item and each weapon family's (`chaseBy`). */
export const chestUniques = (spec: ChestSpec | null): string[] => (spec?.chase ? [spec.chase, ...Object.values(spec.chaseBy ?? {})].filter((id) => !!UNIQUE[id]) : []);

/** The uniques of the quests the player has claimed, had or not (none yet: the Journal says nothing of what is owed). */
export const claimedUniques = (g: Game): Set<string> => new Set((g.p.quests?.d ?? []).flatMap((id) => chestUniques(chestSpec(QUEST[id]?.reward.chest))));

/**
 * Q11b: the uniques owed to the player: those of the quests they have claimed that they do not have now, worn, in the
 * bags, in the vault, in the mailbox, listed for sale at the Trading Post or put aside (aside.ts). In the order of the claims. Worked out on read, never saved: call it when a
 * chest opens or the book is drawn, not from a tick.
 */
export function owedUniques(g: Game): UniqueDef[] {
  const due = claimedUniques(g);
  if (!due.size) return [];
  for (const it of Object.values(g.p.equip)) if (it?.uniqueId) due.delete(it.uniqueId);
  for (const bag of [g.p.inv, g.p.stash]) for (const e of bag) if (e?.kind === 'item' && e.item.uniqueId) due.delete(e.item.uniqueId);
  for (const it of mailboxOf(g).items) if (it.uniqueId) due.delete(it.uniqueId);
  for (const id of asideUniques(g.p)) due.delete(id);
  const me = refOf(g);
  for (const l of g.s.market.listings) if (l.seller === me && l.item.uniqueId) due.delete(l.item.uniqueId);
  return [...due].map((id) => UNIQUE[id]);
}

/**
 * One roll at OWED_ODDS for a unique owed to the acting player, at item level `ilvl` (one that needs a higher level
 * waits for a better source); `not`: uniques already rolled for. Null on a miss; draws nothing when none qualifies.
 */
export function rollOwed(g: Game, r: RNG, ilvl: number, not: readonly string[] = []): Item | null {
  const due = owedUniques(g).filter((u) => u.minIlvl <= ilvl && !not.includes(u.id));
  return due.length && r.next() < OWED_ODDS ? makeUnique(r, r.pick(due), ilvl) : null;
}

/** The dice of a bounty's owed roll: the same notice always rolls the same for the same player, off the game's rng. */
export const bountyOwedRng = (g: Game, band: string, slot: number): RNG => new RNG(hash(`${g.s.seed}|${band}|${slot}|${refOf(g)}|owed`));

/** What the realm's stirring adds to the next chase chest (the Journal: "the realm stirs"), 0 when nothing. */
export const pityBonus = (q: QuestSave | undefined): number => Math.min(PITY_CAP, PITY_STEP * (q?.pity ?? 0));

/** FNV-1a over a string: the chest stream's seed. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** The chest's own dice: the same claim always rolls the same chest. */
export const chestRng = (g: Game, def: QuestDef, acceptedAt: number, claims: number): RNG => new RNG(hash(`${g.s.seed}|${def.id}|${acceptedAt}|${claims}|chest`));

/** The dice of a chase chest's owed roll: its own stream, so a miss leaves the chest's plain piece what it always was. */
const chestOwedRng = (g: Game, def: QuestDef, acceptedAt: number, claims: number): RNG => new RNG(hash(`${g.s.seed}|${def.id}|${acceptedAt}|${claims}|chest|owed`));

/** The item level of a quest's chest for this player. */
export const chestIlvl = (g: Game, def: QuestDef): number =>
  chestSpec(def.reward.chest)?.follow
    ? Math.max(FOLLOW_FLOOR, Math.min(g.level('combat'), depthIlvl(g.p.deepest ?? 0)))
    : Math.max(def.band[1], Math.min(g.level('combat'), def.band[1] + CHEST_OVER));

/** The slot a chest fills: the weakest worn (an empty slot first, then the lowest rarity, then the lowest item level). */
function pickSlot(r: RNG, g: Game, slots: readonly Slot[]): Slot {
  let best: Slot[] = [];
  let bestScore = Infinity;
  for (const s of slots) {
    const it = g.p.equip[s];
    const score = it ? it.rarity * 1000 + it.ilvl : -1;
    if (score < bestScore) ((bestScore = score), (best = [s]));
    else if (score === bestScore) best.push(s);
  }
  return best.length === 1 ? best[0] : r.pick(best);
}

/** Does the player wear leather (the Tannery's pieces) in that slot, or mostly leather when it is empty? */
function wearsLeather(g: Game, slot: Slot): boolean {
  const it = g.p.equip[slot];
  if (it) return !!BASE[it.base]?.leather;
  let n = 0;
  for (const s of SLOTS) if (g.p.equip[s] && BASE[g.p.equip[s]!.base]?.leather) n++;
  return n >= 2;
}

/** The bases a chest may roll in a slot: the worn weapon's family, the worn armour's kind. */
function basesFor(g: Game, slot: Slot): string[] {
  if (slot === 'weapon') {
    const fam: WeaponKind = BASE[g.p.equip.weapon?.base ?? '']?.weapon ?? 'sword';
    return DROP_BASES.filter((b) => b.slot === 'weapon' && b.weapon === fam).map((b) => b.id);
  }
  if (wearsLeather(g, slot)) {
    const lth = BASES.filter((b) => b.slot === slot && b.leather).map((b) => b.id);
    if (lth.length) return lth;
  }
  return DROP_BASES.filter((b) => b.slot === slot).map((b) => b.id);
}

/** One piece: plain gear, or a leather piece with its cut's grain first (as the Tannery stitches it). */
function makePiece(r: RNG, base: string, ilvl: number, rarity: Rarity): Item {
  const b = BASE[base];
  const tier = b.slot === 'ring' || b.slot === 'amulet' ? 0 : tierForIlvl(ilvl);
  if (!b.leather) return makeItem(r, base, tier, ilvl, rarity);
  const p = LEATHER_PATTERNS.find((x) => x.base === base && x.tier === tier) ?? LEATHER_PATTERNS.find((x) => x.base === base)!;
  const it = makeItem(r, base, tier, ilvl, rarity);
  const n = Math.max(1, it.affixes.length);
  it.affixes = [{ stat: p.grain, value: virtueValue(p.grain, ilvl, 0.55 + r.next() * 0.35) }, ...it.affixes.filter((a) => a.stat !== p.grain)].slice(0, n);
  it.grain = p.grain;
  it.name = itemName(r, it);
  return it;
}

const sameRoll = (a: Item, b: Item | undefined): boolean => {
  if (!b || a.base !== b.base || a.affixes.length !== b.affixes.length) return false;
  const s = new Set(b.affixes.map((x) => x.stat));
  return a.affixes.every((x) => s.has(x.stat));
};

/** The rarity floor of a chest in a slot: rare (epic from item level 30), and never below what is worn there. */
export function chestFloor(g: Game, spec: ChestSpec, slot: Slot, ilvl: number): Rarity {
  const base = !spec.small && ilvl >= 30 ? 3 : 2;
  return Math.max(base, g.p.equip[slot]?.rarity ?? 0) as Rarity;
}

/**
 * Roll a chest's piece (no side effects but the quest save's pity and the item id counter). `unique`: the chase item
 * came up; `owed`: it is one the player was owed. `late`: the dice of the owed roll after a miss (openChest gives them their own stream).
 */
export function rollChest(g: Game, r: RNG, def: QuestDef, spec: ChestSpec, q: QuestSave, late: RNG = r): { item: Item; unique: boolean; owed?: boolean } {
  const ilvl = chestIlvl(g, def);
  const due = spec.owed ? owedUniques(g) : [];
  const chase = due.length ? r.pick(due) : spec.chase ? UNIQUE[chaseOf(g, spec)!] ?? UNIQUE[spec.chase] : undefined;
  if (chase) {
    const odds = chaseOdds(spec, q.pity, due.length);
    if (r.next() < odds) {
      q.pity = 0;
      return { item: makeUnique(r, chase, Math.max(chase.minIlvl, ilvl)), unique: true, owed: !!spec.owed };
    }
    // missed: one owed from an earlier quest may turn up instead
    const found = spec.owed ? null : rollOwed(g, late, ilvl, chestUniques(spec));
    if (found) {
      q.pity = 0;
      return { item: found, unique: true, owed: true };
    }
    q.pity = Math.min(q.pity + 1, 99);
  }
  const slot = pickSlot(r, g, spec.slots?.length ? spec.slots : SLOTS);
  const worn = g.p.equip[slot];
  const bases = basesFor(g, slot);
  const rarity = Math.max(chestFloor(g, spec, slot, ilvl), rollRarity(r, g.stats.magicFind, spec.small ? 0 : 0.5)) as Rarity;
  let item = makePiece(r, r.pick(bases), ilvl, rarity);
  // the worn piece again (same base, same affixes) is no reward: one reroll
  if (sameRoll(item, worn)) item = makePiece(r, r.pick(bases), ilvl, rarity);
  return { item, unique: false };
}

/**
 * Open a claimed quest's reward chest: roll it on its own stream, put it in the bags (or the mailbox when they are
 * full), count it in the ledger and the telemetry, and tell the player (and the realm, for an epic or better).
 */
export function openChest(g: Game, def: QuestDef, acceptedAt: number): Item | null {
  const spec = chestSpec(def.reward.chest);
  const q = g.p.quests;
  if (!spec || !q) return null;
  const r = chestRng(g, def, acceptedAt, q.d.length);
  const { item, unique, owed } = rollChest(g, r, def, spec, q, chestOwedRng(g, def, acceptedAt, q.d.length));
  const L = (g.s.ledger.gearIn ??= {});
  L.quest = (L.quest ?? 0) + itemValue(item);
  teleLoot(g, item.rarity);
  g.p.stats.bestDrop = Math.max(g.p.stats.bestDrop, item.rarity);
  g.giveItem(refOf(g), item);
  const kind = isSpecial(item) ? `a ${itemRarityName(item)} item` : `${itemRarityName(item)} ${BASE[item.base].name}`;
  g.say('', `Reward chest: ${kind}, [${item.name}]${unique ? (owed ? '. The realm pays what it owed you.' : '. The realm stirs, and settles.') : ''}`, 'loot', itemColor(item));
  // (a toast, not a floater: a floater's jitter would draw on the game's dice)
  g.toast(`Reward chest: ${item.name}`, itemColor(item));
  g.emit('sfx', 'loot', item.rarity);
  if (item.rarity >= 3) g.sim.reactToPlayerDrop(item);
  return item;
}
