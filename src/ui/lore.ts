import { fmtNum } from '../core/util';
import { MAT, NODE_DEF } from '../data/items';
import { ALL_LORES, FIELD_LORE_AT, LORE_AT, LORE_COLOR, LORE_MAX, LORE_RANK_NAMES, SET_NAMES, SHELF_SKILLS, type LoreDef } from '../data/lore';
import { SKILL_BY_ID } from '../data/skills';
import type { Game } from '../game/game';
import { collectorPrice, curioChance, curioPity, loreAt, loreCount, loreProgress, loreSkill, loreUnit, perkLine, setBonusLine, setComplete, setCurios, shelfOf } from '../game/lore';

/**
 * Gathering 2: the Lore tab of the skills panel (lore.ts). Each gathering trade's four kinds of node: rank, progress,
 * perks, and their curio (a silhouette until found); and whether the trade's row on the croft's curio shelf is full.
 * Gathering 3: the same for Cultivation's four crops and Trapping's four kinds of warren.
 */

/** What a kind of lore is called in the panel ("Pine Tree", "Moonbarley", "Mirevole Burrow"). */
const kindLabel = (l: LoreDef): string => (l as { label?: string }).label ?? NODE_DEF[l.node]?.name ?? l.name;

const pips = (rank: number) => Array.from({ length: LORE_MAX }, (_, i) => `<span style="color:${i < rank ? LORE_COLOR : '#4a4030'}">◆</span>`).join('');

function curioIcon(g: Game, id: string): string {
  const found = g.p.lore?.found.includes(id);
  return found ? MAT[id].icon : `<span class="lore-unk">${MAT[id].icon}</span>`;
}

/** A kind's tooltip: what each rank gives, the next one, and its curio. */
export function loreTipHtml(g: Game, l: LoreDef): string {
  const n = loreCount(g.p, l.node);
  const at = loreAt(l);
  const pr = loreProgress(n, at);
  const unit = loreUnit(l);
  const skill = loreSkill(l);
  const perks = Array.from({ length: LORE_MAX }, (_, i) => i + 1)
    .map((r) => `<div class="${r <= pr.rank ? 'good' : 'dim'}">${r <= pr.rank ? '✓' : '·'} ${LORE_RANK_NAMES[r]} (${fmtNum(at[r])}): ${perkLine(l, r)}</div>`)
    .join('');
  const found = g.p.lore?.found.includes(l.curio);
  const c = MAT[l.curio];
  const dry = g.p.lore?.dry[l.node] ?? 0;
  const odds = `About 1 in ${Math.round(1 / curioChance(pr.rank, l))} ${unit} at your rank; never more than ${fmtNum(curioPity(l))} without one (${fmtNum(dry)} so far).`;
  const curio = found
    ? `<div style="color:${c.color}">${c.icon} ${c.name}</div><div class="dim">${c.desc}</div><div class="dim">Collector: ${collectorPrice(l.curio)}g · ${odds}</div>`
    : `<div class="dim">❔ An unknown curio turns up ${l.at} now and then. ${odds}</div>`;
  return `<div class="nm" style="color:${LORE_COLOR}">📜 ${l.name}</div><div class="dim">${kindLabel(l)} · ${skill ? SKILL_BY_ID[skill].name : ''} · ${fmtNum(n)} ${unit}</div><hr>${perks}<hr>${curio}`;
}

export type LoreView = 'all' | 'started' | 'missing';

/** Monster lore: the Lore tab's two halves. */
export type LoreHalf = 'harvests' | 'beasts';
export function loreHalvesHtml(half: LoreHalf): string {
  const button = (id: LoreHalf, name: string) => `<button data-lore-half="${id}" aria-pressed="${half === id}" class="${half === id ? 'on' : ''}">${name}</button>`;
  return `<div class="tabs2" role="group" aria-label="Lore of">${button('harvests', 'Harvests')}${button('beasts', 'Beasts')}</div>`;
}

