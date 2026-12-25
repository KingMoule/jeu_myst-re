import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLane, fitToasts } from '../src/ui/lane';

/** HUD layout guards: the goal card used to sit at a fixed `top` and covered the season line under the minimap. */
const raw = (m: Record<string, unknown>) => Object.values(m)[0] as string;
const css = raw(import.meta.glob('../src/ui/style.css', { query: '?raw', import: 'default', eager: true }));
const ui = raw(import.meta.glob('../src/ui/ui.ts', { query: '?raw', import: 'default', eager: true }));
/** Every declaration block for a selector that starts with `sel {` (desktop and media queries). */
const blocks = (sel: string) => [...css.matchAll(new RegExp(`(^|\\n)\\s*${sel.replace('#', '\\#')} \\{([^}]*)\\}`, 'g'))].map((m) => m[2]);

describe('right HUD column', () => {
  it('the minimap box and the goal card share one stacking column, map first', () => {
    const col = ui.slice(ui.indexOf('<div id="hudright">'));
    expect(col.indexOf('id="mapbox"')).toBeGreaterThan(0);
    expect(col.indexOf('id="goals"')).toBeGreaterThan(col.indexOf('id="mapbox"'));
    expect(blocks('#hudright').some((b) => /flex-direction:\s*column/.test(b))).toBe(true);
  });

  it('neither box is pinned at a fixed top of its own (they follow the column)', () => {
    for (const sel of ['#goals', '#mapbox']) {
      const bs = blocks(sel);
      expect(bs.length).toBeGreaterThan(0);
      for (const b of bs) {
        expect(b).not.toMatch(/(^|;)\s*top:/);
        expect(b).not.toMatch(/position:\s*absolute/);
      }
    }
  });
});

