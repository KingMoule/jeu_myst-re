import { BASE, MAT } from '../data/items';
import { LEATHER_PATTERNS, LEATHER_TIERS, PACKS, PACK_STEP, type LeatherPatternDef, type PackDef } from '../data/leather';
import { craftedIlvl } from '../data/recipes';
import { grainRange } from '../game/leatherwork';
import { virtueStrength } from '../game/talismanry';
import { speechHtml, virtueText } from './lodge';
import { gearIcon, plainCell, tipHtml } from './kit/kit';

/** The Tannery window's extra lines (Leatherwork): grains, mastery, and the packs for your bags. */

/** The line under a leather pattern: its grain at your level. */
export function leatherRowHtml(p: LeatherPatternDef, lvl: number, short = false): string {
  const [lo, hi] = grainRange(p, Math.max(lvl, p.level));
  return `<div class="fs-xs grain">≋ ${short ? '' : `${BASE[p.base].name} · grain `}${virtueText(p.grain, lo, hi)}</div>`;
}

/** Tooltip of a leather pattern. */
export function leatherTipHtml(p: LeatherPatternDef, lvl: number): string {
  const at = Math.max(lvl, p.level);
  const [lo, hi] = grainRange(p, at);
  const pct = Math.round(virtueStrength(at, p.level) * 100);
  return tipHtml({
    cell: plainCell(gearIcon(p.base, undefined, p.name), p.name, { lvl: p.tier }),
    name: p.name,
    color: 'var(--brass-hi)',
    sub: `${BASE[p.base].name} · light armour · item level ${craftedIlvl(p.tier, at)} at ${lvl >= p.level ? 'your' : 'its'} skill`,
    parts: [
      `<div>${p.cut.blurb}</div>`,
      `<div class="grain">≋ Grain: ${virtueText(p.grain, lo, hi)}</div>
      <div class="dim">Every ${p.name} carries it as its first affix, so none is plain; rarer ones roll more beside it. Reforging keeps it.</div>
      <div class="dim">Grain strength ${pct}%${pct < 100 ? ` (full at Leatherwork ${p.level + 20})` : ' (mastered)'}.</div>
      <div class="dim">Lighter than a smith's plate: about half the armour.</div>`,
    ],
  });
}

/** The line under a pack: what it does for your bags now. */
export function packRowHtml(p: PackDef, bags: number): string {
  const done = bags >= p.bags;
  const early = bags < p.bags - PACK_STEP;
  return `<div class="fs-xs grain">🎒 Bags ${p.bags - PACK_STEP} → ${p.bags} slots · ${done ? 'sewn' : early ? `sew the ${PACKS.find((q) => q.bags === p.bags - PACK_STEP)?.name ?? 'smaller pack'} first` : 'ready to sew'}</div>`;
}

/** Tooltip of a pack. */
export function packTipHtml(p: PackDef, bags: number): string {
  return tipHtml({
    cell: plainCell('🎒', p.name),
    name: p.name,
    color: 'var(--brass-hi)',
    sub: 'Sewn onto your own pack, once',
    parts: [`<div>Your bags grow from ${p.bags - PACK_STEP} to ${p.bags} slots, for good.</div><div class="dim">Your bags: ${bags} slots.</div>`],
  });
}

/** The Tannery's opening line. */
export function tanneryIntroHtml(lvl: number, bags: number): string {
  const opens = [...LEATHER_TIERS.map((t) => ({ name: MAT[t.leather].name, level: t.level })), ...LEATHER_PATTERNS, ...PACKS].filter((o) => o.level > lvl);
  const next = opens.sort((x, y) => x.level - y.level)[0];
  const pack = PACKS.find((p) => p.bags > bags);
  const status = `${next ? `Next pattern: ${next.name} at level ${next.level}.` : ''}${pack ? ` Your bags: ${bags} slots; a ${pack.name} makes them ${pack.bags}.` : ''}`.trim();
  return `${speechHtml('tannery', '"Mind the vats."', 'Rough Hide cures into leather here, each tannage with its own agent: pine bark, oak and mirewort, a smoulderfox pelt in ashwood smoke, rime meltwater under ironbark. Leather stitches into light gear that keeps the grain of its cut, and into packs that make your bags bigger.')}${status ? `<p class="dim fs-xs">${status}</p>` : ''}`;
}
