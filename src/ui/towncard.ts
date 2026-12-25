// The town's reading cards (docs/design/town/ui.md §6): the words cut, painted and chalked about Brindlehollow, and the page
// of names the residents' quests leave behind. A realm's page loads this module by itself after the start (main.ts); the
// solo game never does. The first half is a pure model with its html (tested), `TownCard` the panel, which stands where a
// resident's card does. The words and the places: src/data/towncards.ts.
import { escapeHtml } from '../core/util';
import { CARD_IDS, TOWN_CARDS, type CardId, type CardLine, type CardSpot, type TownCardDef } from '../data/towncards';
import { homeLine } from '../data/townhomes';
import { TOWNSFOLK_HUB } from '../data/townsfolk';
import type { TownPlan, XY } from '../data/towns/types';
import type { Game } from '../game/game';
import { residentsTown, townWire } from '../game/townkit';
import { setTownReads, type ReadHit, type TownReads } from '../game/townpick';
import type { PlannedTown } from '../game/worldlike';
import { townAt } from './fingerpost';
import type { UI } from './ui';
import { onLeaf } from './leafcard';
import './leafcard.css';
import './towncard.css';
import { signs } from './kit/signs';
import { winHead } from './kit/kit';
import { nameMenu } from './kit/menus';

/** Standing still this long (seconds) this near a thing (tiles, from its box), its word shows. */
export const NEAR_STILL = 0.6;
export const NEAR_R = 1.6;
/** The card closes this many tiles farther from its thing than where it was opened, and never within FAR_LEAST of it. */
export const FAR_MORE = 4;
export const FAR_LEAST = 9;
/** Names a names page lists (townthanks.ts keeps as many). */
const PAGE_NAMES = 8;

// ------------------------------------------------------------------------------------------------ the model
/** What is true now, for the slots and the names page. */
export interface CardLive {
  /** The lamps in Wynna's care: the plan's, less the green one. */
  lamps: number;
  /** Who gave to the pot today (`townWire(g).pot[1]`). */
  pot: readonly string[];
  /** By quest: how many did it, and the last names, newest first (`townWire(g).thanks`). */
  thanks: ReadonlyMap<string, { n: number; names: readonly string[] }>;
  /** The player's own name: theirs is in gold on a names page. */
  me: string;
}
export type PageKey = 'front' | 'back' | 'names';
export interface CardPage {
  key: PageKey;
  /** Slots filled. The names page: its head alone. */
  lines: CardLine[];
  /** The stone's, or a names page's. */
  names?: readonly string[];
  /** Names page: how many more than `names` have done it (0: none). */
  more?: number;
}

/** The live part of a game: from `townWire(g)`, the residents' town's plan and `g.p.name`. */
export function liveOf(g: Game): CardLive {
  const wire = townWire(g);
  const lamps = residentsTown(g)?.plan.lamps.length;
  return {
    // (the last of the plan's burns green, and is not hers)
    lamps: lamps ? lamps - 1 : 0,
    pot: wire.pot[1],
    thanks: new Map(wire.thanks?.map(([quest, n, names]) => [quest, { n, names }])),
    me: g.p.name,
  };
}

/**
 * A card's pages, in order: its sides (front, back), then `names` when its quest has a name or more in `live.thanks`.
 * `{lamps}` and `{names}` (joined with ", ") are filled in; the pot slate with nobody on it reads `IN THE POT TODAY:` /
 * `a spoon.` Nothing to read: [].
 */
export function cardPages(id: CardId, live: CardLive): CardPage[] {
  const { sides, thanks } = TOWN_CARDS[id];
  // (the pot slate with nobody on it)
  const empty = id === 'pot_slate' && !live.pot.length;
  const fill = (text: string) => text.replace('{lamps}', () => `${live.lamps}`).replace('{names}', () => live.pot.join(', '));
  const pages: CardPage[] = sides.map((side, i) => {
    const lines = empty ? ['IN THE POT TODAY:', 'a spoon.'] : side.lines.map((l) => (typeof l === 'string' ? fill(l) : { seen: fill(l.seen) }));
    const key: PageKey = i ? 'back' : 'front';
    return side.names ? { key, lines, names: side.names } : { key, lines };
  });
  const done = thanks && live.thanks.get(thanks.quest);
  if (done && done.names.length) {
    const names = done.names.slice(0, PAGE_NAMES);
    pages.push({ key: 'names', lines: [thanks.head], names, more: Math.max(0, done.n - names.length) });
  }
  return pages;
}

/**
 * The button that leads to a page, from another one. back: the def's `more`. names: `Read the names`. front: `Turn it back`
 * where `more` is `Turn it over`, else `Step back`.
 */
