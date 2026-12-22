import { escapeHtml } from '../core/util';
import { MAT } from '../data/items';
import { COURSE_NAMES, WORKS, workTotal } from '../data/works';
import { mine, refOf } from '../game/actor';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { courseProgress, coursesDone, laidOn, myShare, plaque } from '../game/works';

/**
 * The Mason's Yard window's works section (Stonewright 2): each work's course bar, its effect, your share and the
 * plaque's top marks, with buttons to lay blocks from your bags (works.ts deliverBlocks). Bound by bindWorks.
 */
export function worksHtml(g: Game): string {
  const rows = WORKS.map((w) => {
    const done = coursesDone(g.s, w.id);
    const cp = courseProgress(g.s, w);
    const have = countMat(g.p.inv, w.block);
    const share = myShare(g.s, w.id, mine(g));
    const marks = plaque(g.s, w.id, g.p.name, 3, mine(g), refOf(g))
      .map((m, i) => `<span${m.you ? ' style="color:#ffd75a"' : ''}>${i + 1}. ${escapeHtml(m.name)} ${m.n}</span>`)
      .join(' · ');
    const effect = done ? w.effect.replace('{v}', String(w.values[done - 1])) : `first course: ${w.effect.replace('{v}', String(w.values[0]))}`;
    const course = done >= 3 ? 'Finished, for good. It still takes your stone, for your mark on the plaque.' : `Course ${cp.i + 1}/3, the ${COURSE_NAMES[cp.i]}: ${cp.have} / ${cp.need} ${MAT[w.block].name}`;
    const btn = (n: number, label: string) => `<button data-wk="${w.id}" data-n="${n}" ${have < 1 ? 'disabled' : ''}>${label}</button>`;
    return `<div class="recipe" style="flex-wrap:wrap"><span class="ic">🧱</span><div style="flex:1;min-width:0">
      <div>${w.name} <span class="dim fs-xs">· ${w.where}</span></div>
      <div class="bar" style="height:8px;margin:4px 0"><i style="width:${done >= 3 ? 100 : (cp.have / cp.need) * 100}%;background:linear-gradient(#e8d8a8, #8a7a52)"></i></div>
      <div class="fs-xs">${course}</div>
      <div class="fs-xs" style="color:#e8d8a8">${done ? '✓ ' : ''}${effect}</div>
      <div class="dim fs-xs">Your share: ${Math.round(share * 100)}% of ${laidOn(g.s, w.id)} / ${workTotal(w)} laid${marks ? ` · Plaque: ${marks}` : ''}</div>
      </div>${btn(1, '1')}${btn(10, '10')}${done >= 3 ? '' : btn(have, `All (${have})`)}</div>`;
  }).join('');
  return `<div class="dim fs-xs" style="margin:6px 0 4px">The realm's works: blocks laid here go up course by course. A finished course works for everyone, for good.</div>${rows}`;
}

/** Wire the works section's buttons. */
export function bindWorks(el: HTMLElement, lay: (id: string, n: number) => void) {
  el.querySelectorAll<HTMLElement>('[data-wk]').forEach((b) => (b.onclick = () => lay(b.dataset.wk!, +b.dataset.n!)));
}
