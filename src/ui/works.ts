import { escapeHtml } from '../core/util';
import { MAT } from '../data/items';
import { COURSE_NAMES, fitTotal, workTotal } from '../data/works';
import { mine, refOf } from '../game/actor';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { courseProgress, coursesDone, fitOn, fitProgress, laidOn, myShare, plaque, worksOf } from '../game/works';
import { needsHtml, rowHtml } from './kit/kit';

/**
 * The Mason's Yard window's works section (Stonewright 2): each work's course bar, its effect, your share and the
 * plaque's top marks, with buttons to lay blocks from your bags (works.ts deliverBlocks). Bound by bindWorks.
 */
export function worksHtml(g: Game): string {
  const rows = worksOf(g).map((w) => {
    const done = coursesDone(g.s, w.id);
    const cp = courseProgress(g.s, w);
    const have = countMat(g.p.inv, w.block);
    const share = myShare(g.s, w.id, mine(g));
    const marks = plaque(g.s, w.id, g.p.name, 3, mine(g), refOf(g))
      .map((m, i) => `<span${m.you ? ' class="k-lead"' : ''}>${i + 1}. ${escapeHtml(m.name)} ${m.n}</span>`)
      .join(' · ');
    const effect = done ? w.effect.replace('{v}', String(w.values[done - 1])) : `first course: ${w.effect.replace('{v}', String(w.values[0]))}`;
    const full = cp.i >= 3;
    const course = done >= 3 ? 'Finished, for good. It still takes your stone, for your mark on the plaque.' : full ? 'All its blocks are laid: it waits for its fittings.' : `Course ${cp.i + 1}/3, the ${COURSE_NAMES[cp.i]}: ${cp.have} / ${cp.need} ${MAT[w.block].name}`;
    // (no button that cannot be pressed: with none in the bags, a red chip says what is missing)
    const short = (id: string, need: number) => needsHtml([{ id, need: Math.max(1, need), have: 0 }]);
    const btn = (n: number, label: string) => `<button data-wk="${w.id}" data-n="${n}">${label}</button>`;
    // ML4: a work that takes fittings shows their course too, with its own buttons
    const fp = fitProgress(g.s, w);
    const fm = w.fitting?.mat;
    const fhave = fm ? countMat(g.p.inv, fm) : 0;
    const fbtn = (n: number, label: string) => `<button data-wk="${w.id}" data-wf="1" data-n="${n}">${label}</button>`;
    const fitActs = () => (fhave < 1 ? short(fm!, fp!.need - fp!.have) : `<span class="wk-fit">${fbtn(1, '1')}${fbtn(10, '10')}${fbtn(fhave, `All (${fhave})`)}</span>`);
    const fitLine = !fp || !fm || done >= 3 ? '' : fp.i >= 3 ? `<div class="fs-xs">All its fittings are in (${MAT[fm].name}).</div>` : `<div class="fs-xs">Fittings ${fp.i + 1}/3: ${fp.have} / ${fp.need} ${MAT[fm].name} ${fitActs()}</div>`;
    return rowHtml({
      pic: '🧱',
      name: `${w.name} <span class="dim fs-xs">· ${w.where}</span>`,
      small: `<div class="bar thin"><i style="width:${full ? 100 : (cp.have / cp.need) * 100}%"></i></div>
      <div class="fs-xs">${course}</div>${fitLine}
      <div class="fs-xs k-lead">${done ? '✓ ' : ''}${effect}</div>
      <div class="dim fs-xs">Your share: ${Math.round(share * 100)}% of ${laidOn(g.s, w.id) + fitOn(g.s, w.id)} / ${workTotal(w) + fitTotal(w)} laid${marks ? ` · Plaque: ${marks}` : ''}</div>${have < 1 ? short(w.block, full ? 1 : cp.need - cp.have) : ''}`,
      acts: have < 1 ? '' : `${btn(1, '1')}${btn(10, '10')}${full ? '' : btn(have, `All (${have})`)}`,
      data: { work: w.id },
    });
  }).join('');
  return `<div class="dim fs-xs cr-works">The realm's works: blocks laid here go up course by course. A finished course works for everyone, for good.</div>${rows}`;
}

/** Wire the works section's buttons. */
export function bindWorks(el: HTMLElement, lay: (id: string, n: number, fit: boolean) => void) {
  el.querySelectorAll<HTMLElement>('[data-wk]').forEach((b) => (b.onclick = () => lay(b.dataset.wk!, +b.dataset.n!, !!b.dataset.wf)));
}
