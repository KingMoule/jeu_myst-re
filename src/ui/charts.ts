/** Tiny hand-drawn canvas charts (no deps) for the Realm panel. */

export interface Series {
  label: string;
  color: string;
  values: number[];
  /** Draw as bars instead of a line. */
  bars?: boolean;
}

export interface ChartOpts {
  /** World times for each x index (same length as the series values). */
  times: number[];
  now: number;
  yFmt?: (v: number) => string;
  title?: string;
  /** Include zero in the y range. */
  zero?: boolean;
  /** Dashed reference line (e.g. base value). */
  ref?: { v: number; label: string };
  /**
   * Space the points evenly rather than by time: for series that thin out with age (the realm's snapshots, every
   * 10 minutes lately, hourly then 6-hourly further back), so the recent detail is not squeezed into the right edge.
   */
  even?: boolean;
}

// (printed on the black: The Cut's letters, flat inks, lines with corners)
const AXIS = '#a9ab9e';
const GRID = 'rgba(238,240,226,0.12)';
const TEXT = '#c9cbbd';
const FONT = "500 13px 'Cut Line', sans-serif";
const HEAD = "400 18px 'Cut Block', sans-serif";

const sized = new WeakMap<HTMLCanvasElement, [w: number, h: number]>();
/** Several charts about to be drawn: their sizes read in one go, for a size read after another was drawn lays the page out
 *  again. `alike`: they all have the size of the first. */