export function pageLabel(id: CardId, to: PageKey): string {
  const { more } = TOWN_CARDS[id];
  if (to === 'names') return 'Read the names';
  if (to === 'back') return more ?? '';
  return more === 'Turn it over' ? 'Turn it back' : 'Step back';
}

/**
 * The page shown, for `.tc-page`: a cut line `<p class="tc-cut">`, a seen one `<p class="tc-seen">`, names in
 * `<ul class="tc-names">` after the first line, one `<li>` each (the player's own `class="gold"`), then `And {more} before
 * them.` as a seen line when `more` is over 0. On a front that is the only page and has no lines: ''. Everything escaped.
 */
export function pageHtml(page: CardPage, me: string): string {
  const lines = page.lines.map((l) => (typeof l === 'string' ? `<p class="tc-cut">${escapeHtml(l)}</p>` : `<p class="tc-seen">${escapeHtml(l.seen)}</p>`));
  if (page.names?.length) {
    const names = page.names.map((n) => `<li${n === me ? ' class="gold"' : ''}>${escapeHtml(n)}</li>`).join('');
    lines.splice(1, 0, `<ul class="tc-names${page.names.length < 3 ? ' few' : ''}">${names}</ul>`);
  }
  if (page.more && page.more > 0) lines.push(`<p class="tc-seen">And ${page.more} before them.</p>`);
  return lines.join('');
}

/** The page at `at`; the first when there is none such. */
const pageAt = (pages: readonly CardPage[], at: PageKey): CardPage | undefined => pages.find((p) => p.key === at) ?? pages[0];

/** What the foot holds beside the page shown. */
function footHtml(id: CardId, pages: readonly CardPage[], at: PageKey | undefined, home: string): string {
  const buttons = pages.map((p) => (p.key === at ? '' : `<button data-page="${p.key}">${escapeHtml(pageLabel(id, p.key))}</button>`)).join('');
  return buttons + (home && `<div class="tc-home">${escapeHtml(home)}</div>`);
}

/**
 * The whole card: `h2.title` with the title, `span.sub` the place, `button.x[data-close]` (aria-label Close), as `cardHtml` of
 * townsfolk.ts; `<div class="tc-page" aria-live="polite">`; `<div class="tc-foot row">` with one `button[data-page="key"]` for
 * every page but the one shown, in the pages' order; `home` (what a click on that house says) last, `<div class="tc-home">`.
 */
export function townCardHtml(id: CardId, pages: readonly CardPage[], at: PageKey, me: string, home = ''): string {
  const { title, place } = TOWN_CARDS[id];
  const page = pageAt(pages, at);
  return `${winHead({ title: escapeHtml(title), sub: escapeHtml(place) })}
    <div class="cut-scroll"><div class="tc-page" aria-live="polite">${page ? pageHtml(page, me) : ''}</div><div class="tc-foot row">${footHtml(id, pages, page?.key, home)}</div></div>`;
}

/** x0, y0, x1, y1, in tiles from the hub's middle (a tile's corner): where a click is on the thing. */
export type Box = readonly [number, number, number, number];
/**
 * The box of a spot. prop: its rect, `up` rows higher. lamp: its tile, 1.5 higher. gate with a sign: 0.6 either side of
 * `sign`, from 1.9 above it to 0.4 above it (the board alone: people walk under). gate alone (`at`, `width`):
 * x from at - 1 to at + 1, y from half its width and 0.5 above `at` to half its width and 1 below (the arch steps inwards). plot with `up`: its rect, `up` rows higher. spot: 0.6 round it. Null for `door`, for a plot without `up`
 * (townpick's homes know the house and its roof) and for ids the plan does not have.
 */
export function boxOf(plan: TownPlan, at: CardSpot): Box | null {
  if ('door' in at) return null;
  if ('prop' in at) {
    const p = plan.props.find((q) => q.id === at.prop);
    if (!p) return null;
    const [x, y, w, h] = p.rect;
    return [x, y - at.up, x + w, y + h];
  }
  if ('gate' in at) {
    const gate = plan.gates.find((q) => q.id === at.gate);
    if (!gate) return null;
    if (at.sign) {
      const [x, y] = at.sign;
      return [x - 0.6, y - 1.9, x + 0.6, y - 0.4];
    }
    const [x, y] = gate.at;
    return [x - 1, y - gate.width / 2 - 0.5, x + 1, y + gate.width / 2 + 1];
  }
  if ('lamp' in at) {
    const lamp = plan.lamps[at.lamp];
    return lamp ? [lamp[0], lamp[1] - 1.5, lamp[0] + 1, lamp[1] + 1] : null;
  }
  if ('plot' in at) {
    const p = at.up === undefined ? undefined : plan.plots.find((q) => q.id === at.plot);
    if (!p) return null;
    const [x, y, w, h] = p.rect;
    return [x, y - at.up!, x + w, y + h];
  }
  const [x, y] = at.spot;
  return [x - 0.6, y - 0.6, x + 0.6, y + 0.6];
}

