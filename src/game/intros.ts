// First-visit intros (UI only): the first time the player nears a station whose window is not self-explanatory, the
// HUD's goal slot shows a one-line card saying what it is for; the first time its window opens, a plain-word line sits
// under its title. Each shows once per station: the flags are saved (GameState.intros), and nothing in the sim reads
// them. The card queue (IntroQueue) waits behind goal changes and toasts instead of stacking on them.
import { dist } from '../core/util';
import { TOWN_BODIES } from '../data/townsfolk';
import { mine } from './actor';
import type { Game } from './game';
import type { GameState } from './state';

export interface IntroDef {
  /** The station id (world.ts Station.id): a saved key, never renamed. */
  id: string;
  /** What the card calls it. */
  name: string;
  icon: string;
  /** The card's line: what you can do there and why it matters to you (90 characters at most). */
  card: string;
  /** The window's first-open line, under its title (90 characters at most). */
  sub: string;
  /** How near its door (tiles) counts as "near" (default INTRO_RANGE). */
  range?: number;
  /** Already familiar to this player (an older save that has used it): both flags are set silently. */
  known?: (g: Game) => boolean;
  /** The small label beside the name (default: New place). */
  tag?: string;
}

export const INTRO_RANGE = 5;

export const INTROS: IntroDef[] = [
  {
    id: 'scorch_factor',
    name: "Factor's Counter",
    icon: '⚖',
    card: 'Buy what the Reach gives cheap, sell it dear in town. Bring town goods out for a profit.',
    sub: 'Buy Reach goods here to sell in town; bring town goods out here, where they sell dear.',
  },
  {
    id: 'yard',
    name: "Mason's Yard",
    icon: '🧱',
    card: "Dress crag stone into blocks here, then lay them on the realm's works for lasting boons.",
    sub: 'Cut stone at a crag, dress it here, lay blocks on a work. A finished course helps all.',
    known: (g) => (g.p.xp.stonewright ?? 0) > 0,
  },
  {
    id: 'homestead',
    name: 'Thistledown Croft',
    icon: '🏡',
    card: 'An empty plot of your own. Claim it, build on it, and it keeps working while you rest.',
    sub: 'Claim the plot, then build. What stands here keeps working while you are away.',
    range: 7,
    known: (g) => !!mine(g).homestead,
  },
  {
    id: 'contracts',
    name: 'Contract Board',
    icon: '📜',
    card: 'Townsfolk pin requests here. Bring the goods first for gold, skill xp and their favour.',
    sub: 'Fill a contract from your bags before it comes down, or before someone else does.',
    known: (g) => (g.s.contracts?.byPlayer ?? 0) > 0,
  },
  {
    id: 'runestone',
    name: 'Runestone Circle',
    icon: '✨',
    card: 'Break unwanted gear into motes, then spend motes to reroll or strengthen your best gear.',
    sub: 'Pick an item from your bags: disenchant it into motes, or spend motes to work on it.',
    known: (g) => (g.p.xp.enchanting ?? 0) > 0,
  },
  {
    id: 'field',
    name: 'Tilled Field',
    icon: '🌱',
    card: 'Sow seeds in your rows. Crops grow while you are away, and kitchens post orders for them.',
    sub: 'Sow seeds in an empty row, come back when they ripen. Fill orders for extra coin.',
    known: (g) => (g.p.xp.cultivation ?? 0) > 0,
  },
  {
    id: 'vault',
    name: 'Vault',
    icon: '🔒',
    card: "Store what your bags can't hold. Town crafting stations draw on these shelves too.",
    sub: 'Click items to move them between your bags and the shelves. Nothing here is ever lost.',
    known: (g) => g.p.stash.some(Boolean),
  },
];

/** The people of a drawn town (townsfolk.ts): said once, beside the first of them, and never to who has met one. */
export const FOLK_INTRO: IntroDef = {
  id: 'townsfolk',
  name: 'Townsfolk',
  icon: '💬',
  card: 'People with a trade under their name will talk. Click one: each has an answer for you.',
  sub: 'Each of them answers one question.',
  tag: 'New faces',
  range: 6,
};

export const INTRO: Record<string, IntroDef> = Object.fromEntries([...INTROS, FOLK_INTRO].map((d) => [d.id, d]));

export interface IntrosSave {
  /** Stations whose card has been shown. */
  card: string[];
  /** Stations whose window has opened once (its first-open line shown). */
  panel: string[];
}

export function ensureIntros(s: GameState): IntrosSave {
  const v = s.intros as unknown;
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Partial<IntrosSave>;
  const ids = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((k): k is string => typeof k === 'string' && k.length < 40))] : []);
  s.intros = { card: ids(o.card), panel: ids(o.panel) };
  return s.intros;
}

export const introSeen = (s: GameState, kind: keyof IntrosSave, id: string): boolean => !!s.intros?.[kind].includes(id);

export function markIntro(s: GameState, kind: keyof IntrosSave, id: string) {
  const v = s.intros ?? ensureIntros(s);
  if (!v[kind].includes(id)) v[kind].push(id);
}

