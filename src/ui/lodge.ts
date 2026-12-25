import { escapeHtml, fmtGold } from '../core/util';
import { AFFIXES, BASE, MAT, type Item, type StatId } from '../data/items';
import { craftedIlvl } from '../data/recipes';
import { TALISMANS, type TalismanDef } from '../data/talismans';
import { RECARVE_MAX, RECARVE_TROPHIES, patternOf, recarveBlock, recarveCost, virtueCeiling, virtueRange, virtueStrength } from '../game/talismanry';
import { gearCell, gearIcon, goodIcon, plainCell, rowHtml, sectHtml, tagHtml, tipHtml } from './kit/kit';

/** The Trophy Lodge window's extra lines (Talismanry): virtues, mastery and a word on where trophies come from. */

const LABEL = new Map<StatId, string>(AFFIXES.map((a) => [a.stat, a.name]));

/** "+12–15% Damage": a virtue's range at the carver's level. */
export function virtueText(stat: StatId, lo: number, hi: number): string {
  const v = lo === hi ? String(lo) : `${lo}–${hi}`;
  return (LABEL.get(stat) ?? stat).replace('{v}', v);
}

/** The line under a talisman recipe: its virtue at your level. */
export function talismanRowHtml(t: TalismanDef, lvl: number, short = false): string {
  const [lo, hi] = virtueRange(t, Math.max(lvl, t.level));
  return `<div class="fs-xs virtue">✦ ${short ? '' : `${BASE[t.base].name} · virtue `}${virtueText(t.virtue, lo, hi)}</div>`;
}

/** Tooltip of a talisman recipe. */
export function talismanTipHtml(t: TalismanDef, lvl: number): string {
  const at = Math.max(lvl, t.level);
  const [lo, hi] = virtueRange(t, at);
  const pct = Math.round(virtueStrength(at, t.level) * 100);
  const strong = t.mul ? `<div class="virtue">A trophy of the strong: its virtue carves ${Math.round((t.mul - 1) * 100)}% stronger.</div>` : '';
  const trophies = t.inputs.filter((i) => !i.id.startsWith('ore_')).map((i) => MAT[i.id].name).join(' and ');
  const ore = t.inputs.find((i) => i.id.startsWith('ore_'));
  return tipHtml({
    cell: plainCell(gearIcon(t.base, undefined, t.name), t.name, { lvl: t.tier }),
    name: t.name,
    color: 'var(--brass-hi)',
    sub: `${BASE[t.base].name} · item level ${craftedIlvl(t.tier, at)} at ${lvl >= t.level ? 'your' : 'its'} skill`,
    parts: [
      `<div>${t.trophy}</div>`,
      `<div class="virtue">✦ Virtue: ${virtueText(t.virtue, lo, hi)}</div>${strong}
      <div class="dim">Every ${t.name} carries it as its first affix, so none is plain; rarer ones roll more beside it.</div>
      <div class="dim">Virtue strength ${pct}%${pct < 100 ? ` (full at Talismanry ${t.level + 20})` : ' (mastered)'}.</div>`,
      `<div class="dim">Trophies: ${trophies}${ore ? `, rough-set in ${MAT[ore.id].name}` : ''}.</div>`,
    ],
  });
}

/**
 * A counter's opening speech: its first sentence, the rest folded under it. The window is written anew while it is open,
 * so what was unfolded is read off the page before it goes.
 */
export function speechHtml(id: string, first: string, rest: string): string {
  const open = !!globalThis.document?.querySelector?.<HTMLDetailsElement>(`details[data-speech="${id}"]`)?.open;
  // (role: the page's Enter leaves a button alone, so the key unfolds it instead of opening the chat)
  return `<details class="cr-speech" data-speech="${id}"${open ? ' open' : ''}><summary class="dim" role="button" data-fold="${id}">${first}</summary><p class="dim">${rest}</p></details>`;
}

/** The Lodge's opening line. */
export function lodgeIntroHtml(lvl: number): string {
  // the lowest pattern still out of reach (patterns are appended, so the list is not in level order)
  const next = TALISMANS.reduce<TalismanDef | undefined>((b, t) => (t.level > lvl && (!b || t.level < b.level) ? t : b), undefined);
  return `${speechHtml('lodge', '"Bring me what the beasts left behind."', "Hides, pinions, serpent skins, essence, cinder cores, rime shards and critter goods carve into rings and amulets. Each keeps its trophy's virtue, and the further your Talismanry outgrows a pattern, the more of it you draw out. An elite's fang or a boss's horn carves a stronger one.")}${next ? `<p class="dim fs-xs">Next pattern: ${next.name} at level ${next.level}.</p>` : ''}`;
}

/** A talisman you hold, where it is: a worn slot or a bag index. */
export interface HeldTalisman {
  where: 'ring' | 'amulet' | number;
  item: Item;
}

/**
 * The Lodge's re-carving bench (Talismanry 2): each talisman you wear or carry, its virtue against its pattern's best,
 * and a button per trophy of the strong you have. Buttons carry data-rc (where) and data-rt (trophy).
 */
export function recarveHtml(held: HeldTalisman[], lvl: number, gold: number, have: (id: string) => number): string {
  if (!held.length) return '';
  const rows = held
    .map(({ where, item }) => {
      const t = patternOf(item);
      const v = t && item.affixes.find((a) => a.stat === t.virtue);
      if (!t || !v) return '';
      const best = virtueCeiling(t, item.ilvl);
      const done = item.recarves ?? 0;
      const locked = lvl < t.level;
      const whys = Object.keys(RECARVE_TROPHIES).map((id) => recarveBlock(item, lvl, gold, have(id)));
      const btns = Object.keys(RECARVE_TROPHIES)
        .map((id, i) => `<button data-rc="${where}" data-rt="${id}"${whys[i] ? ` disabled title="${escapeHtml(whys[i]!)}"` : ''}>${goodIcon(id)} ${MAT[id].name}</button>`)
        .join('');
      // (no button that cannot be pressed: with no trophy that will do, the row says why instead)
      const usable = whys.some((w) => !w);
      const why = usable || locked ? '' : `<div class="fs-xs bad">${[...new Set(whys)].map((w) => escapeHtml(w!)).join(' · ')}</div>`;
      return rowHtml({
        pic: gearCell(item),
        name: `${escapeHtml(item.name)} <span class="dim fs-xs">${typeof where === 'string' ? 'worn' : 'in bags'}</span>`,
        small: `<div class="fs-xs virtue">✦ ${virtueText(t.virtue, v.value, v.value)} <span class="dim">(best ${best} · re-carved ${done}/${RECARVE_MAX})</span></div><div class="fs-xs dim">Fee ${fmtGold(recarveCost(item))}</div>${why}`,
        right: locked ? tagHtml(`Lv ${t.level}`, 'lock') : '',
        acts: usable ? btns : '',
        data: { talisman: String(where) },
        state: locked ? 'locked' : '',
      });
    })
    .join('');
  return rows ? `${sectHtml('Re-carve a talisman')}<p class="dim fs-xs">"Bring me a fang or a horn from something that should not have died, and I will cut deeper." A trophy of the strong and a fee push a talisman's virtue up toward its pattern's best; a horn pushes harder than a fang.</p>${rows}` : '';
}
