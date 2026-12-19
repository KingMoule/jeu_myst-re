import { escapeHtml } from '../core/util';
import { MAT } from '../data/items';
import { COURSE_NAMES, fitTotal, WORKS, workTotal } from '../data/works';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { courseProgress, coursesDone, fitOn, fitProgress, laidOn, myShare, plaque } from '../game/works';

/**
 * The Mason's Yard window's works section (Stonewright 2): each work's course bar, its effect, your share and the
 * plaque's top marks, with buttons to lay blocks from your bags (works.ts deliverBlocks). Bound by bindWorks.
 */
export function worksHtml(g: Game): string {
  const rows = WORKS.map((w) => {
    const done = coursesDone(g.s, w.id);
    const cp = courseProgress(g.s, w);
    const have = countMat(g.p.inv, w.block);
    const share = myShare(g.s, w.id);
    const marks = plaque(g.s, w.id, g.p.name)
      .map((m, i) => `<span${m.you ? ' style="color:#ffd75a"' : ''}>${i + 1}. ${escapeHtml(m.name)} ${m.n}</span>`)
      .join(' · ');
    const effect = done ? w.effect.replace('{v}', String(w.values[done - 1])) : `first course: ${w.effect.replace('{v}', String(w.values[0]))}`;
    const course = done >= 3 ? 'Finished, for good' : cp.i >= 3 ? 'All blocks laid' : `Course ${cp.i + 1}/3, the ${COURSE_NAMES[cp.i]}: ${cp.have} / ${cp.need} ${MAT[w.block].name}`;
    const btn = (n: number, label: string) => `<button data-wk="${w.id}" data-n="${n}" ${done >= 3 || have < 1 || laidOn(g.s, w.id) >= workTotal(w) ? 'disabled' : ''}>${label}</button>`;
    // ML4: a work that takes fittings shows their course too, with its own buttons
    const fp = fitProgress(g.s, w);
    const fm = w.fitting?.mat;
    const fhave = fm ? countMat(g.p.inv, fm) : 0;
    const fbtn = (n: number, label: string) => `<button data-wk="${w.id}" data-wf="1" data-n="${n}" ${!fp || fp.i >= 3 || fhave < 1 ? 'disabled' : ''}>${label}</button>`;
    const fitLine = fp && fm ? `<div class="fs-xs">${fp.i >= 3 ? `All ${MAT[fm].name}s fitted` : `Fittings: ${fp.have} / ${fp.need} ${MAT[fm].name}`} ${fp.i < 3 ? `${fbtn(1, '1')}${fbtn(10, '10')}${fbtn(fhave, `All (${fhave})`)}` : ''}</div>` : '';
    return `<div class="recipe" style="flex-wrap:wrap"><span class="ic">🧱</span><div style="flex:1;min-width:0">
      <div>${w.name} <span class="dim fs-xs">· ${w.where}</span></div>
      <div class="bar" style="height:8px;margin:4px 0"><i style="width:${done >= 3 ? 100 : (cp.have / cp.need) * 100}%"></i></div>
      <div class="fs-xs">${course}</div>${fitLine}
      <div class="fs-xs" style="color:#e8d8a8">${done ? '✓ ' : ''}${effect}</div>
      <div class="dim fs-xs">Your share: ${Math.round(share * 100)}% of ${laidOn(g.s, w.id) + fitOn(g.s, w.id)} / ${workTotal(w) + fitTotal(w)} laid${marks ? ` · Plaque: ${marks}` : ''}</div>
      </div>${btn(1, '1')}${btn(10, '10')}${btn(have, `All (${have})`)}</div>`;
  }).join('');
  return `<div class="dim fs-xs" style="margin:6px 0 4px">The realm's works: blocks laid here go up course by course. A finished course works for everyone, for good.</div>${rows}`;
}

/** Wire the works section's buttons. */
export function bindWorks(el: HTMLElement, lay: (id: string, n: number, fit: boolean) => void) {
  el.querySelectorAll<HTMLElement>('[data-wk]').forEach((b) => (b.onclick = () => lay(b.dataset.wk!, +b.dataset.n!, !!b.dataset.wf)));
}