/** Not shown after all (another card took its place before it could be read). */
export function unmarkCard(s: GameState, id: string) {
  const v = s.intros ?? ensureIntros(s);
  v.card = v.card.filter((x) => x !== id);
}

/** Set both flags of every intro this player already knows its way around (older saves): no card for old haunts. */
export function settleKnownIntros(g: Game) {
  for (const d of INTROS) if (!(introSeen(g.s, 'card', d.id) && introSeen(g.s, 'panel', d.id)) && d.known?.(g)) {
    markIntro(g.s, 'card', d.id);
    markIntro(g.s, 'panel', d.id);
  }
}

/** The nearest station within its intro range whose card has not been shown yet (none below ground). */
export function introNear(g: Game): IntroDef | null {
  if (g.delve) return null;
  if (!introSeen(g.s, 'card', FOLK_INTRO.id) && TOWN_BODIES.some(({ body }) => {
    const at = g.residentAt(body.key);
    return !!at && dist(g.p.x, g.p.y, at.x, at.y) <= FOLK_INTRO.range!;
  })) return FOLK_INTRO;
  let best: IntroDef | null = null;
  let bd = Infinity;
  for (const st of g.world.stations) {
    const d = INTRO[st.id];
    if (!d || introSeen(g.s, 'card', d.id)) continue;
    const k = dist(g.p.x, g.p.y, st.x + 0.5, st.y + 0.5);
    if (k <= (d.range ?? INTRO_RANGE) && k < bd) ((best = d), (bd = k));
  }
  return best;
}

/** The window's first-open line for this station, once: marks it (and its card: the window says it now). */
export function takePanelIntro(s: GameState, id: string): string | null {
  const d = INTRO[id];
  if (!d || introSeen(s, 'panel', id)) return null;
  markIntro(s, 'panel', id);
  markIntro(s, 'card', id);
  return d.sub;
}

/** A realm's page has no save of its own: what this browser was shown is kept there (null: nowhere). */
export interface IntroStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
const KEPT = 'hollowmarch.intros';

export function loadIntros(s: GameState, store: IntroStore | null) {
  try {
    s.intros = JSON.parse(store?.getItem(KEPT) ?? 'null') ?? undefined;
  } catch {
    s.intros = undefined;
  }
  ensureIntros(s);
}

export function keepIntros(s: GameState, store: IntroStore | null) {
  try {
    const now = JSON.stringify(s.intros);
    if (store && now && store.getItem(KEPT) !== now) store.setItem(KEPT, now);
  } catch {
    // (a full or closed store: they are shown again)
  }
}

/** Seconds a card stays up, and the calm after a goal change before one may show. */
export const CARD_SECS = 9;
export const GOAL_CALM = 4;
/** And the time the goal keeps its place between two cards: a street of new stations must not hide it. */
export const CARD_GAP = 45;

/**
 * Cards waiting their turn. One shows at a time; none while the HUD is busy (a toast is up) or during the calm after
 * a goal change (the goal card speaks first). Time is the UI's own clock (seconds), not the realm's.
 */
export class IntroQueue {
  queue: string[] = [];
  showing: { id: string; until: number } | null = null;
  private calmUntil = 0;
  /** The waiting card is needed this moment (health running low): it does not sit out the calm. */
  private urgent = false;

  offer(id: string) {
    if (this.showing?.id !== id && !this.queue.includes(id)) this.queue.push(id);
  }
  /** The one card worth waiting for: the place beside the player now (null: none). What they walked past is offered again there. */
  near(id: string | null, urgent = false) {
    this.queue = id && this.showing?.id !== id ? [id] : [];
    this.urgent = urgent;
  }
  /** Drop a waiting card (its window opened first). */
  drop(id: string) {
    this.queue = this.queue.filter((x) => x !== id);
  }
  /** Nothing new for `secs` from `now` (a goal just changed). */
  hold(now: number, secs = GOAL_CALM) {
    this.calmUntil = Math.max(this.calmUntil, now + secs);
  }
  dismiss() {
    if (this.showing) this.showing.until = -Infinity;
  }
  /** The card that is up leaves its place to the urgent one waiting. Its id if it was not up long enough to be read, else null. */
  giveWay(now: number): string | null {
    const up = this.showing;
    if (!up || !this.urgent || !this.queue.length) return null;
    this.showing = null;
    return up.until - now > CARD_SECS / 2 ? up.id : null;
  }
  /** The card that is up leaves before its time (a fight began). Its id if it was not up long enough to be read, else null. */
  withdraw(now: number): string | null {
    const up = this.showing;
    if (!up) return null;
    this.showing = null;
    const read = up.until - now <= CARD_SECS / 2;
    this.hold(now, read ? CARD_GAP : GOAL_CALM);
    return read ? null : up.id;
  }
  /** Advance: what to show now (a station id), or null when nothing should be on screen. */
  tick(now: number, busy: boolean): string | null {
    if (this.showing && now >= this.showing.until) (this.showing = null), this.hold(now, CARD_GAP);
    if (!this.showing && !busy && (this.urgent || now >= this.calmUntil) && this.queue.length) {
      this.showing = { id: this.queue.shift()!, until: now + CARD_SECS };
    }
    return this.showing?.id ?? null;
  }
}
