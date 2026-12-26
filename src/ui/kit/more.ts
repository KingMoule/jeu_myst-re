// A sheet that goes on below its window: it stops on a whole row, and a torn edge with a small tab ("More") says so until
// its last line shows. kit.css draws it (`[data-below]::after`); here it is found out when there is something to say.
//
// What it costs: a sheet is measured after its window was drawn or sized (by a ResizeObserver, so after the frame's own
// layout) and when a scroll has come to rest. While it slides, one passive listener for the whole page asks only whether
// the end is reached. Nothing runs each frame.

/** Every sheet that scrolls down. */
export const SHEETS = '.cut-scroll, #station .body, .mk .list, .kn-shelf, #profile > [data-pbody], .modal, .mb-page, .mb-nav';
const WINDOWS = '.panel, .modal-back, .cut, [data-menu]';
/** The strip under the last row (tear and tab), and the tallest row that is kept whole: px of the interface. */
export const STRIP = 30;
const ROW = 72;

/** What names the rows under it: never the last thing over the tab. */
const HEADS = '.sect, .card > .title, h2, h3, h4, thead, .q-head:not(:last-child)';
/** `head`: it names what follows; `left` and `right`, where known, tell the columns apart. */
export interface Span { top: number; bottom: number; left?: number; right?: number; head?: boolean }

/** Does more lie below? `at` of `full` pixels are slid past, `room` show; `bare`: the padding under the last line. */
export const goesOn = (at: number, room: number, full: number, bare = 0): boolean => room > 0 && at + room < full - Math.max(12, bare);
const slides = (el: HTMLElement) => {
  if (el.scrollHeight <= el.clientHeight + 12) return false;
  const css = getComputedStyle(el);
  return css.overflowY !== 'visible' && goesOn(el.scrollTop, el.clientHeight, el.scrollHeight, parseFloat(css.paddingBottom));
};

/**
 * Where a sheet stops: at `line`, or higher, over the rows that would be cut there. Rows side by side may be of unequal
 * heights: a stop above `least` would hide too much, so the last one within it is kept. A heading with none of its rows
 * over the stop goes below with them, for which the stop may go up by three quarters as much again (a title, a table's head and a row of two lines).
 * Where a tall row in another column would still leave a heading bare, the heading's own column decides.
 */
export function stopAt(line: number, rows: readonly Span[], least: number): number {
  const at = settle(line, rows, least);
  const bare = (to: number) => rows.find((h) => h.head && h.top < to - 1 && !rows.some((r) => r !== h && !r.head && r.top >= h.bottom - 2 && r.bottom <= to + 1 && !beside(r, h)));
  const head = at < line ? bare(at) : undefined;
  if (!head) return at;
  const own = settle(line, rows.filter((r) => !beside(r, head)), least);
  return bare(own) ? at : own;
}
const beside = (a: Span, b: Span) => a.left !== undefined && b.left !== undefined && (a.left >= b.right! || b.left >= a.right!);
function settle(line: number, rows: readonly Span[], least: number): number {
  for (let at = line; ; ) {
    let to = at;
    for (const r of rows) if (r.top < at - 1 && r.bottom > at + 1) to = Math.min(to, r.top);
    if (to < least) to = at;
    if (to === at) {
      const alone = (h: Span) => h.head && h.top < at - 1 && h.bottom <= at + 1 && h.top >= headLeast(line, least) && !rows.some((r) => r !== h && r.top >= h.bottom - 2 && r.bottom <= at + 1 && !beside(r, h));
      for (const r of rows) if (alone(r)) to = Math.min(to, r.top);
    }
    if (to === at) return at;
    at = to;
  }
}
/** A column of a sheet, and where it stops. */
export interface Stop { left: number; right: number; at: number }
/**
 * Where each column of a sheet stops, from left to right; one stop for all wherever that cuts nothing. A table beside a box
 * of facts, or two boxes, whose rows never end at one height: each then stops on its own last whole row.
 */
export function stopsAt(line: number, rows: readonly Span[], least: number): Stop[] {
  const at = stopAt(line, rows, least), all = [{ left: -Infinity, right: Infinity, at }];
  if (!rows.some((r) => r.top < at - 1 && r.bottom > at + 1)) return all;
  const cols: Stop[] = [];
  // (what ends higher than any stop only spans them: a title over two boxes)
  for (const r of rows.filter((q) => q.bottom > least).sort((a, b) => (a.left ?? -Infinity) - (b.left ?? -Infinity))) {
    const last = cols.at(-1), { left = -Infinity, right = Infinity } = r;
    if (last && left < last.right) last.right = Math.max(last.right, right);
    else cols.push({ left, right, at });
  }
  if (cols.length < 2) return all;
  return cols.map((c) => ({ ...c, at: stopAt(line, rows.filter((r) => !beside(r, { top: 0, bottom: 0, ...c })), least) }));
}
const headLeast = (line: number, least: number) => least - (line - least) * 0.75;

