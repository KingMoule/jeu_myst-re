// The keys and gestures, taught one at a time (UI only): each the first time it would help, as a card of the first-visit
// intros (intros.ts: the same slot, the same queue, the same saved list, ids `key:*`). Doing a thing before its card came
// settles it: nobody is told what they have just done. Only a character's first goals are walked with them; one already
// past those is told nothing. The whole list is in Help (ui.ts `help`).
import { MAT } from '../data/items';
import type { Game } from './game';
import { introSeen, markIntro, type IntroDef } from './intros';
import type { GameState } from './state';

/** What only the page knows, for a hint's moment. */
export interface HintView {
  /** Seconds since the page opened, and since the character last lost health (Infinity: not here). */
  open: number;
  sinceHurt: number;
  /** A mark is on the ground, or a creature close by gathers itself for a blow: look there, not at a card. */
  marked: boolean;
  /** The Marchbook has a page open (wikinews.ts keeps count: no look through the whole book here). */
  page: boolean;
}

export interface KeyHint extends IntroDef {
  /** The card in the words of a phone (90 characters at most). `Menu, then ` is dropped where the buttons stand open. */
  touch: string;
  /** Shown in the thick of it, before anything that waits (the rest wait for calm). */
  urgent?: boolean;
  when: (g: Game, v: HintView) => boolean;
}

/** Hurt enough that food is worth its while: the card for it comes under this share of full health. */
export const HURT_SHARE = 0.6;
/** Seconds without a scratch before a card that can wait may show. */
export const FIGHT_CALM = 5;
/** Seconds at the start with no step taken before walking is explained. */
export const STAND_SECS = 8;
/** A character met for the first time with this many goals behind them knows their way; past `HINTS_END` no card comes. */
export const KNOWS_BY = 3;
export const HINTS_END = 14;
/** Likewise one who has played this long, whatever their goals (seconds). */
const KNOWS_PLAYED = 3600;

const done = (g: Game, id: string) => g.p.goalsDone.includes(id);
const hurt = (g: Game) => g.p.hp > 0 && g.p.hp < g.stats.maxHp * HURT_SHARE;
const carries = (g: Game, drink: boolean) => g.p.inv.some((e) => e?.kind === 'mat' && !!MAT[e.id]?.heal && e.id.startsWith('pot_') === drink);
const TAG = 'Tip';
const BOOK_KEY = 'key:book';
const hint = (id: string, icon: string, name: string, card: string, touch: string, when: KeyHint['when'], urgent = false): KeyHint =>
  ({ id: `key:${id}`, icon, name, card, sub: card, touch, when, tag: TAG, ...(urgent && { urgent }) });

/** In the order they matter when two would help at once. */
export const KEY_HINTS: KeyHint[] = [
  hint('eat', '🍗', 'Hurt? Eat', 'Press Q to eat the best food you carry. It works in the middle of a fight, too.', 'Tap the food at the bottom to eat. It works in the middle of a fight, too.', (g) => hurt(g) && carries(g, false), true),
  hint('drink', '🧪', 'A draught', 'Press E when hurt to drink a draught. It heals more than a grilled fish does.', 'Tap the flask at the bottom when hurt. A draught heals more than a grilled fish does.', (g) => hurt(g) && carries(g, true), true),
  hint('walk', '🥾', 'Walking', 'Click the ground to walk there, or hold W, A, S and D.', 'Tap the ground to walk there, or drag a finger to steer.', (g, v) => v.open >= STAND_SECS && !g.p.goalsDone.length),
  hint('strike', '💥', 'Rending Blow', 'In a fight, press 1 for a much heavier blow. It is ready again in 5 seconds.', 'In a fight, tap the first slot below for a much heavier blow, every 5 seconds.', (g) => done(g, 'chop') || g.p.stats.kills >= 1),
  hint('places', '📍', 'Finding your way', 'Press F for a list of all there is in town. An arrow leads to what you pick.', 'Tap Places for a list of all there is in town. An arrow leads to what you pick.', (g) => g.chunked && done(g, 'slime') && g.world.inTown(g.p.x, g.p.y)),
  hint('bags', '🎒', 'Your bags', 'What you gather goes in your bags. Press B to look: click food to eat, gear to wear.', 'What you gather goes in your bags. Tap Menu, then Bags: tap gear to wear it.', (g) => g.p.stats.gathered >= 2),
  hint('book', '📔', 'The Marchbook', 'All you meet gets a page in the Marchbook, and it grows with you. Press L to read it.', 'All you meet gets a page in the Marchbook. Tap Menu, then Marchbook to read it.', (_, v) => v.page),
  hint('zoom', '🔭', 'A wider view', 'Turn the mouse wheel to see farther around you, or to come closer.', 'Pinch with two fingers to see farther around you, or to come closer.', (g) => done(g, 'chop')),
  hint('map', '🗺', 'The map', 'Press M, or click the small map, to see the whole of it.', 'Tap the small map to see the whole of it.', (g) => done(g, 'slime')),
  hint('skills', '📜', 'You are learning', 'Whatever you do trains a skill. Press K to see them all, and what comes next.', 'Whatever you do trains a skill. Tap Menu, then Skills to see what comes next.', (g) => done(g, 'plank')),
  hint('chat', '💬', 'Company', 'Press Enter to speak. The adventurers around you hear it, and may well answer.', 'Tap Chat at the bottom to speak. The adventurers around you may well answer.', (g) => done(g, 'plank') && g.s.agents.some((a) => a.online && Math.hypot(a.x - g.p.x, a.y - g.p.y) < 8)),
];

export const KEY_HINT: Readonly<Record<string, KeyHint>> = Object.fromEntries(KEY_HINTS.map((h) => [h.id, h]));

/** A hint's card for this page: `touch` for a finger, `menu` where the buttons are folded under Menu. */
export const hintWords = (h: KeyHint, touch: boolean, menu: boolean): string => (!touch ? h.card : menu ? h.touch : h.touch.replace('Menu, then ', ''));

/** At the page's start: a character who is past the first goals, and was never taught here, is told nothing. */
export function settleHints(g: Game) {
  const { goalsDone, stats } = g.p;
  if (goalsDone.length < KNOWS_BY && !(stats.playSeconds > KNOWS_PLAYED)) return;
  if (KEY_HINTS.some((h) => introSeen(g.s, 'card', h.id))) return; // (a reload halfway: the rest still come)
  for (const h of KEY_HINTS) markIntro(g.s, 'card', h.id);
}

/** Has the Marchbook ever been opened here? In the same list as the stations' first windows: the card alone may only have been shown. */
export const bookKnown = (s: GameState): boolean => introSeen(s, 'panel', BOOK_KEY);
/** It has: no card for it, and no dot on the phone's Menu button any more. */
export function knowBook(s: GameState) {
  markIntro(s, 'card', BOOK_KEY);
  markIntro(s, 'panel', BOOK_KEY);
}

/** The hint that would help now, not taught yet (null: none). */
export function hintNow(g: Game, v: HintView): KeyHint | null {
  if (g.delve || v.marked || g.p.goalsDone.length >= HINTS_END) return null;
  const calm = v.sinceHurt >= FIGHT_CALM && g.action?.type !== 'attack';
  return KEY_HINTS.find((h) => (h.urgent || calm) && !introSeen(g.s, 'card', h.id) && h.when(g, v)) ?? null;
}
