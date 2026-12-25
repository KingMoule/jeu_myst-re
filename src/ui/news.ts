// "While you were away": after an update, a returning player reads the teaser notes of the releases since the
// version this browser last saw (data and tone rules: src/data/news.ts). The seen version lives in its own small
// local-storage key, apart from the save (so it works the same with saves kept on the home server).
import { NEWS, type NewsEntry } from '../data/news';
import { escapeHtml } from '../core/util';
import { winHead } from './kit/kit';

export const NEWS_KEY = 'hollowmarch.newsSeen';
/** Lines shown on arrival; older ones are summed up as "+N earlier changes". */
export const NEWS_SHOW_MAX = 3;
/** Lines of "What's new", which a player opened to read more. */
export const NEWS_LATEST_MAX = 6;

/** Compare two 'x.y.z' versions (a leading 'v' is fine): negative if a < b, 0 if equal, positive if a > b. */
export function cmpVersion(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.');
  const pb = b.replace(/^v/, '').split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (parseInt(pa[i] ?? '0', 10) || 0) - (parseInt(pb[i] ?? '0', 10) || 0);
    if (d) return d;
  }
  return 0;
}

/** An entry's version; the unreleased top entry ('vNEXT') belongs to the running build. */
const entryVersion = (e: NewsEntry, current: string) => (e.v === 'vNEXT' ? current : e.v);

export interface NewsPick {
  /** Newest first, each line once. */
  lines: string[];
  /** Lines left out past the cap. */
  more: number;
}

function pick(entries: NewsEntry[], max: number): NewsPick {
  const all = [...new Set(entries.flatMap((e) => e.lines))];
  return { lines: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** The notes of the releases after `seen` (excluded) up to `current` (included). */
export function newsSince(seen: string, current: string, news: NewsEntry[] = NEWS, max = NEWS_SHOW_MAX): NewsPick {
  return pick(
    news.filter((e) => cmpVersion(entryVersion(e, current), seen) > 0 && cmpVersion(entryVersion(e, current), current) <= 0),
    max,
  );
}

/** The newest notes up to `current`, for "What's new" (nothing summed up: it is the recent past, not a debt). */
export function latestNews(current: string, news: NewsEntry[] = NEWS, max = NEWS_LATEST_MAX): string[] {
  return pick(
    news.filter((e) => cmpVersion(entryVersion(e, current), current) <= 0),
    max,
  ).lines;
}

/** The small part of `Storage` this needs (a fake in tests). */
export interface NewsStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** Record that the notes up to `current` were read. */
export function markNewsSeen(store: NewsStore | null, current: string) {
  try {
    store?.setItem(NEWS_KEY, current);
  } catch {
    /* storage refused: the notes simply show again next time */
  }
}

/**
 * The notes to show on load, or null. A brand-new character sees nothing (their version is recorded at once); a
 * browser that never stored the key falls back to the version the save last ran (`lastVersion`), so players who
 * were already here get the notes since their last visit. Nothing new: the version is recorded, null.
 */
export function pendingNews(store: NewsStore | null, current: string, lastVersion: string | undefined, fresh: boolean, news: NewsEntry[] = NEWS): NewsPick | null {
  let seen: string | null = null;
  try {
    seen = store?.getItem(NEWS_KEY) ?? null;
  } catch {
    /* no storage: fall back to the save */
  }
  seen ??= lastVersion ?? null;
  if (fresh || !seen) {
    markNewsSeen(store, current);
    return null;
  }
  if (cmpVersion(seen, current) >= 0) return null;
  const p = newsSince(seen, current, news);
  if (p.lines.length) {
    // keep the old version in the key until the panel is closed: a tab shut with the panel open shows it again
    markNewsSeen(store, seen);
    return p;
  }
  markNewsSeen(store, current);
  return null;
}

/** Local storage, or null where the browser refuses it. */
export function newsStore(): NewsStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

type Modal = (html: string, bind?: (el: HTMLElement, close: () => void) => void, onClose?: () => void) => () => void;

/**
 * The panel. `title` and `sub` change between the arrival after an update and "What's new" from the Settings;
 * `onClose` runs however it closes (its button, Esc, or anything that closes every window).
 */
export function newsPanel(modal: Modal, o: { title: string; sub: string; lines: string[]; more?: number; version: string; button: string; onClose?: () => void }) {
  modal(
    `${winHead({ title: escapeHtml(o.title), sub: escapeHtml(o.sub) })}
    <ul class="news-list">${o.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
    ${o.more ? `<p class="news-more">+${o.more} earlier change${o.more > 1 ? 's' : ''}</p>` : ''}
    <div class="row pl-foot"><span class="pl-ver">Version ${escapeHtml(o.version)}</span><span class="spacer"></span><button class="primary" data-ok>${escapeHtml(o.button)}</button></div>`,
    (m, close) => {
      m.classList.add('news');
      (m.querySelector('[data-ok]') as HTMLElement).onclick = close;
      m.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    },
    o.onClose,
  );
}

/** The notes on arrival after an update; closing them (any way) records the version. */
export function arrivalNews(modal: Modal, pick: NewsPick, store: NewsStore | null, version: string) {
  newsPanel(modal, { title: 'While you were away', sub: 'the realm changed', lines: pick.lines, more: pick.more, version, button: 'Onward', onClose: () => markNewsSeen(store, version) });
}
