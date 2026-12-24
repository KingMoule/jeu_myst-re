import { fmtNum } from '../core/util';
import { BOOK_RECIPES } from '../data/itembook';
import { MAT } from '../data/items';
import { rowListed } from '../game/bookfolk';
import type { Game } from '../game/game';
import { act } from '../game/ops';
import { spareCurios, unpickBlock, unpickOf } from '../game/unpick';
import { noteCraft } from './deeds';

/** The Runestone Circle's two lists under the gear (docs/design/items2.md §5.3): what is pressed and bottled of motes, and the spare curios it takes apart. */
const ROWS = BOOK_RECIPES.filter((r) => r.station === 'runestone' && r.outMat);

export function circleHtml(g: Game, lvl: number): string {
  const busy = g.action?.type === 'craft' ? g.action : null;
  const rows = ROWS.filter((r) => r.level <= lvl + 15 && rowListed(r, g.chunked)).map((r) => {
    const out = MAT[r.outMat!.id];
    const max = lvl < r.level ? 0 : g.maxCraftable(r);
    const takes = r.inputs.map((i) => `<span class="${g.craftHave(i.id) >= i.qty ? '' : 'bad'}">${i.qty}× ${MAT[i.id].name} <span class="dim">(${fmtNum(g.craftHave(i.id))})</span></span>`).join(', ');
    return `<div class="recipe ${lvl < r.level ? 'locked' : ''}"><span class="ic">${out.icon}</span><div style="flex:1"><div>${out.name}${busy?.recipe === r ? ' <span class="gold">— working…</span>' : ''}</div><div class="fs-xs">${takes}</div></div>
      <span class="dim rc-req">${lvl < r.level ? `Lv ${r.level}` : `${r.xp} xp`}</span>
      <button data-c="${r.id}" data-n="1" ${max < 1 ? 'disabled' : ''}>1</button><button data-c="${r.id}" data-n="${max}" ${max < 1 ? 'disabled' : ''}>All (${max})</button></div>`;
  });
  const spare = spareCurios(g).map((id) => {
    const u = unpickOf(id)!;
    const why = unpickBlock(g, id);
    return `<div class="recipe ${why ? 'locked' : ''}"><span class="ic">${MAT[id].icon}</span><div style="flex:1"><div>${MAT[id].name} <span class="dim">(${g.craftHave(id)} beside the one on your shelf)</span></div>
      <div class="fs-xs">Gives ${Object.entries(u.gives).map(([mat, n]) => `${n}× ${MAT[mat].name}`).join(', ')}</div></div>
      <span class="dim rc-req">${lvl < u.level ? `Lv ${u.level}` : `${u.xp} xp`}</span><button data-up="${id}" ${why ? 'disabled' : ''}>Unpick</button></div>`;
  });
  return `${rows.length ? `<div class="title sect">Motes</div>${rows.join('')}` : ''}${spare.length ? `<div class="title sect">Unpick a curio</div>${spare.join('')}` : ''}`;
}

export function bindCircle(el: HTMLElement, g: Game, again: () => void) {
  el.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => (noteCraft(g, b.dataset.c!), g.craftStart(b.dataset.c!, +b.dataset.n!), again())));
  el.querySelectorAll<HTMLElement>('[data-up]').forEach((b) => (b.onclick = () => (act(g, 'unpickCurio', b.dataset.up!), again())));
}
