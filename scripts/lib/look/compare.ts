/**
 * Two runs of the look bench side by side (npm run look -- --against <run>): only the pictures that changed, before on
 * the left, after on the right, and the measures that moved. Runs in the bench's page (it needs a canvas).
 */
import { changed } from './measure';
import { cut, pic, sheet, type Cell, type SheetOut } from './stage';

export interface Moved {
  id: string;
  sheet: string;
  share: number;
  read: Record<string, [number, number]>;
}
/** Under this share of pixels two runs count as the same picture (LOOKBENCH.md: what two runs of one build differ by). */
export const SAME = 0.004;
/** What a measure must move by to be told of. */
const STEP: Record<string, number> = { edge: 2, nightEdge: 2, lost: 0.06, nightLost: 0.06, value: 3, flat: 0.04, nightFlat: 0.04, stray: 0.05, bright: 3, hourEdge: 2, hourLost: 0.06, warm: 1.5, hues: 0.7, calls: 12, triangles: 20000 };

const load = (png: string) =>
  new Promise<HTMLCanvasElement>((ok, no) => {
    const i = new Image();
    i.onload = () => {
      const c = document.createElement('canvas');
      (c.width = i.width), (c.height = i.height);
      c.getContext('2d', { willReadFrequently: true })!.drawImage(i, 0, 0);
      ok(c);
    };
    i.onerror = no;
    i.src = `data:image/png;base64,${png}`;
  });

/** Every cell of a sheet's pages, with its pixels. */
async function cellsOf(pages: readonly SheetOut[]) {
  const out: { id: string; read: Record<string, number>; shot: ReturnType<typeof pic> }[] = [];
  for (const p of pages) {
    const c = await load(p.png);
    for (const { id, read, x, y, w, h } of p.cells) out.push({ id, read, shot: pic(cut(c, x, y, w, h)) });
  }
  return out;
}

/** One sheet (all its pages) before and after. */
export async function compare(before: readonly SheetOut[], after: readonly SheetOut[]): Promise<{ sheets: SheetOut[]; moved: Moved[]; gone: string[]; added: string[] }> {
  const a = new Map((await cellsOf(before)).map((c) => [c.id, c])), b = await cellsOf(after), base = after[0].base, moved: Moved[] = [], cells: Cell[] = [];
  for (const c of b) {
    const o = a.get(c.id);
    if (!o) continue;
    const share = changed(o.shot, c.shot);
    if (share < SAME) continue;
    const read: Moved['read'] = {};
    for (const k in c.read) if (k in o.read && Math.abs(c.read[k] - o.read[k]) >= (STEP[k] ?? Infinity)) read[k] = [o.read[k], c.read[k]];
    moved.push({ id: c.id, sheet: base, share, read });
    const note = Object.entries(read).map(([k, [x, y]]) => `${k} ${+x.toFixed(2)}>${+y.toFixed(2)}`).join(' ');
    cells.push({ id: `${c.id}.before`, label: `${c.id} before`, pic: o.shot }, { id: `${c.id}.after`, label: `after ${(100 * share).toFixed(0)}% ${note}`, pic: c.shot });
  }
  const ids = new Set(b.map((c) => c.id)), wide = Math.max(1, ...cells.map((c) => c.pic.w));
  const pairs = Math.max(1, Math.min(5, Math.floor(1500 / (2 * wide + 8))));
  return {
    sheets: cells.length ? sheet(`changed-${base}`, `${base}: what changed, before and after`, cells, 2 * pairs) : [],
    moved,
    gone: [...a.keys()].filter((id) => !ids.has(id)),
    added: [...ids].filter((id) => !a.has(id)),
  };
}

/** A contact sheet of pictures taken from outside (panels, the map). */
export async function contact(name: string, title: string, shots: readonly { id: string; png: string }[], across: number, scale: number): Promise<SheetOut[]> {
  const cells: Cell[] = [];
  for (const s of shots) {
    const c = await load(s.png);
    cells.push({ id: s.id, label: s.id, pic: pic(cut(c, 0, 0, c.width, c.height)) });
  }
  return sheet(name, title, cells, across, scale);
}
