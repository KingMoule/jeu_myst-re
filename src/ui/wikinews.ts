/**
 * The Marchbook's news, and what has been read (docs/design/wiki.md §3.4, §5). News is what is open now against a moment ago, worked out on the
 * player's own page, so solo and the realm do the same. What has been read is the reader's, not the character's: kept in the browser by name
 * (`hm.book.<name>`), never in the save. A storage that is missing or broken only means that it is forgotten.
 */
import { BOSSES, type SectionId } from '../data/wikidefs';
import type { Game } from '../game/game';
import { haulOf, type Haul } from '../game/spoils';
import { openArticles, type ArticleHead } from '../game/wiki';
import type { NewsStore } from './news';
import { headingOf, SECTIONS, type Opened } from './wiki';

/** Seconds between two looks, and between two toasts. */
export const NEWS_EVERY = 2;
export const TOAST_GAP = 20;
/** Sections the first page remembers as newly opened. */
export const NEWLY_KEPT = 8;

export interface NewsSource {
  reader(): string;
  heads(): readonly ArticleHead[];
  /** The tables of an article: its own and, of a beast, its elites' (null where there is none). */
  tables(a: ArticleHead): readonly (Haul | null)[];
}

export const newsSource = (g: Game): NewsSource => ({
  reader: () => g.p.name,
  heads: () => openArticles(g),
  tables: (a) => {
    if (a.kind === 'beast') return [haulOf(g.p, a.key), haulOf(g.p, `${a.key}*`)];
    const key = a.kind === 'boss' ? BOSSES.find((b) => b.key === a.key)?.record : a.kind === 'res' ? a.key : undefined;
    return key ? [haulOf(g.p, key)] : [];
  },
});

/** Where news goes: a toast that opens the book at `id`, and a last word's sound. */
export interface NewsOut {
  toast(text: string, id: string): void;
  sound(): void;
}

/** A section that has just opened. `rank`: a rank of the player's opened it, and has said so itself. */
export interface Opening extends Opened {
  head: ArticleHead;
  rank: boolean;
}

/** The written sections that open past `from`, up to where the article stands. A good's word is optional, and none is written: it is no news. */
const between = (a: ArticleHead, from: number) =>
  a.steps.flatMap((s) => {
    const what = s.what as SectionId;
    return SECTIONS.includes(what) && s.at > from && s.at <= a.have && !(a.kind === 'item' && what === 'tale') ? [{ what, at: s.at }] : [];
  });

/** What has opened since `before` (how far each open article was). */
export function diff(before: ReadonlyMap<string, number>, now: readonly ArticleHead[]): Opening[] {
  return now.flatMap((head) =>
    between(head, before.get(head.id) ?? 0).map(({ what, at }) => ({
      id: head.id,
      what,
      head,
      // (a beast's first page and its last word are its first and fourth ranks; every other rank stands in the steps)
      rank: (head.kind === 'beast' && (what === 'look' || what === 'truth')) || head.steps.some((s) => s.at === at && !SECTIONS.includes(s.what as SectionId)),
    })),
  );
}

/** How far an article was when it was last read: `have`, and the kills of its table and of its elites'. */
type Mark = [have: number, kills: number, elites: number];
const NONE: Mark = [0, 0, 0];

export class BookNews {
  private key: string;
  private marks = new Map<string, Mark>();
  private opened: Opened[] = [];
  /** The open articles at the last look, and how far each was then. */
  private heads = new Map<string, ArticleHead>();
  private before = new Map<string, number>();
  private looked = -Infinity;
  private said = -Infinity;
  private any = false;
  /** A page open at the start had been read before: this reader has had the book open (or came with their pages, long past being told of it). */
  readonly known: boolean;

  /** Made when the player's record is in: what is open now is no news, and with nothing remembered it has all been read. */
  constructor(
    private source: NewsSource,
    private store: NewsStore | null,
    private out: NewsOut,
  ) {
    this.key = `hm.book.${source.reader()}`;
    const remembered = this.load();
    const heads = source.heads();
    if (!remembered) for (const a of heads) this.marks.set(a.id, this.markOf(a));
    this.take(heads);
    this.known = heads.some((a) => this.marks.has(a.id));
    if (!remembered) this.save();
    this.any = this.anyFresh();
  }

