import { MAT } from '../data/items';
import { WORKS } from '../data/works';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { effectLine, laidBy, plaque, workProgress, workTotal } from '../game/works';
import { escapeHtml } from '../core/util';

/** The Mason's Yard's works section (Stonewright 2): each work's open course, its plaque, your share, a Lay button. */
export function worksHtml(g: Game): string {
  const rows = WORKS.map((w) => {
    const p = workProgress(g.s, w.id);
    const have = countMat(g.p.inv, w.block);
    const mine = laidBy(g.s, w.id, g.p.name);
    const pct = p.course < 0 ? 100 : Math.floor((p.inCourse / p.need) * 100);
    const course = p.course < 0 ? 'Finished' : `${w.stages[p.course][0].toUpperCase()}${w.stages[p.course].slice(1)}: ${p.inCourse}/${p.need} ${MAT[w.block].name}s`;
    const plq = plaque(g.s, w.id, p.course < 0 ? w.courses.length - 1 : p.course)
      .map(([n, k]) => `${escapeHtml(n)} ${k}`)
      .join(' · ');
    return `<div class="recipe" style="display:block"><div class="row"><span class="ic">🪨</span><b>${w.name}</b><span class="spacer"></span><button data-lay="${w.id}" ${have > 0 && p.course >= 0 ? '' : 'disabled'}>Lay ${have || ''}</button></div>
      <div class="fs-xs">${course} <span class="dim">· ${p.done ? effectLine(w, p.done) : 'no course stands yet'}</span></div>
      <div style="height:5px;background:#2a2620;border-radius:3px;margin:3px 0"><div style="height:5px;width:${pct}%;background:#c8b890;border-radius:3px"></div></div>
      <div class="dim fs-xs">${plq ? `Plaque: ${plq}` : 'No marks on the plaque yet.'} · Yours: ${mine} of ${p.laid}/${workTotal(w)}</div></div>`;
  }).join('');
  return `<div class="title" style="margin-top:8px">Works of the realm</div><p class="dim fs-xs">Blocks laid here build the works, course by course, for everyone. Finished courses stand for good.</p>${rows}`;
}
