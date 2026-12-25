/**
 * The sheets of The Cut: what is printed under each window, cut for its size. The colour goes down first, the black (the
 * key) after it, never quite over it: `INK` is that slip. `dress` lays a sheet under a window and cuts it again when the
 * window changes size. Nothing here takes the pointer.
 */
import { cut, gouge, hand, path } from './knife';

/** What a sheet is cut for: the window's size, and a number of its own (rings grown, a slate shown). */
export interface Room { w: number; h: number; n: number }
/** A window's sheet, one file each in `sheets/`: what `layers` returns for that room, in the window's own pixels. */
export interface Sheet {
  (room: Room): string;
  /** What lies under the words: the window's ink or chalk (then words are black), or, when absent, soot. */
  light?: 'ink' | 'chalk';
  /** Custom properties the window's css needs from the drawing. */
  vars?: (w: number, h: number) => Record<string, string>;
  /** It is written anew at every move of the pointer: no landing, and no watch on its size. */
  still?: boolean;
}
export const p = (d: string, c: string, rule = '') => `<path d="${d}" fill="${c}"${rule ? ' fill-rule="evenodd"' : ''}/>`;
/** The inks: soot, the window's own, its second one (a little of it), chalk. */
export const KEY = 'var(--soot)', INK = 'var(--print)', INK2 = 'var(--print2)', CHALK = 'var(--chalk)';
export const layers = (under: string, ink: string, key: string) => `<g class="cut-under">${under}</g><g class="cut-ink">${ink}</g><g class="cut-key">${key}</g>`;

/** One black mass under a grid of cells; what parts them is cut out of it. */
export function gridBlock(grid: HTMLElement): void {
  const cells = [...grid.children].filter((c): c is HTMLElement => c.classList.contains('cell') && !(c as HTMLElement).closest('.bg-pouch'));
  if (!cells.length || !cells[0].offsetWidth) return;
  const r = hand(71), W = grid.clientWidth, H = grid.scrollHeight, xs = new Set<number>(), ys = new Set<number>();
  for (const c of cells) { xs.add(c.offsetLeft); ys.add(c.offsetTop); }
  let d = '';
  for (const x of [...xs].sort((a, b) => a - b).slice(1)) for (const y of ys) d += gouge(x - 1.5 + (r() - 0.5) * 1.6, y + 3 + r() * 5, x - 1.5 + (r() - 0.5) * 1.6, y + 38 - r() * 5, 2.6 + r() * 1.2, 0.3 + r() * 0.4);
  for (const y of [...ys].sort((a, b) => a - b).slice(1)) for (const x of xs) d += gouge(x + 2 + r() * 6, y - 1.5 + (r() - 0.5) * 1.6, x + 38 - r() * 6, y - 1.5 + (r() - 0.5) * 1.6, 2.6 + r() * 1.2, 0.3 + r() * 0.4);
  const svg = `<svg class="cut-block" aria-hidden="true" width="${W}" height="${H}">${p(path(cut([[-9, -6], [W * 0.5, -9], [W + 7, -7], [W + 10, H * 0.5], [W + 6, H + 8], [W * 0.4, H + 6], [-11, H + 9], [-8, H * 0.4]], r, 50, 2.2)), KEY)}${p(d, INK)}</svg>`;
  grid.insertAdjacentHTML('afterbegin', svg);
}

const laid = new WeakMap<HTMLElement, { svg: SVGSVGElement; sheet: Sheet; size: string; n: number; shown: boolean }>();
let watch: ResizeObserver | null = null;
function lay(el: HTMLElement): void {
  const s = laid.get(el);
  if (!s) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w) { s.shown = false; return; }
  // (read first, then write: a page laid out once, not three times)
  const lands = !s.shown && !s.sheet.still && !matchMedia('(prefers-reduced-motion: reduce)').matches, at = lands ? getComputedStyle(el).transform : '';
  for (const [k, v] of Object.entries(s.sheet.vars?.(w, h) ?? {})) if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v);
  const size = `${s.sheet.name} ${w} ${h} ${s.n}`;
  if (size !== s.size) { s.size = size; s.svg.setAttribute('width', String(w)); s.svg.setAttribute('height', String(h)); s.svg.innerHTML = s.sheet({ w, h, n: s.n }); }
  if (!s.shown) {
    s.shown = true;
    if (lands) {
      // the black lands; the colour slides out from under it to where it stays
      el.animate([{ transform: `${at === 'none' ? '' : at} translateY(-9px)` }, {}], { duration: 90, easing: 'cubic-bezier(.6,0,.9,.4)' });
      s.svg.querySelector('.cut-ink')?.animate([{ transform: 'translate(-9px, 9px)' }, { transform: 'translate(-9px, 9px)', offset: 0.45 }, {}], { duration: 200, easing: 'ease-out' });
    }
  }
}
/** Lay `sheet` under `el` (call it after each time `el` is written anew); null: back to the plain sheet of kit.css. */
export function dress(el: HTMLElement, sheet: Sheet | null, n = 0): void {
  el.classList.toggle('cut', !!sheet);
  el.classList.toggle('on-ink', sheet?.light === 'ink');
  el.classList.toggle('on-chalk', sheet?.light === 'chalk');
  let s = laid.get(el);
  if (!sheet) {
    s?.svg.remove();
    laid.delete(el);
    watch?.unobserve(el);
    return;
  }
  if (!s) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'cut-sheet'); svg.setAttribute('aria-hidden', 'true');
    laid.set(el, (s = { svg, sheet, size: '', n, shown: false }));
    if (!sheet.still) (watch ??= new ResizeObserver((list) => list.forEach((e) => lay(e.target as HTMLElement)))).observe(el);
  }
  s.sheet = sheet; s.n = n;
  el.prepend(s.svg);
  lay(el);
}
