/** The icons of the look bench: every one a bag can hold, on the page's own cells, read one by one. */
import { icons, type FamilyOut } from './families';
import { likeness, maskOf, readability, signOf, toLab, type Sign } from './measure';
import { pic, sheet, type Cell } from './stage';

const BOX = 44;
export const ICONS_ACROSS = 24;
/** Lays the icons out over the page as the bags show them (lookbench.mjs takes the picture); `filled` false: bare cells. */
export function layIcons(filled: boolean): { w: number; h: number } {
  document.getElementById('look-icons')?.remove();
  const list = icons(), el = document.createElement('div'), rows = Math.ceil(list.length / ICONS_ACROSS);
  el.id = 'look-icons';
  el.style.cssText = `position:fixed;left:0;top:0;width:${ICONS_ACROSS * BOX}px;height:${rows * BOX}px;z-index:99999;background:#1b1712;display:grid;grid-template-columns:repeat(${ICONS_ACROSS},${BOX}px);grid-auto-rows:${BOX}px`;
  for (const i of list) {
    const c = document.createElement('div');
    c.className = 'cell';
    c.style.cssText = `width:${BOX - 2}px;height:${BOX - 2}px;margin:0;box-sizing:border-box`;
    c.innerHTML = filled ? i.html : '';
    el.appendChild(c);
  }
  document.body.appendChild(el);
  return { w: ICONS_ACROSS * BOX, h: rows * BOX };
}
const load = async (png: string) => {
  const i = new Image();
  i.src = `data:image/png;base64,${png}`;
  await i.decode();
  const c = document.createElement('canvas');
  (c.width = i.width), (c.height = i.height);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(i, 0, 0);
  return x;
};
export async function readIcons(full: string, empty: string): Promise<FamilyOut> {
  const list = icons(), a = await load(full), b = await load(empty), cells: Cell[] = [], signs: { id: string; html: string; sign: Sign | null }[] = [];
  const findings: FamilyOut['findings'] = [];
  list.forEach((it, k) => {
    const x = (k % ICONS_ACROSS) * BOX, y = Math.floor(k / ICONS_ACROSS) * BOX, p = pic(a.getImageData(x, y, BOX - 2, BOX - 2)), q = pic(b.getImageData(x, y, BOX - 2, BOX - 2));
    const mask = maskOf(p, q), lab = toLab(p), d = readability(p, mask, lab), drawn = it.html.includes('<');
    cells.push({ id: it.id, label: it.id, pic: p, read: { edge: d.edge, lost: d.lost, fill: d.fill, drawn: +drawn } });
    signs.push({ id: it.id, html: it.html, sign: signOf(p, mask, lab) });
  });
  // the same picture for several things, then those that only nearly are
  const same = new Map<string, string[]>();
  for (const s of signs) same.set(s.html, [...(same.get(s.html) ?? []), s.id]);
  for (const ids of same.values()) if (ids.length > 1) findings.push({ kind: 'icons: one picture for several things', what: ids.join(' / '), value: ids.length });
  const one = signs.filter((s) => same.get(s.html)![0] === s.id);
  for (let i = 0; i < one.length; i++)
    for (let j = i + 1; j < one.length; j++) {
      if (!one[i].sign || !one[j].sign) continue;
      const k = likeness(one[i].sign!, one[j].sign!);
      if (k.shape > 0.88 && k.colour < 10) findings.push({ kind: 'icons: hard to tell apart', what: `${one[i].id} / ${one[j].id}`, value: k.shape });
    }
  findings.push({ kind: 'icons: letters of the system font, not drawings of the game', what: `${list.filter((i) => !i.html.includes('<')).length} of ${list.length}`, value: 1 });
  return { sheets: sheet('icons', 'Every icon a bag can hold', cells, 24, 1.3), findings };
}