describe('quest news', () => {
  const px = (b: string, k: string) => Number(new RegExp(`(?:^|[;\\s])${k}: (\\d+)px`).exec(b)?.[1]);
  const lane = blocks('#notes')[0];
  type El = { id: string; tagName: string; children: El[]; parentElement: El | null; style: Record<string, string>; vis: string; opacity: string; rect: number[]; contains(e: El): boolean; getBoundingClientRect(): object; appendChild(e: El): void; remove(): void };
  const el = (id: string, rect = [0, 0, 0, 0]): El => {
    const me: El = {
      id, tagName: 'DIV', children: [], parentElement: null, style: {}, vis: 'visible', opacity: '1', rect,
      contains: (e) => e === me || me.children.some((c) => c.contains(e)),
      getBoundingClientRect: () => ({ left: me.rect[0], top: me.rect[1], right: me.rect[2], bottom: me.rect[3] }),
      appendChild: (e) => (e.remove(), me.children.push(e), void (e.parentElement = me)),
      remove: () => void me.parentElement?.children.splice(me.parentElement.children.indexOf(me), 1),
    };
    return me;
  };
  /** A page of that size with `stands` on it and `n` news in the lane. */
  const page = (w: number, h: number, n: number, ...stands: El[]) => {
    const [body, root, notes, toasts, world] = [el('body', [0, 0, w, h]), el('ui', [0, 0, w, h]), el('notes'), el('toasts', [w / 2 - 200, 150, w / 2 + 200, 180]), el('game', [0, 0, w, h])];
    world.tagName = 'CANVAS';
    for (const e of [world, root]) body.appendChild(e);
    for (const e of [...stands, notes, toasts]) root.appendChild(e);
    for (let k = 0; k < n; k++) notes.appendChild(el(`n${k}`));
    notes.rect = [px(lane, 'left'), px(lane, 'top'), px(lane, 'left') + px(lane, 'width'), px(lane, 'top') + 40 * n];
    vi.stubGlobal('document', { body });
    vi.stubGlobal('getComputedStyle', (e: El) => ({ visibility: e.vis, opacity: e.opacity }));
    clearLane(notes as unknown as HTMLElement, toasts as unknown as HTMLElement);
    return [notes.children.length, toasts.children.length];
  };
  /** A station's window, in the middle, or beside the bags where they are open (style.css). */
  const station = (w: number, bags = 0) => {
    const mid = bags ? Math.max(390, (w - 10 - bags) / 2) : w / 2;
    const half = px(blocks('#station')[0], 'width') / 2;
    return el('station', [mid - half, 90, mid + half, 630]);
  };
  afterEach(() => vi.unstubAllGlobals());

  it('has a lane of its own at the left of the play, and goes to the toasts when anything stands there', () => {
    expect(css).toContain('left: max(390px, calc((100% - 10px - var(--bags-w)) / 2))');
    expect(page(1280, 720, 2)).toEqual([2, 0]);
    expect(page(1920, 1080, 2, station(1920))).toEqual([2, 0]);
    // the bags open with a station and push its window to the left
    expect(page(1280, 720, 2, station(1280, 380))).toEqual([0, 2]);
    expect(page(1600, 900, 2, station(1600, 380))).toEqual([0, 2]);
    // whatever it is called
    expect(page(1600, 900, 1, el('anything', [10, 104, 230, 300]))).toEqual([0, 1]);
  });
  it('minds only what is seen, and only where the news are', () => {
    const [hidden, faded, closed] = [el('a', [10, 104, 230, 300]), el('b', [10, 104, 230, 300]), el('c')];
    hidden.vis = 'hidden';
    faded.opacity = '0';
    expect(page(1280, 720, 1, hidden, faded, closed, el('pframe', [10, 10, 260, 100]), el('chat', [10, 480, 440, 710]))).toEqual([1, 0]);
    // as the news pile up they reach further down
    expect(page(1280, 720, 2, el('low', [10, 200, 230, 300]))).toEqual([2, 0]);
    expect(page(1280, 720, 3, el('low', [10, 200, 230, 300]))).toEqual([0, 3]);
  });
  it('has no lane on a phone, and leaves it for a window opened over the news', () => {
    expect(css).toMatch(/\(pointer: coarse\) and \(max-height: 500px\) \{ #notes \{ display: none; \} \}/);
    expect(css).not.toMatch(/:has\([^)]*\)\) #notes/); // (no list of windows)
    expect(ui.match(/clearLane\(/g)?.length).toBe(2); // (with each news, and while one is up)
  });
});

describe('toasts over an open window', () => {
  /** Toasts of those heights, one under the other, in a box that shows `room` px of them: the heights left. */
  const fit = (room: number, ...heights: number[]) => {
    const box = { clientHeight: room, children: [] as { offsetTop: number; offsetHeight: number; remove(): void }[] };
    for (const h of heights) {
      const d: { offsetTop: number; offsetHeight: number; remove(): void } = {
        offsetHeight: h,
        get offsetTop() {
          return box.children.slice(0, box.children.indexOf(d)).reduce((y, e) => y + e.offsetHeight, 0);
        },
        remove: () => void box.children.splice(box.children.indexOf(d), 1),
      };
      box.children.push(d);
    }
    fitToasts(box as unknown as HTMLElement);
    return box.children.map((d) => d.offsetHeight);
  };
  it('keep to their strip: the oldest makes room, the newest always stays', () => {
    expect(fit(52, 22, 24)).toEqual([22, 24]);
    expect(fit(52, 21, 22, 40)).toEqual([40]);
    expect(fit(52, 70)).toEqual([70]);
    expect(fit(52)).toEqual([]);
    expect(fit(500, 1, 2, 3, 4, 5)).toEqual([2, 3, 4, 5]);
  });
  it('news from the lane, a new toast and those already up all follow it', () => {
    expect(ui.match(/fitToasts\(/g)?.length).toBe(2);
  });
});

describe('phone toasts', () => {
  it('keep to the lane left of the goal card while it is up and no sheet is open', () => {
    const rule = css.split('\n').find((l) => l.includes('#goals[style*="block"]) ~ #toasts {')) ?? '';
    expect(rule).toContain('#ui:not(:has(.panel.open))');
    // the lane ends 8px before the right column: its width and right margin, plus 8px between and 8px on the left
    const col = blocks('#hudright').find((b) => /right: 8px/.test(b) && /width: 124px/.test(b));
    expect(col).toBeTruthy();
    expect(rule).toContain(`100 * var(--vw) - ${124 + 8 + 8 + 8}px`);
    // what the rule leans on: the card is shown by an inline display, and the toasts follow the column in the page
    expect(ui).toContain("el.style.display = 'block'");
    expect(ui.indexOf('<div id="toasts"')).toBeGreaterThan(ui.indexOf('<div id="hudright">'));
  });
});

describe('phone on its side', () => {
  it('keeps the event banners in the lane left of the goal card, as the toasts', () => {
    const side = css.slice(css.indexOf('@media (min-width: 540px) and (pointer: coarse) and (max-height: 500px)'));
    const rule = side.split('\n').find((l) => l.includes('#rift, #wboss, #cvhud {')) ?? '';
    expect(rule).toContain('left: 8px');
    expect(rule).toContain('transform: none');
    // the column's own width (--gw), 8px on its right, 8px between, 8px on the left
    expect(rule).toContain('width: calc(100 * var(--vw) - 24px - var(--gw))');
    expect(side).toContain('#hudright { width: var(--gw);');
  });
});