  /** Looks again, at most every NEWS_EVERY (`now`: seconds on any clock that only goes on). Returns what has opened, for a redraw. */
  tick(now: number): readonly Opening[] {
    if (now - this.looked < NEWS_EVERY) return [];
    this.looked = now;
    const heads = this.source.heads();
    const news = diff(this.before, heads);
    this.take(heads);
    this.any = this.anyFresh();
    if (!news.length) return news;
    this.opened = [...news.map(({ id, what }) => ({ id, what })), ...this.opened].slice(0, NEWLY_KEPT);
    this.save();
    if (news.some((n) => n.what === 'truth' && !n.rank)) this.out.sound();
    const say = news.find((n) => !n.rank && n.head.kind !== 'item');
    if (say && now - this.said >= TOAST_GAP) {
      this.said = now;
      this.out.toast(`📖 ${say.head.name}: ${headingOf(say.head, say.what) || 'A new page'}`, say.id);
    }
    return news;
  }

  /** Is anything unread? (the side menu's dot: kept from the last look, so it may be asked every frame) */
  unread(): boolean {
    return this.any;
  }

  /** Has any article opened yet? (as of the last look) */
  begun(): boolean {
    return this.heads.size > 0;
  }

  // (the three below are a BookSource's, and may be handed over as they are)

  /** What of an article is new since it was last read: section ids, and ids of things in its tables. */
  fresh = (id: string): ReadonlySet<string> => {
    const out = new Set<string>();
    const a = this.heads.get(id);
    if (!a) return out;
    const [have, kills, elites] = this.marks.get(id) ?? NONE;
    for (const s of between(a, have)) out.add(s.what);
    this.source.tables(a).forEach((h, i) => {
      for (const f of h?.finds ?? []) if (f.first > (i ? elites : kills)) out.add(f.id);
    });
    return out;
  };

  /** The page of an article was left. */
  read = (id: string): void => {
    // (as it stands this moment, not at the last look; what news compares with is not touched)
    const a = this.source.heads().find((h) => h.id === id);
    if (!a) return;
    this.heads.set(id, a);
    this.marks.set(id, this.markOf(a));
    this.any = this.anyFresh();
    this.save();
  };

  /** The last sections opened, newest first. */
  newly = (): readonly Opened[] => this.opened;

  private markOf(a: ArticleHead): Mark {
    const [own, elites] = this.source.tables(a);
    return [a.have, own?.kills ?? 0, elites?.kills ?? 0];
  }

  private take(heads: readonly ArticleHead[]): void {
    this.heads.clear();
    this.before.clear();
    for (const a of heads) {
      this.heads.set(a.id, a);
      this.before.set(a.id, a.have);
      // (nothing goes backwards: a mark past the article is another character's of the same name)
      if ((this.marks.get(a.id)?.[0] ?? 0) > a.have) this.marks.delete(a.id);
    }
  }

  private anyFresh(): boolean {
    for (const id of this.heads.keys()) if (this.fresh(id).size) return true;
    return false;
  }

  /** False when there is nothing to go by. */
  private load(): boolean {
    try {
      const raw = JSON.parse(this.store?.getItem(this.key) ?? 'null') as { read?: unknown; newly?: unknown } | null;
      if (!raw?.read || typeof raw.read !== 'object') return false;
      for (const [id, m] of Object.entries(raw.read)) if (Array.isArray(m) && m.length === 3 && m.every(Number.isFinite)) this.marks.set(id, m as Mark);
      if (Array.isArray(raw.newly)) this.opened = (raw.newly as Opened[]).filter((n) => typeof n?.id === 'string' && SECTIONS.includes(n.what)).slice(0, NEWLY_KEPT);
      return true;
    } catch {
      return false;
    }
  }

  private save(): void {
    try {
      this.store?.setItem(this.key, JSON.stringify({ read: Object.fromEntries(this.marks), newly: this.opened }));
    } catch {
      /* storage refused: everything counts as read next time */
    }
  }
}
