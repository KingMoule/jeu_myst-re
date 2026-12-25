// Lines that slide sideways where they do not fit (a phone's filters and tabs): each says on which side there is more.
// kit.css fades that side out, so a line that runs off the edge never looks whole.

/** Every line of the windows that may slide. */
const LINES = '.k-filter, .tabs2, .cr-tabs, .en-pieces';

/** Where there is more of a line: '', 'left', 'right' or 'left right'. `at` of `full` pixels are slid past; `room` show. */
export function moreOf(at: number, room: number, full: number): string {
  // (a pixel of slack: a zoomed page measures in fractions)
  return [at > 1 ? 'left' : '', at + room < full - 1 ? 'right' : ''].filter(Boolean).join(' ');
}

function mark(line: HTMLElement) {
  const { scrollWidth: full, clientWidth: room } = line;
  const more = room > 0 && full > room + 1 && getComputedStyle(line).overflowX !== 'visible' ? moreOf(line.scrollLeft, room, full) : '';
  if (more === (line.dataset.more ?? '')) return;
  if (more) line.dataset.more = more;
  else delete line.dataset.more;
}

/** Where each window's filters were slid to: a redraw makes the line anew, and it would jump back under the finger. */
const slid = new Map<string, number>();
const keyOf = (line: HTMLElement) => `${line.closest('.panel')?.id} ${Object.keys(line.querySelector('button')?.dataset ?? {})[0]}`;
const known = new WeakSet<HTMLElement>();

/** A line just drawn: back to where it was (the tabs see to that themselves), and a mouse's wheel slides it. */
function meet(line: HTMLElement) {
  known.add(line);
  if (line.matches('.k-filter')) line.scrollLeft = slid.get(keyOf(line)) ?? 0;
  line.addEventListener(
    'wheel',
    (e) => {
      const before = line.scrollLeft;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) line.scrollLeft += e.deltaY;
      if (line.scrollLeft !== before) e.preventDefault();
    },
    { passive: false },
  );
}

/** Keeps the lines of every window under `root` marked: when it is drawn, when its size changes, when a finger slides one. */
export function watchSlides(root: HTMLElement) {
  const all = (el: Element) =>
    el.querySelectorAll<HTMLElement>(LINES).forEach((line) => {
      if (!known.has(line)) meet(line);
      mark(line);
    });
  const sized = new ResizeObserver((list) =>
    list.forEach(({ target: el }) => {
      if (el.clientWidth) return all(el);
      // (closed: opened again, its lines start at their start)
      for (const k of slid.keys()) if (k.startsWith(`${el.id} `)) slid.delete(k);
    }),
  );
  root.querySelectorAll<HTMLElement>('.panel').forEach((panel) => {
    sized.observe(panel);
    // (told before the next paint: a window that is drawn four times a second does not blink)
    new MutationObserver(() => all(panel)).observe(panel, { childList: true, subtree: true });
  });
  const moved = (e: Event) => {
    const line = e.target;
    if (!(line instanceof HTMLElement) || !line.matches(LINES)) return;
    if (line.matches('.k-filter')) slid.set(keyOf(line), line.scrollLeft);
    mark(line);
  };
  root.addEventListener('scroll', moved, { capture: true, passive: true });
}