/** What only holds rows: a short table is not one row (cut at its second, it took its head and its title below with it). */
const HOLDERS = 'table, tbody, ul, ol, dl';
/** The rows and lines of text of `el` between two heights: what is low enough is a row, what is taller is looked into. */
function rowsIn(el: Element, from: number, to: number, tall: number, out: Span[]) {
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n instanceof Element) {
      const r = n.getBoundingClientRect();
      const none = !r.height && !r.width; // (`display: contents`, or not shown)
      if (!none && (r.bottom <= from || r.top >= to)) continue;
      if (none || r.height > tall || n.matches(HOLDERS)) rowsIn(n, from, to, tall, out);
      else out.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, head: n.matches(HEADS) });
    } else if (n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.bottom > from && r.top < to) out.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    }
  }
}

/** The strip of a sheet: how high it is (0: nothing below), and its outline where the columns stop at unequal heights. */
interface Strip { high: number; cut?: string }
const NONE: Strip = { high: 0 };
/** Reads only. */
function stripOf(el: HTMLElement): Strip {
  if (!slides(el)) return NONE;
  const box = el.getBoundingClientRect(), k = box.height / el.offsetHeight || 1; // (the interface's own scale)
  const foot = box.top + (el.clientTop + el.clientHeight) * k, line = foot - STRIP * k;
  const least = line - Math.min(ROW, el.clientHeight / 4) * k, rows: Span[] = [];
  rowsIn(el, headLeast(line, least), line, ROW * k, rows);
  const stops = stopsAt(line, rows, least).map((s) => ({ ...s, high: Math.ceil((foot - s.at) / k) }));
  const high = Math.max(...stops.map((s) => s.high));
  if (stops.every((s) => s.high === high)) return { high };
  // (from the strip's own left edge, which is the sheet's inside its padding; 30px: the ground it has at its sides)
  const from = box.left + (el.clientLeft + parseFloat(getComputedStyle(el).paddingLeft)) * k;
  const steps = stops.flatMap((s, i) => {
    const edge = (a: Stop, b: Stop) => `${Math.round(((a.right + b.left) / 2 - from) / k)}px`;
    const y = `${high - s.high}px`;
    return [`${i ? edge(stops[i - 1], s) : '-30px'} ${y}`, `${i < stops.length - 1 ? edge(s, stops[i + 1]) : 'calc(100% + 30px)'} ${y}`];
  });
  return { high, cut: `polygon(${steps.join(', ')}, calc(100% + 30px) 100%, -30px 100%)` };
}
const strips = new WeakMap<HTMLElement, Strip>();
function lay(el: HTMLElement, strip: Strip) {
  const { high, cut } = strips.get(el) ?? NONE;
  if (strip.high === high && strip.cut === cut) return;
  strips.set(el, strip);
  if (strip.high) el.style.setProperty('--below', `${strip.high}px`);
  if (strip.cut) el.style.setProperty('--below-cut', strip.cut);
  else if (cut) el.style.removeProperty('--below-cut');
  el.toggleAttribute('data-below', strip.high > 0);
}

/** Watches the windows laid on an element, now and later; set by the first `watchMore`. */
let watch: ((at: HTMLElement) => void) | null = null;
/** Keeps every sheet marked, in the windows right under `root` and in the dialogs laid on the page. */
export function watchMore(root: HTMLElement) {
  watch ??= start();
  watch(document.body);
  watch(root);
}

function start(): (at: HTMLElement) => void {
  // (all that is read, then all that is written)
  const seen = new ResizeObserver((list) =>
    list.map(({ target }) => [target as HTMLElement, target.clientHeight ? stripOf(target as HTMLElement) : NONE] as const).forEach(([el, strip]) => {
      if (!el.isConnected) seen.unobserve(el);
      lay(el, strip);
    }),
  );
  /** Looked at anew after this frame's layout, also where its size stays the same. */
  const again = (el: Element) => { seen.unobserve(el); seen.observe(el); };
  const all = (win: HTMLElement) => {
    if (win.matches(SHEETS)) again(win);
    win.querySelectorAll(SHEETS).forEach(again);
  };
  const met = new WeakSet<Node>();
  const meet = (el: Node) => {
    if (!(el instanceof HTMLElement) || !el.matches(WINDOWS) || met.has(el)) return;
    met.add(el);
    all(el);
    new MutationObserver(() => all(el)).observe(el, { childList: true, subtree: true });
  };
  const sheet = (e: Event) => (e.target instanceof HTMLElement && e.target.matches(SHEETS) ? e.target : null);
  const on = { capture: true, passive: true };
  document.addEventListener('scroll', (e) => {
    const el = sheet(e);
    if (el && slides(el) !== !!strips.get(el)?.high) lay(el, stripOf(el));
  }, on);
  document.addEventListener('scrollend', (e) => { const el = sheet(e); if (el) lay(el, stripOf(el)); }, on);
  document.addEventListener('toggle', (e) => { const el = (e.target as Element).closest?.(SHEETS); if (el) again(el); }, on);
  // the strip is part of the sheet itself (drawn by css): a click on it turns to the next page
  document.addEventListener('click', (e) => {
    const el = sheet(e);
    const strip = el && strips.get(el)?.high;
    if (!el || !strip) return;
    const box = el.getBoundingClientRect(), k = box.height / el.offsetHeight || 1;
    if (e.clientY < box.bottom - strip * k) return;
    e.stopPropagation();
    el.scrollBy({ top: el.clientHeight - strip - STRIP, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, { capture: true });
  return (at) => {
    if (met.has(at)) return;
    met.add(at);
    [...at.children].forEach(meet);
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(meet))).observe(at, { childList: true });
  };
}
