/**
 * The Marchbook's news, and what has been read (docs/design/wiki.md §3.4, §5). News is what is open now against a moment ago, worked out on the
 * player's own page, so solo and the realm do the same. What has been read is the reader's, not the character's: kept in the browser by name
 * and by world (`hm.book.<name>`, in a shared realm `hm.book.<name>@<its seed>`), never in the save. A storage that is missing or broken only means that it is forgotten.
 */
import { SKILLS, type SkillId } from '../data/skills';
import { BOSSES, headingOf, SECTIONS, type Opened, type SectionId } from '../data/wikidefs';
import type { Item } from '../data/items';
import type { Game } from '../game/game';
import { haulOf, type Haul } from '../game/spoils';
import { openArticles, type ArticleHead } from '../game/wiki';
import type { NewsStore } from './news';

/** Seconds between two looks, and between two toasts. */
export const NEWS_EVERY = 2;
export const TOAST_GAP = 20;
/** Sections the first page remembers as newly opened. */
export const NEWLY_KEPT = 8;

const TRADES: readonly SkillId[] = SKILLS.map((s) => s.id);

/** A trade's levels reached between two looks: to `level`, from the one told of before. */
export type Up = readonly [skill: SkillId, level: number, from: number];

export interface NewsSource {
  reader(): string;
  /** The shared realm they are in; '' or none alone. */
  world?(): string;
  heads(): readonly ArticleHead[];
  /** The tables of an article: its own and, of a beast, its elites' (null where there is none). */
  tables(a: ArticleHead): readonly (Haul | null)[];
  /** The pages of what the player has on them or in the vault. */
  held?(): readonly string[];
  /** How many of each of those, wherever they lie: more than a look ago, and they have come by one. */
  holds?(): ReadonlyMap<string, number>;
  /** Every trade's level. */
  levels?(): Readonly<Partial<Record<SkillId, number>>>;
}

/** A piece's pages: its base's, and its own when it has a name (a set's with the piece). */
const gearIds = (it: Item): string[] => [`gear.${it.base}`, ...(it.uniqueId ? [`unique.${it.uniqueId}`] : it.setId ? [`set.${it.setId}.${it.base}`] : [])];

