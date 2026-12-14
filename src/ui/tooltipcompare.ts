// Pure comparison math for gear tooltips: what changes if you swap the equipped item for this one.
import { AFFIXES, type Item, type StatId } from '../data/items';
import { itemPower } from '../game/loot';
import { isBroken } from '../game/repair';

/** Stat keys shown in a comparison: affix stats, with an item's own damage/armor/health folded in. */
export type CompareKey = StatId;

const TEMPLATE: Record<string, string> = Object.fromEntries(AFFIXES.map((a) => [a.stat, a.name]));
/** Display order: the combat basics first, then the rest in affix order. */
const ORDER: CompareKey[] = AFFIXES.map((a) => a.stat);

/** What an item adds to your character (broken gear adds nothing, like in computeStats). */
export function itemStatTotals(it: Item | undefined): Partial<Record<CompareKey, number>> {
  const out: Partial<Record<CompareKey, number>> = {};
  if (!it || isBroken(it)) return out;
  const add = (k: CompareKey, v: number) => v && (out[k] = (out[k] ?? 0) + v);
  add('dmgFlat', it.dmg); // weapon damage and flat damage both add to base damage
  add('armor', it.armor);
  add('hp', it.hp);
  for (const a of it.affixes) add(a.stat, a.value);
  return out;
}

export interface StatDelta {
  stat: CompareKey;
  delta: number;
  /** e.g. "+4 Armor" / "-2% Critical Chance". */
  text: string;
}

export interface GearCompare {
  /** No item equipped in that slot (everything is a gain). */
  emptySlot: boolean;
  powerDelta: number;
  deltas: StatDelta[];
  gains: number;
  losses: number;
  verdict: 'upgrade' | 'downgrade' | 'sidegrade';
  /** One-line summary, e.g. "Upgrade: +12 power · 3 better, 1 worse". */
  summary: string;
}

const round = (v: number) => Math.round(v * 10) / 10;

export function deltaText(stat: CompareKey, delta: number): string {
  const t = TEMPLATE[stat] ?? `+{v} ${stat}`;
  const v = String(Math.abs(round(delta)));
  return (delta < 0 ? t.replace('+{v}', '-{v}') : t).replace('{v}', v);
}

/** Compare a candidate item with what is equipped in its slot. */
export function compareGear(cand: Item, equipped: Item | undefined): GearCompare {
  const a = itemStatTotals(cand);
  const b = itemStatTotals(equipped);
  const deltas: StatDelta[] = [];
  for (const k of ORDER) {
    const d = round((a[k] ?? 0) - (b[k] ?? 0));
    if (d !== 0) deltas.push({ stat: k, delta: d, text: deltaText(k, d) });
  }
  const pa = isBroken(cand) ? 0 : itemPower(cand);
  const pb = equipped && !isBroken(equipped) ? itemPower(equipped) : 0;
  const powerDelta = Math.round(pa - pb);
  const gains = deltas.filter((d) => d.delta > 0).length;
  const losses = deltas.filter((d) => d.delta < 0).length;
  const near = Math.max(2, Math.round(Math.max(pa, pb) * 0.03));
  const verdict = powerDelta > near ? 'upgrade' : powerDelta < -near ? 'downgrade' : 'sidegrade';
  const head = !equipped ? 'Empty slot' : verdict === 'upgrade' ? 'Upgrade' : verdict === 'downgrade' ? 'Downgrade' : 'Sidegrade';
  const pw = `${powerDelta >= 0 ? '+' : '-'}${Math.abs(powerDelta)} power`;
  const counts = equipped ? ` · ${gains} better, ${losses} worse` : '';
  return { emptySlot: !equipped, powerDelta, deltas, gains, losses, verdict, summary: `${head}: ${pw}${counts}` };
}

/** A signed delta split for an aligned two-column layout: "+4" | "Armor", "−2%" | "Critical Chance". */
export function deltaParts(stat: CompareKey, delta: number): { value: string; label: string } {
  const text = deltaText(stat, delta);
  const m = /^([+-][\d.]+%?)\s*(.*)$/.exec(text);
  if (!m) return { value: '', label: text };
  // a real minus sign (U+2212): as wide as "+", so the column reads cleanly even without colour
  return { value: m[1].replace('-', '−'), label: m[2] };
}

export interface CompareTarget {
  /** The equipped copy the candidate is weighed against (undefined: a free slot, pure gain). */
  target: Item | undefined;
  /** Its index among the slot's copies (-1 for none). */
  index: number;
  /** How many copies the slot holds (rings/trinket-like slots can hold more than one). */
  copies: number;
  /** The candidate itself is one of the equipped copies. */
  isEquipped: boolean;
  /** Short reason shown in the tooltip: "" (single slot), "free slot", "weaker of 2". */
  why: string;
}

const power = (it: Item) => (isBroken(it) ? 0 : itemPower(it));

/**
 * Which equipped item a candidate should be compared with. For a slot with several copies (e.g. two rings),
 * a free copy wins (pure gain), otherwise the weakest one (the one you would replace); ties go to the first.
 */
export function pickCompareTarget(cand: Item, equipped: (Item | undefined)[]): CompareTarget {
  const copies = Math.max(1, equipped.length);
  const own = equipped.findIndex((e) => e?.uid === cand.uid);
  if (own >= 0) return { target: equipped[own], index: own, copies, isEquipped: true, why: '' };
  const free = equipped.findIndex((e) => !e);
  if (free >= 0 || equipped.length === 0) return { target: undefined, index: -1, copies, isEquipped: false, why: copies > 1 ? 'free slot' : '' };
  let best = 0;
  for (let i = 1; i < equipped.length; i++) if (power(equipped[i]!) < power(equipped[best]!)) best = i;
  return { target: equipped[best], index: best, copies, isEquipped: false, why: copies > 1 ? `weaker of ${copies}` : '' };
}
