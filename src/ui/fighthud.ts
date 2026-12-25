/**
 * The phone's top right corner in a fight. The map and the goal card stand there, over what comes down on the player from up the screen, so:
 * in a fight the goal card is one line, and with a great foe about the map is a small one in the corner too. Both come back once it has been
 * calm for a while. The upper half is pure (tests/fighthud.test.ts); `FightHud` is the page's side; the look is in style.css (`data-fight`).
 */
import { isMe } from '../game/actor';
import type { Game } from '../game/game';
import { escapeHtml } from '../core/util';
import { phoneLayout } from './menusheet';

/** 0: as usual. 1: the goal is one line. 2: the map is small as well. */
export type Fold = 0 | 1 | 2;
export interface FoldState {
  level: Fold;
  /** Until when (seconds) it stays though nothing asks for it any more. */
  until: number;
}

/** Tiles from which a great foe folds the map, and how far it must go for that to end (so that its pacing about does not). */
export const GREAT_NEAR = 13;
export const GREAT_FAR = 17;
/** Seconds without a fight before anything comes back: from one foe to the next the corner stays as it is. */
export const CALM = 7;
/** Seconds after a blow that still count as a fight. */
const SORE = 3;
/** Seconds the whole goal card stays when it is asked for in a fight. */
export const PEEK = 8;
/** After a change, for this long (seconds) a tap there is nobody's: it was meant for what stood there before. */
const SETTLE = 0.35;

export interface Foe {
  /** Tiles away. */
  dist: number;
  great: boolean;
  /** It is after the player. */
  onMe: boolean;
}
/** What the moment asks for. `was`: the level now. */
export function wantFold(foes: Iterable<Foe>, attacking: boolean, sinceHurt: number, was: Fold): Fold {
  let fight = attacking || sinceHurt < SORE;
  for (const f of foes) {
    if (f.great && f.dist <= (was === 2 ? GREAT_FAR : GREAT_NEAR)) return 2;
    if (f.onMe) fight = true;
  }
  return fight ? 1 : 0;
}
/** The next state: more room at once, less only after CALM; and nothing moves while a finger is on it (`held`). */
export function foldNext(s: FoldState, want: Fold, now: number, held: boolean): FoldState {
  if (want === s.level) return { level: want, until: now + CALM };
  if (held || (want < s.level && now < s.until)) return s;
  return { level: want, until: now + CALM };
}

/** The goal card as one line: what it is, and how far. The whole of it on a tap. */
export const goalLine = (icon: string, title: string, tally = ''): string =>
  `<button type="button" class="g-fold" data-unfold aria-label="${escapeHtml(title)}${tally ? `, ${escapeHtml(tally)}` : ''}. Show all of it"><span aria-hidden="true">${icon}</span><span class="g-fold-t">${escapeHtml(title)}</span>${tally ? `<b>${escapeHtml(tally)}</b>` : ''}</button>`;

/**
 * The goal above a tip that shares its card: its title and count, and `how`, its instruction (HTML). A tip never takes the
 * place of what to do; it takes the place of the reward's line.
 */
export function goalKept(icon: string, title: string, tally?: string | null, how = ''): string {
  const line = (cls: string) => `<div class="${cls}">${icon} ${escapeHtml(title)}${tally ? ` <span class="g-n">${escapeHtml(tally)}</span>` : ''}</div>`;
  return how ? `<div class="g-kept">${line('g-title')}<div class="g-how">${how}</div></div>` : line('g-title g-kept');
}

/** A foe that fills the screen: a colossus, a rift's guardian, the beast of a place. */
const GREAT_SIZE = 1.9;
function* foesOf(g: Game): Iterable<Foe> {
  for (const m of g.monsters) {
    if (m.dead) continue;
    const dist = Math.hypot(m.x - g.p.x, m.y - g.p.y);
    if (dist > GREAT_FAR) continue;
    yield { dist, great: m.boss || !!m.worldBoss || !!m.place || m.size >= GREAT_SIZE, onMe: isMe(g, m.target) };
  }
}

export class FightHud {
  private s: FoldState = { level: 0, until: 0 };
  private clock = 0;
  private hp = 0;
  private hurtAt = -Infinity;
  private changed = -Infinity;
  private peekTo = -Infinity;
  private fingers = new Set<number>();

  /** `root`: `#ui`, which carries the level; `corner`: `#hudright`. */
  constructor(private root: HTMLElement, corner: HTMLElement) {
    corner.addEventListener('pointerdown', (e) => this.fingers.add(e.pointerId), true);
    for (const up of ['pointerup', 'pointercancel']) window.addEventListener(up, (e) => this.fingers.delete((e as PointerEvent).pointerId), true);
    corner.addEventListener(
      'click',
      (e) => {
        const settling = this.clock - this.changed < SETTLE;
        const unfold = (e.target as HTMLElement).closest('[data-unfold]');
        if (!settling && !unfold) return;
        e.stopPropagation();
        e.preventDefault();
        if (settling) return;
        this.peekTo = this.clock + PEEK;
        this.show();
      },
      true,
    );
  }

  update(g: Game, dt: number): void {
    this.clock += dt;
    if (g.p.hp < this.hp - 0.5) this.hurtAt = this.clock;
    this.hp = g.p.hp;
    const want = phoneLayout() ? wantFold(foesOf(g), g.action?.type === 'attack', this.clock - this.hurtAt, this.s.level) : 0;
    const was = this.s.level;
    this.s = foldNext(this.s, want, this.clock, this.fingers.size > 0);
    if (this.s.level !== was) this.changed = this.clock;
    this.show();
  }

  private show(): void {
    const { dataset } = this.root;
    const fight = this.s.level ? String(this.s.level) : undefined;
    if (dataset.fight !== fight) fight ? (dataset.fight = fight) : delete dataset.fight;
    const peek = !!fight && this.clock < this.peekTo;
    if ('peek' in dataset !== peek) peek ? (dataset.peek = '') : delete dataset.peek;
  }
}