export function sizeCharts(cvs: Iterable<HTMLCanvasElement>, alike = false): void {
  let one: [number, number] | undefined;
  for (const cv of cvs) sized.set(cv, (one = (alike && one) || [cv.clientWidth, cv.clientHeight]));
}
function prep(cv: HTMLCanvasElement) {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const at = sized.get(cv);
  sized.delete(cv);
  const w = (at ? at[0] : cv.clientWidth) || Number(cv.getAttribute('width')) || 300;
  const h = (at ? at[1] : cv.clientHeight) || Number(cv.getAttribute('height')) || 120;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const c = cv.getContext('2d');
  if (!c) return null;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

/** Where a line has got to: a cut square on its corner. */
function diamond(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.moveTo(x - r, y);
  c.lineTo(x, y - r);
  c.lineTo(x + r, y);
  c.lineTo(x, y + r);
  c.fill();
}

/** "−6h", "−40m", "now" style relative label. */
export function relTime(dt: number): string {
  if (dt < 60) return 'now';
  if (dt < 3600) return `−${Math.round(dt / 60)}m`;
  if (dt < 86400 * 2) return `−${Math.round(dt / 3600)}h`;
  return `−${Math.round(dt / 86400)}d`;
}

function niceStep(span: number, ticks: number): number {
  const raw = span / Math.max(1, ticks);
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

/** Line (or bar) chart with labeled y axis, relative time x axis and a legend. */
/**
 * Whether a chart's reference-line label (at screen row `y`) goes under the line: on the side where fewer of the
 * series' points under the label (their screen rows `ys`) would cross it, above when tied, and never out of the plot
 * (`top`..`bottom`, where the time labels start).
 */
export function refLabelBelow(ys: number[], y: number, top: number, bottom: number): boolean {
  if (y - 13 < top) return true;
  if (y + 13 > bottom) return false;
  let above = 0;
  let below = 0;
  for (const py of ys) {
    if (py >= y - 14 && py <= y) above++;
    if (py >= y && py <= y + 14) below++;
  }
  return below < above;
}

export function lineChart(cv: HTMLCanvasElement, series: Series[], o: ChartOpts) {
  const P = prep(cv);
  if (!P) return;
  const { c, w, h } = P;
  const fmt = o.yFmt ?? ((v: number) => String(Math.round(v)));
  const n = o.times.length;
  c.font = FONT;
  if (n < 2) {
    c.fillStyle = TEXT;
    c.textAlign = 'center';
    c.fillText('Not enough history yet — check back soon.', w / 2, h / 2);
    return;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of series) for (const v of s.values) if (Number.isFinite(v)) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  if (o.ref) (lo = Math.min(lo, o.ref.v)), (hi = Math.max(hi, o.ref.v));
  if (o.zero || series.some((s) => s.bars)) lo = Math.min(0, lo);
  if (!Number.isFinite(lo)) (lo = 0), (hi = 1);
  if (hi - lo < 1e-9) (hi += 1), (lo = Math.max(0, lo - 1));
  const step = niceStep(hi - lo, 4);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  // left margin from widest label
  let lm = 0;
  for (let v = lo; v <= hi + step / 2; v += step) lm = Math.max(lm, c.measureText(fmt(v)).width);
  const L = Math.ceil(lm) + 8;
  const R = 8;
  const T = o.title || series.length > 1 ? 26 : 8;
  const B = 18;
  const pw = w - L - R;
  const ph = h - T - B;
  const t0 = o.times[0];
  const t1 = o.times[n - 1];
  const X = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * pw;
  /** Screen x of point `i`. */
  const XI = (i: number) => (o.even ? L + (i / (n - 1)) * pw : X(o.times[i]));
  const Y = (v: number) => T + ph - ((v - lo) / (hi - lo)) * ph;
  // grid + y labels
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  for (let v = lo; v <= hi + step / 2; v += step) {
    const y = Math.round(Y(v)) + 0.5;
    c.strokeStyle = GRID;
    c.beginPath();
    c.moveTo(L, y);
    c.lineTo(w - R, y);
    c.stroke();
    c.fillStyle = TEXT;
    c.fillText(fmt(v), L - 4, y);
  }
  // axes
  c.strokeStyle = AXIS;
  c.beginPath();
  c.moveTo(L + 0.5, T);
  c.lineTo(L + 0.5, T + ph + 0.5);
  c.lineTo(w - R, T + ph + 0.5);
  c.stroke();
  // x labels: start, middle, end
  c.textBaseline = 'top';
  c.fillStyle = TEXT;
  const xl = [0, Math.floor((n - 1) / 2), n - 1];
  xl.forEach((i, k) => {
    c.textAlign = k === 0 ? 'left' : k === 2 ? 'right' : 'center';
    c.fillText(relTime(o.now - o.times[i]), XI(i), T + ph + 3);
  });
  // reference line
  if (o.ref) {
    const y = Math.round(Y(o.ref.v)) + 0.5;
    c.setLineDash([3, 3]);
    c.strokeStyle = TEXT;
    c.beginPath();
    c.moveTo(L, y);
    c.lineTo(w - R, y);
    c.stroke();
    c.setLineDash([]);
    // the label sits on the side of the line the series does not cross under it (never over the time labels)
    const lw = c.measureText(o.ref.label).width + 4;
    const ys: number[] = [];
    for (const s of series) s.values.forEach((v, i) => Number.isFinite(v) && XI(i) >= w - R - lw && ys.push(Y(v)));
    const below = refLabelBelow(ys, y, T, T + ph);
    c.textAlign = 'right';
    c.textBaseline = below ? 'top' : 'bottom';
    c.fillText(o.ref.label, w - R, below ? y + 2 : y - 1);
  }
  // series
  const nb = series.filter((s) => s.bars).length;
  let bi = 0;
  const bw = Math.max(1, (pw / n) * 0.8);
  for (const s of series) {
    c.strokeStyle = c.fillStyle = s.color;
    if (s.bars) {
      const sub = bw / Math.max(1, nb);
      s.values.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        const x = XI(i) - bw / 2 + bi * sub;
        const y = Y(Math.max(lo, v));
        c.fillRect(Math.max(L + 1, x), y, Math.max(1, sub - (nb > 1 ? 0.5 : 0)), Y(Math.max(lo, 0)) - y);
      });
      bi++;
      continue;
    }
    c.lineWidth = 3;
    c.lineJoin = 'miter';
    c.miterLimit = 3;
    c.beginPath();
    let started = false;
    s.values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      if (!started) c.moveTo(XI(i), Y(v));
      else c.lineTo(XI(i), Y(v));
      started = true;
    });
    c.stroke();
    c.lineWidth = 1;
    const lv = s.values[s.values.length - 1];
    if (Number.isFinite(lv)) {
      diamond(c, XI(n - 1), Y(lv), 5);
    }
  }
  // title + legend
  c.textBaseline = 'top';
  c.textAlign = 'left';
  let lx = L;
  if (o.title) {
    c.fillStyle = '#eef0e2';
    c.font = HEAD;
    c.fillText(o.title, lx, 2);
    lx += c.measureText(o.title).width + 14;
    c.font = FONT;
  }
  if (series.length > 1)
    for (const s of series) {
      c.fillStyle = s.color;
      c.fillRect(lx, 6, 9, 9);
      c.fillStyle = TEXT;
      c.fillText(s.label, lx + 13, 4);
      lx += c.measureText(s.label).width + 26;
    }
}

/** Minimal sparkline (no axes): line + end dot, green if up over the window, red if down. */
export function sparkline(cv: HTMLCanvasElement, values: number[]) {
  const P = prep(cv);
  if (!P) return;
  const { c, w, h } = P;
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) {
    c.strokeStyle = GRID;
    c.beginPath();
    c.moveTo(2, h / 2 + 0.5);
    c.lineTo(w - 2, h / 2 + 0.5);
    c.stroke();
    return;
  }
  let lo = Math.min(...v);
  let hi = Math.max(...v);
  if (hi - lo < 1e-9) (hi += 0.5), (lo -= 0.5);
  const X = (i: number) => 2 + (i / (v.length - 1)) * (w - 6);
  const Y = (x: number) => 2 + (h - 4) - ((x - lo) / (hi - lo)) * (h - 4);
  const col = v[v.length - 1] > v[0] * 1.02 ? '#9ccb6a' : v[v.length - 1] < v[0] * 0.98 ? '#ff8f6d' : '#c9cbbd';
  c.strokeStyle = c.fillStyle = col;
  c.lineWidth = 2;
  c.beginPath();
  v.forEach((x, i) => (i ? c.lineTo(X(i), Y(x)) : c.moveTo(X(i), Y(x))));
  c.stroke();
  diamond(c, X(v.length - 1), Y(v[v.length - 1]), 3);
}