export function loreTabHtml(g: Game, tip: (fn: () => string) => string, view: LoreView = 'all'): string {
  const shelf = shelfOf(g.s);
  const visible = ALL_LORES.filter(l => {
    if (view === 'missing') return !g.p.lore?.found.includes(l.curio);
    if (view === 'all') return true;
    const n = loreCount(g.p, l.node);
    return n > 0 && loreProgress(n, loreAt(l)).next !== null;
  });
  const filter = (id: LoreView, name: string) =>
    `<button data-lore-view="${id}" aria-pressed="${view === id}" class="${view === id ? 'on' : ''}">${name}</button>`;
  const filters = `<div role="group" aria-label="Show lore" class="lore-views">${filter('all', 'All')}${filter('started', 'In progress')}${filter('missing', 'Unfound')}</div>`;
  const empty = view === 'missing' ? 'Every curio found.' : 'No unfinished ranks under way. Harvest or catch something to start.';
  const sections = SHELF_SKILLS.map((skill) => {
    const entries = visible.filter(l => loreSkill(l) === skill);
    if (!entries.length) return '';
    const set = setCurios(skill);
    const onShelf = set.filter((c) => shelf.includes(c)).length;
    const done = setComplete(g.s, skill);
    const setLine = done
      ? `<span style="color:${LORE_COLOR}" title="${setBonusLine(skill)}">✨ ${SET_NAMES[skill]}: ${setBonusLine(skill)}</span>`
      : `<span class="dim" title="All four on the curio shelf: ${setBonusLine(skill)}">${SET_NAMES[skill]}: ${onShelf}/4 on the shelf</span>`;
    const rows = entries
      .map((l) => {
        const n = loreCount(g.p, l.node);
        const pr = loreProgress(n, loreAt(l));
        const t = tip(() => loreTipHtml(g, l));
        const next = pr.next ? `${fmtNum(n)}/${fmtNum(pr.next)} · next: ${perkLine(l, pr.rank + 1)}` : `${fmtNum(n)} ${loreUnit(l)} · every perk earned`;
        return `<div class="skill lore" data-tip="${t}"><span class="ic">${curioIcon(g, l.curio)}</span><div style="flex:1;min-width:0"><div class="row"><span>${l.name}</span><span class="spacer"></span><span class="fs-xs" style="color:${pr.rank ? LORE_COLOR : 'var(--dim)'}">${LORE_RANK_NAMES[pr.rank]}</span>&nbsp;${pips(pr.rank)}</div><div class="bar" style="height:5px"><i style="width:${pr.pct * 100}%"></i></div><div class="dim fs-xs lore-next">${next}</div></div></div>`;
      })
      .join('');
    return `<div class="row fs-sm" style="margin:6px 0 3px"><b style="white-space:nowrap">${SKILL_BY_ID[skill].icon} ${SKILL_BY_ID[skill].name}</b><span class="spacer"></span><span class="fs-xs">${setLine}</span></div>${rows}`;
  }).join('');
  const found = g.p.lore?.found.length ?? 0;
  const intro = `<div class="dim fs-xs" style="margin-bottom:4px">Every harvest teaches you its kind of node, apart from your skill: ranks at ${LORE_AT.slice(1).map(fmtNum).join(', ')} harvests, each a small perk for that kind. Crops and warrens teach faster (${FIELD_LORE_AT.cultivation.slice(1).map(fmtNum).join(', ')} harvests of a crop; ${FIELD_LORE_AT.trapping.slice(1).map(fmtNum).join(', ')} catches at a kind of warren). Curios turn up now and then (${found}/${ALL_LORES.length} found): set them on the curio shelf under your croft's trophy wall (${shelf.length} there), sell them to the collector at General Goods, or trade them at the Trading Post.</div>`;
  return `${filters}${view === 'all' ? intro : ''}${sections || `<p role="status">${empty}</p>`}`;
}