/** Each card's box in a plan, in CARD_IDS' order: made once, the hover asks on every pointer move. */
const boxes = new WeakMap<TownPlan, readonly (Box | null)[]>();
function boxesOf(plan: TownPlan): readonly (Box | null)[] {
  let known = boxes.get(plan);
  if (!known) boxes.set(plan, (known = CARD_IDS.map((id) => TOWN_CARDS[id].at && boxOf(plan, TOWN_CARDS[id].at!))));
  return known;
}

/** The tile of a house's door, or of a service's. T1b: the runestone's `plot` is a prop, so its stand is its door. */
function doorTile(plan: TownPlan, id: string): Box | null {
  const at: XY | null | undefined = plan.plots.find((p) => p.id === id)?.door ?? plan.props.find((p) => p.id === id)?.stand;
  return at ? [at[0], at[1], at[0] + 1, at[1] + 1] : null;
}

/** How far a point is from a box: 0 inside it. */
const away = (x: number, y: number, [x0, y0, x1, y1]: Box): number => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));

/** Has a card a page now: its sides, or a name on its quest (`named`: that quest's). */
const readable = (def: TownCardDef, named: (quest: string) => boolean): boolean => def.sides.length > 0 || (!!def.thanks && named(def.thanks.quest));

/** Is the card closed by walking off? `opened`, `now`: the player's distance to the thing (box middle, or the plot's door). */
export function walkedOff(opened: number, now: number): boolean {
  return now > Math.max(FAR_LEAST, opened + FAR_MORE);
}

/**
 * The card whose word shows beside the player: the nearest within NEAR_R of its box (a home: of its door tile) that has a
 * page, is no `mystery` and is not in `known`; null: none. (dx, dy): the player, from the hub's middle.
 */
