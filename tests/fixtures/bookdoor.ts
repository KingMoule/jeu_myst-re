import type { Game } from '../../src/game/game';
import { BookDoor } from '../../src/ui/book';
import type { NewsStore } from '../../src/ui/news';
import { BookNews, newsSource } from '../../src/ui/wikinews';
import * as kit from '../../src/ui/wiki';

/** The Marchbook's door with the real book behind it but for its window, which only notes where it was sent. */
export class Window {
  isOpen = false;
  at = '';
  sent: string[] = [];
  go({ id, row }: { id: string; row?: string }, missing = false) {
    this.isOpen = true;
    this.at = id;
    this.sent.push(`${id || 'main'}${row ? ` ${row}` : ''}${missing ? ' missing' : ''}`);
  }
  close() {
    this.isOpen = false;
  }
  render() {}
}

export function memory(at: Record<string, string> = {}): NewsStore & { at: Record<string, string> } {
  return { at, getItem: (k) => at[k] ?? null, setItem: (k, v) => void (at[k] = v) };
}

/** `fail`: this many fetches do not come through. */
export function doorOf(g: Game, o: { store?: NewsStore; fail?: number } = {}) {
  const window = new Window();
  const news = new BookNews(newsSource(g), o.store ?? memory(), { toast: () => {}, sound: () => {} });
  const n = { fetched: 0, failed: 0 };
  let fail = o.fail ?? 0;
  const door = new BookDoor(g, news, {}, null as never, () => void n.failed++, async () => {
    n.fetched++;
    if (fail-- > 0) throw new Error('offline');
    return { ...kit, Marchbook: class { constructor() { return window; } } } as never;
  });
  return { door, news, window, n };
}
/** What has been asked for is here. */
export const settled = () => new Promise<void>((r) => setTimeout(r, 0));

/** A door with the book in. */
export async function openDoor(g: Game, store?: NewsStore) {
  const d = doorOf(g, { store });
  d.door.find({});
  await settled();
  return d;
}
