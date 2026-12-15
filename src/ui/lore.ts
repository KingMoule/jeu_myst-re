import { fmtNum } from '../core/util';
import { MAT, NODE_DEF } from '../data/items';
import { CURIO_PITY, LORES, LORE_AT, LORE_COLOR, LORE_MAX, LORE_RANK_NAMES, LORE_SKILLS, SET_NAMES, type LoreDef } from '../data/lore';
import { SKILL_BY_ID } from '../data/skills';
import type { Game } from '../game/game';
import { collectorPrice, curioChance, loreCount, loreProgress, perkLine, setBonusLine, setComplete, setCurios, shelfOf } from '../game/lore';

/**
 * Gathering 2: the Lore tab of the skills panel (lore.ts). Each gathering trade's four kinds of node: rank, progress,
 * perks, and their curio (a silhouette until found); and whether the trade's row on the croft's curio shelf is full.
 */

const pips = (rank: number) => Array.from({ length: LORE_MAX }, (_, i) => `<span style="color:${i < rank ? LORE_COLOR : '#4a4030'}">◆</span>`).join('');

function curioIcon(g: Game, id: string): string {
  const found = g.p.lore?.found.includes(id);
  return found ? MAT[id].icon : `<span class="lore-unk">${MAT[id].icon}</span>`;
}

/** A kind's tooltip: what each rank gives, the next one, and its curio. */
export function loreTipHtml(g: Game, l: LoreDef): string {
  const n = loreCount(g.p, l.node);
  const pr = loreProgress(n);
  const def = NODE_DEF[l.node];
  const perks = Array.from({ length: LORE_MAX }, (_, i) => i + 1)
    .map((r) => `<div class="${r <= pr.rank ? 'good' : 'dim'}">${r <= pr.rank ? '✓' : '·'} ${LORE_RANK_NAMES[r]} (${fmtNum(LORE_AT[r])}): ${perkLine(l, r)}</div>`)
    .join('');
  const found = g.p.lore?.found.includes(l.curio);
  const c = MAT[l.curio];
  const dry = g.p.lore?.dry[l.node] ?? 0;
  const odds = `About 1 in ${Math.round(1 / curioChance(pr.rank))} harvests at your rank; never more than ${fmtNum(CURIO_PITY)} without one (${fmtNum(dry)} so far).`;
  const curio = found
    ? `<div style="color:${c.color}">${c.icon} ${c.name}</div><div class="dim">${c.desc}</div><div class="dim">Collector: ${collectorPrice(l.curio)}g · ${odds}</div>`
    : `<div class="dim">❔ An unknown curio turns up ${l.at} now and then. ${odds}</div>`;
  return `<div class="nm" style="color:${LORE_COLOR}">📜 ${l.name}</div><div class="dim">${def.name} · ${SKILL_BY_ID[def.skill].name} · ${fmtNum(n)} harvests</div><hr>${perks}<hr>${curio}`;
}

export function loreTabHtml(g: Game, tip: (fn: () => string) => string): string {
  const shelf = shelfOf(g.s);
  const sections = LORE_SKILLS.map((skill) => {
    const set = setCurios(skill);
    const onShelf = set.filter((c) => shelfOf(g.s).includes(c)).length;
    const done = setComplete(g.s, skill);
    const setLine = done
      ? `<span style="color:${LORE_COLOR}" title="${setBonusLine(skill)}">✨ ${SET_NAMES[skill]}: ${setBonusLine(skill)}</span>`
      : `<span class="dim" title="All four on the curio shelf: ${setBonusLine(skill)}">${SET_NAMES[skill]}: ${onShelf}/4 on the shelf</span>`;
    const rows = LORES.filter((l) => NODE_DEF[l.node].skill === skill)
      .map((l) => {
        const n = loreCount(g.p, l.node);
        const pr = loreProgress(n);
        const t = tip(() => loreTipHtml(g, l));
        const next = pr.next ? `${fmtNum(n)}/${fmtNum(pr.next)} · next: ${perkLine(l, pr.rank + 1)}` : `${fmtNum(n)} harvests · every perk earned`;
        return `<div class="skill lore" data-tip="${t}"><span class="ic">${curioIcon(g, l.curio)}</span><div style="flex:1;min-width:0"><div class="row"><span>${l.name}</span><span class="spacer"></span><span class="fs-xs" style="color:${pr.rank ? LORE_COLOR : 'var(--dim)'}">${LORE_RANK_NAMES[pr.rank]}</span>&nbsp;${pips(pr.rank)}</div><div class="bar" style="height:5px"><i style="width:${pr.pct * 100}%"></i></div><div class="dim fs-xs lore-next">${next}</div></div></div>`;
      })
      .join('');
    return `<div class="row fs-sm" style="margin:6px 0 3px"><b>${SKILL_BY_ID[skill].icon} ${SKILL_BY_ID[skill].name}</b><span class="spacer"></span><span class="fs-xs">${setLine}</span></div>${rows}`;
  }).join('');
  const found = g.p.lore?.found.length ?? 0;
  return `<div class="dim fs-xs" style="margin-bottom:4px">Every harvest teaches you its kind of node, apart from your skill: ranks at ${LORE_AT.slice(1).map(fmtNum).join(', ')} harvests, each a small perk for that kind. Curios turn up now and then (${found}/${LORES.length} found): set them on the curio shelf under your croft's trophy wall (${shelf.length} there), sell them to the collector at General Goods, or trade them at the Trading Post.</div>${sections}`;
}
