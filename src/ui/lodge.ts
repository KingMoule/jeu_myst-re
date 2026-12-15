import { AFFIXES, BASE, MAT, type StatId } from '../data/items';
import { craftedIlvl } from '../data/recipes';
import { TALISMANS, type TalismanDef } from '../data/talismans';
import { virtueRange, virtueStrength } from '../game/talismanry';

/** The Trophy Lodge window's extra lines (Talismanry): virtues, mastery and a word on where trophies come from. */

const LABEL = new Map<StatId, string>(AFFIXES.map((a) => [a.stat, a.name]));

/** "+12–15% Damage": a virtue's range at the carver's level. */
export function virtueText(stat: StatId, lo: number, hi: number): string {
  const v = lo === hi ? String(lo) : `${lo}–${hi}`;
  return (LABEL.get(stat) ?? stat).replace('{v}', v);
}

/** The line under a talisman recipe: its virtue at your level. */
export function talismanRowHtml(t: TalismanDef, lvl: number): string {
  const [lo, hi] = virtueRange(t, Math.max(lvl, t.level));
  return `<div class="fs-xs virtue">✦ ${BASE[t.base].name} · virtue ${virtueText(t.virtue, lo, hi)}</div>`;
}

/** Tooltip of a talisman recipe. */
export function talismanTipHtml(t: TalismanDef, lvl: number): string {
  const at = Math.max(lvl, t.level);
  const [lo, hi] = virtueRange(t, at);
  const pct = Math.round(virtueStrength(at, t.level) * 100);
  const trophies = t.inputs.filter((i) => !i.id.startsWith('ore_')).map((i) => MAT[i.id].name).join(' and ');
  const ore = t.inputs.find((i) => i.id.startsWith('ore_'));
  return `<div class="nm">${t.name}</div><div class="dim">${BASE[t.base].name} · item level ${craftedIlvl(t.tier, at)} at ${lvl >= t.level ? 'your' : 'its'} skill</div>
    <div style="margin-top:4px">${t.trophy}</div><hr>
    <div class="virtue">✦ Virtue: ${virtueText(t.virtue, lo, hi)}</div>
    <div class="dim">Every ${t.name} carries it as its first affix, so none is plain; rarer ones roll more beside it.</div>
    <div class="dim">Virtue strength ${pct}%${pct < 100 ? ` (full at Talismanry ${t.level + 20})` : ' (mastered)'}.</div>
    <div class="dim">Trophies: ${trophies}${ore ? `, rough-set in ${MAT[ore.id].name}` : ''}.</div>`;
}

/** The Lodge's opening line. */
export function lodgeIntroHtml(lvl: number): string {
  // the lowest pattern still out of reach (patterns are appended, so the list is not in level order)
  const next = TALISMANS.reduce<TalismanDef | undefined>((b, t) => (t.level > lvl && (!b || t.level < b.level) ? t : b), undefined);
  return `<p class="dim">"Bring me what the beasts left behind." Hides, pinions, essence, cinder cores, rime shards and critter goods carve into rings and amulets. Each keeps its trophy's virtue, and the further your Talismanry outgrows a pattern, the more of it you draw out.${next ? ` Next pattern: ${next.name} at level ${next.level}.` : ''}</p>`;
}
