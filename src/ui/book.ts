/**
 * The Marchbook's door (docs/design/wiki2.md §5, §6): all that the page holds of the book before it is opened. The window, what builds its
 * pages and its words come in a file of their own, asked for when the browser is idle after the start; the one import of it is here. Nothing
 * else in the page may import `ui/wiki.ts`, `game/wiki{known,kit,rows,pages,lists}.ts` or `data/wiki/*` but as types (tests/book.test.ts).
 */
import { RECIPE } from '../data/recipes';
import type { SkillId } from '../data/skills';
import type { Game } from '../game/game';
import type { Known } from '../game/wikiknown';
import type { BookSource, Marchbook } from './wiki';
import type { Stop } from './wiki/shell';
import type { BookNews } from './wikinews';
import type { What } from './wikiways';

type Kit = typeof import('./wiki');

/** What is known is worked out again at most this often for a tooltip or a menu, in ms. */
const AGAIN = 1000;
/** After the start, before the book is fetched where the browser cannot say when it is idle, in ms. */
const LATER = 4000;

export class BookDoor {
  /** The window itself, once it is here (scripts look into it). */
  book: Marchbook | null = null;
  private kit: Kit | null = null;
  private coming: Promise<void> | null = null;
  /** Asked to open while the book was still on its way. */
  private wanted: (() => void) | null = null;
  private now: Known | null = null;
  private stale = true;
  private asked = -Infinity;
  private told: { ups: unknown; k: Known; lines: { skill: SkillId; level: number; n: number }[] } | null = null;

  /** `more`: what the window can do in the game (BookSource). `failed`: the file did not come. */
  constructor(
    private g: Game,
    private news: BookNews,
    private more: Partial<BookSource>,
    private host: HTMLElement,
    private failed: () => void,
    private fetchKit: () => Promise<Kit> = () => import('./wiki'),
  ) {}

  /** Open, or about to be. */
  get isOpen(): boolean {
    return !!this.wanted || !!this.book?.isOpen;
  }
  get at(): string {
    return this.book?.at ?? '';
  }

  /** At a page, or at the main page; `missing`: say there that it has no page yet. */
  open(id = '', missing = false): void {
    this.go({ id }, missing);
  }
  go(to: Stop & { text?: string }, missing = false): void {
    this.when(() => {
      ((this.stale = true), (this.asked = -Infinity)); // (by this very moment)
      this.book!.go(to, missing);
    });
  }
  /** At the page of a thing; at the main page, which says so, when it has none. */
  seek(what: What): void {
    this.when(() => {
      const to = this.find(what, true);
      this.go(to ?? { id: '' }, !to);
    });
  }
  close(): void {
    this.wanted = null;
    this.book?.close();
  }
  /** What the open book counts has moved. */
  render(): void {
    this.book?.render();
  }
  /** Something it goes by has changed: known is worked out again when it is next asked for. */
  touch(): void {
    this.stale = true;
  }

  /** Where the page of a thing is: null for none, undefined while the book is not here yet. `sure`: by this very moment. */
  find(what: What, sure = false): Stop | null | undefined {
    if (!this.kit) return (this.fetch().catch(() => {}), undefined);
    if (sure) this.asked = -Infinity;
    const k = this.known();
    if (what.id !== undefined) return k.entries.has(what.id) ? { id: what.id, row: what.row } : null;
    const r = what.recipe ? RECIPE[what.recipe] : undefined;
    if (r) {
      const id = this.kit.pageOf(k, { mat: r.outMat?.id, gear: r.outGear?.base }) ?? this.kit.pageOf(k, { station: r.station });
      return id ? { id, row: r.id } : null;
    }
    const id = this.kit.pageOf(k, what);
    return id ? { id } : null;
  }

  /** Fetches the book while the browser has nothing better to do, so that the first L is at once. */
  preload(): void {
    const get = () => void this.fetch().catch(() => {});
    if (typeof requestIdleCallback === 'function') requestIdleCallback(get, { timeout: LATER * 3 });
    else setTimeout(get, LATER);
  }

  private when(then: () => void): void {
    if (this.book) return then();
    this.wanted = then;
    this.fetch().then(
      () => {
        const go = this.wanted;
        this.wanted = null;
        go?.();
      },
      () => {
        if (this.wanted) this.failed();
        this.wanted = null;
      },
    );
  }
  private fetch(): Promise<void> {
    return (this.coming ??= this.fetchKit().then(
      (kit) => {
        this.kit = kit;
        const { news } = this;
        this.book = new kit.Marchbook(
          kit.bookOf(this.g, { known: () => this.known(), fresh: news.fresh, read: news.read, last: news.last, newly: news.newly, brought: () => this.brought(), ...this.more }),
          this.host,
        );
      },
      (e) => {
        this.coming = null; // (asked for again the next time)
        throw e;
      },
    ));
  }

  /** The same one as long as nothing it goes by has changed. What it shows is kept with the reading marks: it never goes dark. */
  private known(): Known {
    const t = performance.now();
    if (this.now && (!this.stale || t - this.asked < AGAIN)) return this.now;
    this.stale = false;
    this.asked = t;
    const k = (this.now = this.kit!.known(this.g, this.news.seen));
    this.news.note(k.listed.filter((e) => e.door === 'shown' && (e.kind === 'item' || e.kind === 'gear' || e.kind === 'res')).map((e) => e.id));
    return k;
  }

  /** Someone spoken with, a counter stood at (`person.smith`, `shop.counter`): they have a page from then on. */
  met(id: string): void {
    this.news.note([id]);
    this.stale = true;
  }

  private brought() {
    const { ups } = this.news;
    const k = this.known();
    if (this.told?.ups !== ups || this.told.k !== k) this.told = { ups, k, lines: this.kit!.levelNews(this.g, ups, k).map((l) => ({ skill: l.skill, level: l.level, n: l.entries.length })) };
    return this.told.lines;
  }
}