export function nearCard(plan: TownPlan, dx: number, dy: number, live: CardLive, known: ReadonlySet<CardId>): CardId | null {
  const all = boxesOf(plan);
  const named = (quest: string) => !!live.thanks.get(quest)?.names.length;
  let best: CardId | null = null;
  let bd = Infinity;
  for (let i = 0; i < CARD_IDS.length; i++) {
    const id = CARD_IDS[i];
    const def = TOWN_CARDS[id];
    const at = def.at;
    if (!at || def.mystery || known.has(id)) continue;
    // (a house is its door tile; the words on a service wait in its window)
    const box = all[i] ?? ('plot' in at && !('door' in at) ? doorTile(plan, at.plot) : null);
    if (!box) continue;
    const d = away(dx, dy, box);
    if (d <= NEAR_R && d < bd && readable(def, named)) ((best = id), (bd = d));
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ the panel
/** A word at a point of the world, on the hover's plate. */
export interface Word {
  text: string;
  x: number;
  y: number;
}

export class TownCard implements TownReads {
  el: HTMLElement;
  private id: CardId | null = null;
  private page: PageKey = 'front';
  /** What a click on the card's house says. */
  private home = '';
  /** The open card's thing (tiles of the world), and how far the player was from it when it was opened. */
  private tx = 0;
  private ty = 0;
  private far = 0;
  /** What the card's two places hold: each is written only when it changes. */
  private html = { page: '', foot: '' };
  private timer = 0;
  /** Where the player stands, and for how long they have. */
  private px = NaN;
  private py = NaN;
  private still = 0;
  /** The card whose word shows beside the player. */
  private said: CardId | null = null;
  /** The cards read since the page was opened: no word for those. */
  private readonly known = new Set<CardId>();
  /** `at`'s answer, written again each time (townpick copies it). */
  private readonly hit: ReadHit = { id: '', x: 0, y: 0 };

  /**
   * Makes `#towncard.panel.frame` (role dialog, tabIndex -1) in `ui.root`, as ResidentCard does, and calls
   * `setTownReads(this)`. One click listener on it: `data-close`, `data-page`. One on `#station`: `data-read` opens that card.
   * Closes on 'death' and on 'link'. `say`: what the renderer writes beside the player (null: nothing).
   */
  constructor(
    private ui: UI,
    private g: Game,
    private say: (w: Word | null) => void,
  ) {
    const el = (this.el = document.createElement('div'));
    el.id = 'towncard';
    nameMenu(el, 'town');
    el.className = 'panel frame';
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    ui.root.appendChild(el);
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) this.close();
      else if (b.dataset.page) this.turn(b.dataset.page as PageKey);
    });
    document.getElementById('station')?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-read]');
      if (b) this.open(b.dataset.read!);
    });
    g.on('death', () => this.close());
    g.on('link', () => this.close());
    setTownReads(this);
  }

  get isOpen(): boolean {
    return this.id !== null;
  }

  /**
   * Opens a card on its first page. Nothing to read: does nothing. The same card again: stays as it is. Before it shows: the
   * resident's card, the profile and the station's window close (`openStation(null)`), the tip hides; after: `ui.underFrame`,
   * `ui.clearOf`, and the focus on the panel unless `ui.chatFocused`. Its word is known from now on.
   */
  open(id: string): void {
    const card = id as CardId;
    const t = residentsTown(this.g);
    if (card === this.id || !t || !this.has(card)) return;
    const at = TOWN_CARDS[card].at!;
    const plot = 'plot' in at ? at.plot : '';
    const box = boxOf(t.plan, at) ?? doorTile(t.plan, plot);
    if (!box) return;
    this.ui.resident?.close();
    this.ui.profile.close();
    this.ui.openStation(null);
    this.ui.hideTip();
    this.hush();
    this.id = card;
    this.known.add(card);
    this.tx = t.x + (box[0] + box[2]) / 2;
    this.ty = t.y + (box[1] + box[3]) / 2;
    this.far = this.distance();
    // (only a house with a door said whose it was: a service's click is its own, the tower never had a line)
    const house = 'plot' in at && !('door' in at) && at.up === undefined ? t.plan.plots.find((p) => p.id === plot) : undefined;
    this.home = house ? homeLine(house.key) : '';
    const pages = cardPages(card, liveOf(this.g));
    this.page = pages[0].key;
    this.html = { page: pageHtml(pages[0], this.g.p.name), foot: footHtml(card, pages, this.page, this.home) };
    this.el.innerHTML = signs(townCardHtml(card, pages, this.page, this.g.p.name, this.home));
    this.el.setAttribute('aria-label', TOWN_CARDS[card].title);
    this.el.classList.add('open');
    this.timer = 1;
    onLeaf(this.el);
    this.ui.underFrame(this.el);
    this.ui.clearOf(this.el);
    // (not out of the chat box, where one may be writing)
    if (!this.ui.chatFocused) this.el.focus({ preventScroll: true });
  }

  /** Closes and empties the panel. The focus goes nowhere (the game's keys work at once). */
  close(): void {
    if (!this.id) return;
    this.id = null;
    this.timer = 0;
    this.el.classList.remove('open');
    this.el.innerHTML = '';
    this.ui.hideTip();
  }

  /**
   * Every frame. Open: closes when the profile or a resident's card is open, below ground, or `walkedOff`; once a second the
   * page is written again if its html changed (a names page that is gone: the first page). The button pressed was replaced:
   * the focus goes to the foot's first button. Closed, four times a second: the word beside the player who has stood still
   * NEAR_STILL, with nothing open (`#station`, a modal, `ui.resident`, `ui.profile`); null as soon as they move.
   * The word: `{title} · click to read`, at the thing's foot (as `at`).
   */
  update(dt: number): void {
    if (!this.id) return this.watch(dt);
    if (this.ui.profile.isOpen || this.ui.resident?.isOpen || this.g.delve || walkedOff(this.far, this.distance())) return this.close();
    if ((this.timer -= dt) > 0) return;
    this.timer = 1;
    this.write();
  }

  private distance(): number {
    return Math.hypot(this.g.p.x - this.tx, this.g.p.y - this.ty);
  }

  /** A button of the foot: the page is written in place, and the keyboard goes to the foot. */
  private turn(to: PageKey): void {
    this.page = to;
    this.write();
    this.el.querySelector<HTMLElement>('.tc-foot button')?.focus({ preventScroll: true });
  }

  private write(): void {
    const card = this.id;
    if (!card) return;
    const pages = cardPages(card, liveOf(this.g));
    const page = pageAt(pages, this.page);
    if (!page) return this.close();
    this.page = page.key;
    this.put('page', pageHtml(page, this.g.p.name));
    this.put('foot', footHtml(card, pages, page.key, this.home));
  }

  /** Write a place of the card if it changed (the frame, its title and the ✕ stand); a button that had the keyboard keeps it. */
  private put(key: 'page' | 'foot', html: string): void {
    if (this.html[key] === html) return;
    this.html[key] = html;
    const el = this.el.querySelector<HTMLElement>(`.tc-${key}`)!;
    const had = document.activeElement as HTMLElement | null;
    const inside = !!had && el.contains(had);
    el.innerHTML = signs(html);
    if (inside) (el.querySelector<HTMLElement>(`button[data-page="${had.dataset.page}"]`) ?? el.querySelector<HTMLElement>('button') ?? this.el).focus({ preventScroll: true });
  }

  /** The word beside a player who stands still near something to read. */
  private watch(dt: number): void {
    const { x, y } = this.g.p;
    if (x !== this.px || y !== this.py) {
      this.px = x;
      this.py = y;
      this.still = 0;
      return this.hush();
    }
    this.still += dt;
    if ((this.timer -= dt) > 0) return;
    this.timer = 0.25;
    const t = residentsTown(this.g);
    if (!t || this.g.delve || this.still < NEAR_STILL || this.busy()) return this.hush();
    const card = nearCard(t.plan, x - t.x, y - t.y, liveOf(this.g), this.known);
    if (card === this.said) return;
    if (!card) return this.hush();
    const at = TOWN_CARDS[card].at!;
    const box = boxOf(t.plan, at) ?? doorTile(t.plan, 'plot' in at ? at.plot : '')!;
    this.said = card;
    // (0.4 under its foot, where the hover says it)
    this.say({ text: `${TOWN_CARDS[card].title} · click to read`, x: t.x + (box[0] + box[2]) / 2, y: t.y + box[3] + 0.4 });
  }

  /** Is something open over the street? */
  private busy(): boolean {
    return !!(document.getElementById('station')?.classList.contains('open') || document.querySelector('.modal-back') || this.ui.resident?.isOpen || this.ui.profile.isOpen);
  }

  private hush(): void {
    if (!this.said) return;
    this.said = null;
    this.say(null);
  }

  // ---- what townpick.ts, hover.ts, ui.ts and fingerpost.ts ask (TownReads)
  /** The card of a thing under a point of the world, boxes grown by `grow` (the nearest box, when several); never one without a page. */
  at(t: PlannedTown, wx: number, wy: number, grow: number): ReadHit | null {
    const all = boxesOf(t.plan);
    const x = wx - t.x;
    const y = wy - t.y;
    let best: Box | null = null;
    let bd = Infinity;
    for (let i = 0; i < CARD_IDS.length; i++) {
      const box = all[i];
      if (!box) continue;
      const d = away(x, y, box);
      if (d > grow || d >= bd || !this.has(CARD_IDS[i])) continue;
      best = box;
      bd = d;
      this.hit.id = CARD_IDS[i];
    }
    if (!best) return null;
    this.hit.x = t.x + (best[0] + best[2]) / 2;
    this.hit.y = t.y + best[3] - 0.5;
    return this.hit;
  }

  /** The card on a house that is no service, by its plot's id; null: none, or no page. */
  plot(id: string): string | null {
    for (const card of CARD_IDS) {
      const at = TOWN_CARDS[card].at;
      // (a building without a door has its own box: `at`)
      if (at && 'plot' in at && !('door' in at) && at.up === undefined && at.plot === id) return this.has(card) ? card : null;
    }
    return null;
  }

  /** It has a page now, and it stands somewhere. */
  has(id: string): boolean {
    const def: TownCardDef | undefined = TOWN_CARDS[id as CardId];
    return !!def?.at && readable(def, this.named);
  }

  private readonly named = (quest: string): boolean => !!townWire(this.g).thanks?.some((r) => r[0] === quest && r[2].length > 0);

  title(id: string): string {
    return TOWN_CARDS[id as CardId].title;
  }

  act(id: string): string {
    return TOWN_CARDS[id as CardId].act;
  }

  /**
   * The line in a service's window, under its title: `<div class="tc-door"><button class="small" data-read="id">{act}</button></div>`,
   * a button for each card whose spot is `door: kind` and that has a page, when the player is inside the residents' town. Else ''.
   */
  doorHtml(kind: string): string {
    const { g } = this;
    if (g.delve || townAt(g.world.towns, g.p.x, g.p.y)?.plan.hub !== TOWNSFOLK_HUB) return '';
    const cards = CARD_IDS.filter((id) => {
      const at = TOWN_CARDS[id].at;
      return !!at && 'door' in at && at.door === kind && this.has(id);
    });
    return cards.length ? `<div class="tc-door">${cards.map((id) => `<button class="small" data-read="${id}">${escapeHtml(this.act(id))}</button>`).join('')}</div>` : '';
  }
}