export const newsSource = (g: Game): NewsSource => ({
  reader: () => g.p.name,
  world: () => (g.chunked ? `@${g.world.seed}` : ''),
  heads: () => openArticles(g),
  tables: (a) => {
    if (a.kind === 'beast') return [haulOf(g.p, a.key), haulOf(g.p, `${a.key}*`)];
    const key = a.kind === 'boss' ? BOSSES.find((b) => b.key === a.key)?.record : a.kind === 'res' ? a.key : undefined;
    return key ? [haulOf(g.p, key)] : [];
  },
  held: () => [
    ...[...g.p.inv, ...g.p.stash].flatMap((e) => (!e ? [] : e.kind === 'mat' ? `item.${e.id}` : gearIds(e.item))),
    ...Object.values(g.p.equip).flatMap((it) => (it ? gearIds(it) : [])),
  ],
  holds: () => {
    const out = new Map<string, number>();
    const add = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n);
    // (worn, in the bags or put away: what only changes its place is not come by)
    for (const e of [...g.p.stash, ...g.p.inv]) if (e) add(e.kind === 'mat' ? `item.${e.id}` : gearIds(e.item).at(-1)!, e.kind === 'mat' ? e.qty : 1);
    for (const it of Object.values(g.p.equip)) if (it) add(gearIds(it).at(-1)!, 1);
    return out;
  },
  levels: () => Object.fromEntries(TRADES.map((s) => [s, g.level(s)])),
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

/** The last page read, or the thing last come by. */
export type Last = readonly [id: string, why: 'read' | 'got'];

export class BookNews {
  private key: string;
  private marks = new Map<string, Mark>();
  private opened: Opened[] = [];
  /** The pages of things shown once (docs/design/wiki2.md §3.1): what is sold or eaten keeps its page. */
  private shown = new Set<string>();
  private levels: Partial<Record<SkillId, number>> | null = null;
  private risen: readonly Up[] = [];
  /** The open articles at the last look, and how far each was then. */
  private heads = new Map<string, ArticleHead>();
  private before = new Map<string, number>();
  private looked = -Infinity;
  private said = -Infinity;
  private any = false;
  /** What they had of each thing at the last look. */
  private had: ReadonlyMap<string, number> | null = null;
  private lately: readonly Last[] = [];
  /** A page open at the start had been read before: this reader has had the book open (or came with their pages, long past being told of it). */
  readonly known: boolean;

  /** Made when the player's record is in: what is open now is no news, and with nothing remembered it has all been read. */
  constructor(
    private source: NewsSource,
    private store: NewsStore | null,
    private out: NewsOut,
  ) {
    const old = `hm.book.${source.reader()}`;
    this.key = old + (source.world?.() ?? '');
    // (what was read before the worlds were told apart still is)
    const own = this.load(this.key), remembered = own || this.load(old);
    const heads = source.heads();
    if (!remembered) for (const a of heads) this.marks.set(a.id, this.markOf(a));
    this.take(heads);
    this.known = heads.some((a) => this.marks.has(a.id));
    const more = this.climb();
    if (this.add(source.held?.() ?? []) || more || !own) this.save();
    this.any = this.anyFresh();
    this.had = source.holds?.() ?? null;
  }

  /** Looks again, at most every NEWS_EVERY (`now`: seconds on any clock that only goes on). Returns what has opened, for a redraw. */
  tick(now: number): readonly Opening[] {
    if (now - this.looked < NEWS_EVERY) return [];
    this.looked = now;
    const heads = this.source.heads();
    const news = diff(this.before, heads);
    this.take(heads);
    this.any = this.anyFresh();
    const more = this.climb();
    const got = this.cameBy();
    if (this.add(this.source.held?.() ?? []) || more || got) this.save();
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

  /** Page ids of things shown once, for `known` (game/wikiknown.ts). */
  get seen(): readonly string[] {
    return (this.list ??= [...this.shown]);
  }
  private list: readonly string[] | null = null;
  /** These have been shown. */
  note(ids: readonly string[]): void {
    if (this.add(ids)) this.save();
  }
  /** The levels reached, newest first; the same list until there is another. */
  get ups(): readonly Up[] {
    return this.risen;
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

  /** A page was left. */
  read = (id: string): void => {
    this.lastly(id, 'read');
    // (as it stands this moment, not at the last look; what news compares with is not touched)
    const a = this.source.heads().find((h) => h.id === id);
    if (!a) return this.save();
    this.heads.set(id, a);
    this.marks.set(id, this.markOf(a));
    this.any = this.anyFresh();
    this.save();
  };

  /** The last page read and the thing last come by, the newest first. */
  last = (): readonly Last[] => this.lately;
  private lastly(id: string, why: Last[1]): void {
    this.lately = [[id, why], ...this.lately.filter((l) => l[1] !== why && l[0] !== id)];
  }
  /** Of several things at once, one they had none of before; true when there was any. */
  private cameBy(): boolean {
    const now = this.source.holds?.(), had = this.had;
    if (!now) return false;
    this.had = now;
    if (!had) return false;
    let id = '';
    for (const [k, n] of now) if (n > (had.get(k) ?? 0) && (!id || !had.has(k) || had.has(id))) id = k;
    if (!id || this.lately[0]?.[0] === id) return false;
    this.lastly(id, 'got');
    return true;
  }

  /** The last sections opened, newest first. */
  newly = (): readonly Opened[] => this.opened;

  private markOf(a: ArticleHead): Mark {
    const [own, elites] = this.source.tables(a);
    return [a.have, own?.kills ?? 0, elites?.kills ?? 0];
  }

  private add(ids: readonly string[]): boolean {
    const had = this.shown.size;
    for (const id of ids) this.shown.add(id);
    if (this.shown.size === had) return false;
    this.list = null;
    return true;
  }
  /** Compares the trades' levels with those told of before; true when they moved. */
  private climb(): boolean {
    const now = this.source.levels?.();
    if (!now) return false;
    const had = this.levels;
    const trades = (Object.keys(now) as SkillId[]).filter((s) => now[s] !== had?.[s]);
    if (!trades.length) return false;
    // (no level goes down: these were another character's of the same name)
    if (trades.some((s) => now[s]! < (had?.[s] ?? 0))) this.forget();
    else if (had) this.risen = [...trades.filter((s) => had[s] !== undefined).map((s): Up => [s, now[s]!, had[s]!]), ...this.risen].slice(0, NEWLY_KEPT);
    this.levels = { ...now };
    return true;
  }
  /** What another character of this name was shown is not this one's. */
  private forget(): void {
    this.shown.clear();
    this.list = null;
    this.risen = [];
    this.lately = [];
  }

  private take(heads: readonly ArticleHead[]): void {
    this.heads.clear();
    this.before.clear();
    for (const a of heads) {
      this.heads.set(a.id, a);
      this.before.set(a.id, a.have);
      // (nothing goes backwards: a mark past the article is another character's of the same name)
      if ((this.marks.get(a.id)?.[0] ?? 0) > a.have) (this.marks.delete(a.id), this.forget());
    }
  }

  private anyFresh(): boolean {
    for (const id of this.heads.keys()) if (this.fresh(id).size) return true;
    return false;
  }

  /** False when there is nothing to go by. */
  private load(key: string): boolean {
    try {
      const raw = JSON.parse(this.store?.getItem(key) ?? 'null') as { read?: unknown; newly?: unknown; seen?: unknown; levels?: unknown; ups?: unknown; last?: unknown } | null;
      if (!raw?.read || typeof raw.read !== 'object') return false;
      for (const [id, m] of Object.entries(raw.read)) if (Array.isArray(m) && m.length === 3 && m.every(Number.isFinite)) this.marks.set(id, m as Mark);
      if (Array.isArray(raw.newly)) this.opened = (raw.newly as Opened[]).filter((n) => typeof n?.id === 'string' && SECTIONS.includes(n.what)).slice(0, NEWLY_KEPT);
      if (Array.isArray(raw.seen)) for (const id of raw.seen) if (typeof id === 'string') this.shown.add(id);
      if (raw.levels && typeof raw.levels === 'object') this.levels = Object.fromEntries(Object.entries(raw.levels).filter(([s, n]) => (TRADES as readonly string[]).includes(s) && Number.isFinite(n)));
      if (Array.isArray(raw.ups)) this.risen = (raw.ups as Up[]).filter((u) => Array.isArray(u) && (TRADES as readonly unknown[]).includes(u[0]) && Number.isFinite(u[1]) && Number.isFinite(u[2])).slice(0, NEWLY_KEPT);
      if (Array.isArray(raw.last)) this.lately = (raw.last as Last[]).filter((l) => Array.isArray(l) && typeof l[0] === 'string' && (l[1] === 'read' || l[1] === 'got')).slice(0, 2);
      return true;
    } catch {
      return false;
    }
  }

  private save(): void {
    try {
      this.store?.setItem(this.key, JSON.stringify({ read: Object.fromEntries(this.marks), newly: this.opened, seen: this.seen, levels: this.levels ?? undefined, ups: this.risen, last: this.lately }));
    } catch {
      /* storage refused: everything counts as read next time */
    }
  }
}
