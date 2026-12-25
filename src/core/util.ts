export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Runs a generator's steps to the end at once, for its result. */
export function toEnd<R>(it: Generator<unknown, R>): R {
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/**
 * `Math.hypot(ax - bx, ay - by)` to the last bit, as V8 works it out for two numbers (scaled by the greater one), without
 * the call into the engine: the dice of a whole realm hang on it (tests/dist.test.ts compares the two).
 */
export const dist = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  const far = dx > dy ? dx : dy;
  if (far === 0) return dx + dy;
  const q = (dx > dy ? dy : dx) / far;
  // (infinite or not a number: the engine's own answer)
  return q === q ? far * Math.sqrt(q * q + 1) : Math.hypot(dx, dy);
};

export function fmtNum(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return Math.round(n).toLocaleString('en-US');
}

/** A sum of gold: every digit below a million ("26,012g"), then short with its unit in full ("1.25M gold"): "26.0Kg" read as a weight. */
export function fmtGold(n: number): string {
  return Math.abs(n) < 999_999.5 ? Math.round(n).toLocaleString('en-US') + 'g' : fmtNum(n) + ' gold';
}

export function fmtDuration(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

let uid = Date.now() % 100000;
/** Where item ids are counted: the realm's state (`GameState.idSeq`), bound by `newGame` and the Game. */
let idSrc: { idSeq?: number } | null = null;
export function bindIds(src: { idSeq?: number } | null) {
  const prev = idSrc;
  idSrc = src;
  return prev;
}
/**
 * A new item id. In a realm it is `<prefix>_<seq>` from the realm's own counter, so same-seed realms are identical;
 * older ids (wall clock + Math.random, no `_`) can never collide with these. Unbound, the old scheme is used.
 */
export const newId = (prefix = 'i') => {
  if (idSrc) {
    const n = Number.isInteger(idSrc.idSeq) && idSrc.idSeq! >= 1 ? idSrc.idSeq! : 1;
    idSrc.idSeq = n + 1;
    return `${prefix}_${n.toString(36)}`;
  }
  return `${prefix}${(uid++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
};
/** The next free sequence number for `<prefix>_<seq>` ids found anywhere in `root` (repairs a lost counter). */
export function nextIdSeq(root: unknown, start = 1): number {
  let next = Number.isInteger(start) && start >= 1 ? start : 1;
  const seen = new Set<unknown>();
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    const o = v as Record<string, unknown>;
    if (typeof o.uid === 'string') {
      const m = /^[a-z]*_([0-9a-z]+)$/.exec(o.uid);
      if (m) next = Math.max(next, parseInt(m[1], 36) + 1);
    }
    for (const k in o) walk(o[k]);
  };
  walk(root);
  return next;
}
