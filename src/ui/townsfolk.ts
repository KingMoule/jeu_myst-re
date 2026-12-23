// A resident's card (docs/design/town/ui.md §4): their question, one line, the answer's rows with their buttons, the
// station's door. The answers come from townanswers.ts, the words from townvoice.ts. `answerHtml` / `bindAnswer` and the
// `Desk` behind them are the rows' alone, shared with the station's slate. Loaded the first time somebody is met.
import { escapeHtml, fmtGold } from '../core/util';
import { hash2 } from '../core/rng';
import { MARKS, SEATS, TOWNSFOLK, type MarkId, type SeatId } from '../data/townsfolk';
import type { Facts, Slots } from '../data/townlines';
import { mine } from '../game/actor';
import { madeOf, takeStored } from './deeds';
import { PATRON_BY_ID, REP_TIERS, qtyName, repOf, repTier } from '../game/contracts';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { REFUSAL, act as sendOp, type OpName } from '../game/ops';
import { insideTown, townOf } from '../game/realm/town';
import { realmDay } from '../game/ruins';
import { townAnswer } from '../game/townanswers';
import { goldWord } from '../game/townanswers/common';
import { beltPlan } from '../game/townanswers/gear';
import { ROWS_MAX, compass, residentsTown, type CardLine, type CardModel, type CardOp, type CardRow } from '../game/townkit';
import { greet, type Memory } from '../game/townvoice';
import type { Station } from '../game/world';
import type { Band } from '../game/worldlike';
import type { UI } from './ui';
import './townsfolk.css';

/** How long a row says what was done, and how long an answer is waited for (ms of the page). */
export const DONE_MS = 4000;
export const WAIT_MS = 5000;
/** After a yes: how long the character's own state may take to show it (the numbers are read there). */
export const SHOW_MS = 1000;
/** How long a gift's button asks "for free?" (ms), and how soon after that a press is still the first one's double. */
export const ASK_MS = 5000;
export const DOUBLE_MS = 400;
/** A notice this near its end (s) that goes may have run out: nobody says it was filled. */
const NEAR_END = 5;
/** A card whose answer threw rests this long (people.md §7). */
const REST_MS = 60_000;

/** The ops that go to the realm; `pin`, `unpin` and `show` are the page's own. */
type Sending = Exclude<CardOp, 'pin' | 'unpin' | 'show'>;
/** What a button was pressed for: its own action, the second step of a price, leaving it, or the yes of a gift. */
export type Press = 'go' | 'pay' | 'no' | 'free';

/** What a gift's button asks before anything leaves the bags; null: the row gives nothing away. */
function giftAsk(act: CardRow['act']): string | null {
  if (act?.op === 'markGive') return `Give ${act.args[1]} for free?`;
  return act?.op === 'potGive' ? `Put ${act.args[1]} in for free?` : null;
}

/** What the rows are doing, beside what the model says. */
export interface AnswerState {
  /** The row at step two, and the total it showed. */
  armed?: { id: string; cost: number };
  /** The gift asked about again, and the words its button asks with. */
  gift?: { id: string; ask: string };
  /** The op that left and has no answer yet. */
  sent?: { id: string };
  /** A row just done: its words, where it stood. */
  done?: { id: string; at: number; icon: string; text: string };
  /** A word under a row: a refusal, or no answer. */
  note?: { id: string; at: number; icon: string; text: string };
}

interface Sent {
  id: string;
  at: number;
  icon: string;
  op: Sending;
  args: (string | number)[];
  /** The count that falls when it is done (`probe`), and the purse, as they were when it left. */
  before: number;
  gold: number;
  /** `townBelt`: how many the belt lacked then. */
  lack: number;
  since: number;
  /** The realm said yes (page time, from the first tick after it). */
  yes?: number;
}

/** Draughts and meals the belt lacks, together. */
const beltLack = (g: Game): number => beltPlan(g).halves.reduce((n, h) => n + h.lack, 0);

/** Your last act at each counter, kept until the page is loaded again (never saved, never sent). */
interface Acts {
  sale?: { mat: string; gold: string };
  fetch?: { qty: number; mat: string };
  filled?: true;
  mended?: true;
  gift?: { mat: string };
  pin?: { x: number; y: number; name: string; mat?: string };
}

/** What shows in one number what an op took: it falls. */
function probe(g: Game, op: Sending, args: readonly (string | number)[]): number {
  switch (op) {
    case 'townSell':
    case 'potGive':
      return countMat(g.p.inv, String(args[0]));
    case 'townFetch':
      return countMat(g.p.stash, String(args[0]));
    case 'townBelt':
    case 'townRepair':
      return g.p.gold;
    case 'potEat':
      return g.p.town?.bowl === realmDay(g.now) ? 0 : 1;
    case 'markGive':
      return countMat(g.p.inv, MARKS[args[0] as MarkId].mat);
  }
}

/**
 * One seat's buttons and the page's memory of that resident: the card and the station's slate share it, so a button sent
 * from one is waiting on both. A button sends its op once; nothing is ever sent again by itself. What became of it is
 * the op's own answer (the event 'op', src/net/opecho.ts), never guessed: a row says "Sold" after a yes and only then.
 */
export class Desk implements AnswerState {
  armed?: AnswerState['armed'];
  gift?: AnswerState['gift'] & { since: number };
  sent?: Sent;
  done?: AnswerState['done'] & { until: number };
  note?: AnswerState['note'];
  /** What they should answer next (the card takes it): a bank's trigger and its slots, or a fresh greeting. */
  reply?: { did: string; slots?: Slots } | 'fresh';
  /** One given up on whose yes came after all. */
  private late?: Sent;
  /** The lines they have said (townvoice.ts `greet`). */
  readonly said: Memory = { last: [], once: [] };
  readonly acts: Acts = {};
  private dirty = false;

  constructor(
    private g: Game,
    readonly seat: SeatId,
    /** Everything the page sent and still waits for, oldest first (`deskOf`). */
    private out: Waiting[] = [],
  ) {}

  /** A button of `row` (the `at`th of the answer). 'show': the caller opens the station's panel. */
  press(row: CardRow, at: number, what: Press, now: number): 'show' | null {
    const act = row.act;
    if (!act || row.why) return null;
    // (any other press takes the question of a gift back)
    const asked = this.gift;
    const ask = giftAsk(act);
    if (what === 'free' && asked && now - asked.since < DOUBLE_MS) return null;
    this.gift = undefined;
    if (what === 'free' && (asked?.id !== row.id || asked.ask !== ask)) return null;
    if (what === 'no') {
      this.armed = undefined;
      return null;
    }
    if (act.op === 'show') return 'show';
    if (act.op === 'pin' || act.op === 'unpin') {
      this.pin(row);
      return null;
    }
    // (one at a time)
    if (this.sent) return null;
    if (ask && what !== 'free') {
      this.gift = { id: row.id, ask, since: now };
      this.armed = this.note = undefined;
      return null;
    }
    if (act.cost !== undefined) {
      if (what !== 'pay' || this.armed?.id !== row.id || act.cost > this.armed.cost) {
        this.armed = { id: row.id, cost: act.cost };
        this.note = undefined;
        this.reply = { did: this.seat === 'smith' ? 'cost' : 'total', slots: { gold: goldWord(act.cost) } };
        return null;
      }
    }
    this.note = this.done = undefined;
    const op = act.op;
    const s: Sent = (this.sent = { id: row.id, at, icon: row.icon, op, args: act.args, before: probe(this.g, op, act.args), gold: this.g.p.gold, lack: op === 'townBelt' ? beltLack(this.g) : 0, since: now });
    if (this.g.remoteOp) this.out.push({ desk: this, s });
    const answer = (sendOp as (g: Game, op: OpName, ...a: (string | number)[]) => unknown)(this.g, op, ...act.args);
    // (with no server the op has run: what it returned is its answer)
    if (!this.g.remoteOp) {
      if (answer === 'ok') this.succeed(s, now);
      else this.refuse(s, String(answer));
    }
    return null;
  }

  /** Takes the question of a gift back. True when there was one. */
  unask(): boolean {
    const was = !!this.gift;
    this.gift = undefined;
    return was;
  }

  private pin(row: CardRow) {
    const { guide } = this.g.world;
    // (told at once: the row says "Unpin" as the answer is drawn again)
    const told = () => guide?.update(this.g.p.x, this.g.p.y, this.g.now);
    if (row.act!.op === 'unpin') {
      guide?.setGround?.(null);
      return void told();
    }
    const [x, y, name, lo, hi] = row.act!.args as [number, number, string, number, number];
    guide?.setGround?.({ x, y, name, band: [lo, hi] as Band });
    told();
    const [kind, mat] = row.id.split(':');
    this.acts.pin = { x, y, name, ...(kind === 'ground' && { mat }) };
    this.g.toast('Pinned. Follow the gold arrow.');
  }

  /** The realm's answer to what this desk sent, however late. A yes is told once the state shows it (`tick`). */
  answered(s: Sent, ok: boolean, code = '', words?: string) {
    if (!ok) return this.refuse(s, code, words);
    s.yes = -1;
    if (this.sent !== s) this.late = s;
  }

  /** The connection went: no answer will come to what is out. */
  lost() {
    if (this.sent) this.giveUp(this.sent);
  }

  private giveUp(s: Sent) {
    this.note = { id: s.id, at: s.at, icon: s.icon, text: 'No answer. Try again.' };
    this.settled(s);
  }

  /** `s` waits no more (another may, when `s` was given up on before). */
  private settled(s: Sent) {
    if (this.sent === s) this.sent = this.armed = undefined;
    if (this.late === s) this.late = undefined;
    this.dirty = true;
  }

  private refuse(s: Sent, code: string, words?: string) {
    this.settled(s);
    // ('said', or a code of tomorrow's: the game gave its own words as a toast, the row still says it was not done)
    this.note = { id: s.id, at: s.at, icon: s.icon, text: words || REFUSAL[code] || REFUSAL.refused };
    if (code === 'risen' && this.seat === 'apothecary') this.reply = { did: 'rose', slots: {} };
    if (code === 'empty' && s.op === 'potEat') this.reply = { did: 'lastBowl', slots: {} };
  }

  /** Done. The numbers are the character's own, before and after; where they do not show (yet), none is named. */
  private succeed(s: Sent, now: number) {
    const g = this.g;
    this.settled(s);
    this.note = undefined;
    const fell = s.before - probe(g, s.op, s.args);
    const got = typeof s.args[1] === 'number' ? Math.min(fell, s.args[1]) : fell;
    const gain = Math.floor(g.p.gold - s.gold);
    const cost = Math.round(s.gold - g.p.gold);
    const paid = cost > 0 ? ` · ${fmtGold(cost)}` : '';
    const some = (verb: string) => (got > 0 ? `${verb} ${qtyName(String(s.op === 'markGive' ? MARKS[s.args[0] as MarkId].mat : s.args[0]), got)}` : verb);
    let text = '';
    const reply = (did: string, slots?: Slots) => (this.reply = { did, slots });
    switch (s.op) {
      case 'townSell': {
        const mat = String(s.args[0]);
        text = some('Sold');
        if (gain > 0) {
          text += ` · ${fmtGold(gain)}`;
          this.acts.sale = { mat, gold: goldWord(gain) };
          reply('sold', { gold: goldWord(gain) });
        }
        break;
      }
      case 'townFetch': {
        const mat = String(s.args[0]);
        text = some('Fetched');
        if (got > 0) {
          this.acts.fetch = { qty: got, mat };
          reply('fetched', { qty: got, mat });
        }
        break;
      }
      case 'townBelt': {
        const lack = beltLack(g);
        const n = s.lack - lack;
        // (the purse or the sellers covered a part of it: it is not full, and she does not say it is)
        if (lack) text = `Bought ${n > 0 ? `${n} ` : ''}for your belt${paid}`;
        else {
          text = `Belt filled${paid}`;
          this.acts.filled = true;
          reply('ready');
        }
        break;
      }
      case 'townRepair':
        text = `All mended${paid}`;
        this.acts.mended = true;
        reply('repaired', {});
        break;
      case 'potGive': {
        const mat = String(s.args[0]);
        text = some('Put in');
        this.acts.gift = { mat };
        if (got > 0) reply('gave', { qty: got, mat });
        break;
      }
      case 'potEat':
        text = 'Ate a bowl';
        reply('ate', {});
        break;
      case 'markGive': {
        const id = s.args[0] as MarkId;
        const { mat } = MARKS[id];
        text = some('Gave');
        reply(id === 'gate' ? 'gaveBars' : id === 'awnings' ? 'gaveHides' : 'gaveTapers', { qty: got, mat });
        break;
      }
    }
    this.done = { id: s.id, at: s.at, icon: s.icon, text: `✓ ${text}`, until: now + DONE_MS };
  }

  /** The model as it is now: a gift that is no longer the one asked about is not asked; a second step whose price rose (or whose row no longer offers one) goes back to the first. */
  sync(model: CardModel) {
    const { gift } = this;
    if (gift && ![...model.rows, model.mark].some((r) => r?.id === gift.id && !r.why && giftAsk(r.act) === gift.ask)) this.gift = undefined;
    const a = this.armed;
    if (!a || this.sent) return;
    const row = model.rows.find((r) => r.id === a.id);
    const cost = row?.act?.cost;
    if (cost !== undefined && !row!.why && cost <= a.cost) return;
    this.armed = undefined;
    if (cost !== undefined && cost > a.cost && this.seat === 'apothecary') this.reply = { did: 'rose', slots: {} };
  }

  /** Time passes: what was sent is done or given up on, what was said to be done goes. True when the rows changed. */
  tick(now: number): boolean {
    for (const s of [this.late, this.sent]) {
      if (!s) continue;
      if (s.yes === undefined) {
        if (now - s.since >= WAIT_MS) this.giveUp(s);
        continue;
      }
      if (s.yes < 0) s.yes = now;
      if (probe(this.g, s.op, s.args) < s.before || now - s.yes >= SHOW_MS) this.succeed(s, now);
    }
    if (this.gift && now - this.gift.since >= ASK_MS) this.dirty = this.unask();
    if (this.done && now >= this.done.until) {
      this.done = undefined;
      this.reply = 'fresh';
      this.dirty = true;
    }
    const changed = this.dirty;
    this.dirty = false;
    return changed;
  }
}

interface Waiting {
  desk: Desk;
  s: Sent;
}
const DESKS = new WeakMap<Game, { desks: Map<SeatId, Desk>; out: Waiting[] }>();
/** The page's desk of a seat. */
export function deskOf(g: Game, seat: SeatId): Desk {
  let all = DESKS.get(g);
  if (!all) {
    const desks = new Map<SeatId, Desk>();
    const out: Waiting[] = [];
    DESKS.set(g, (all = { desks, out }));
    // the one answered is the oldest of its name but the `left` still waited for; what stood before it was never answered
    g.on('op', (op: string, ok: boolean, err: string | undefined, msg: string | undefined, left: number) => {
      const same = out.filter((w) => w.s.op === op);
      const i = same.length - 1 - left;
      if (i < 0) return;
      for (const w of same.slice(0, i + 1)) out.splice(out.indexOf(w), 1);
      same[i].desk.answered(same[i].s, ok, err, msg);
    });
    // (gone or back: what was out before has no answer any more)
    g.on('link', () => {
      out.length = 0;
      desks.forEach((d) => d.lost());
    });
  }
  let desk = all.desks.get(seat);
  if (!desk) all.desks.set(seat, (desk = new Desk(g, seat, all.out)));
  return desk;
}

// ------------------------------------------------------------------------------------------------ the html
function rowHtml(row: CardRow, state: AnswerState, rid: string, mark: boolean): string {
  const act = row.act;
  const waiting = state.sent?.id === row.id;
  const note = state.note?.id === row.id ? state.note.text : '';
  // (while its op is away a row's own reason says nothing: the state under it is moving)
  const why = act && !waiting ? row.why : undefined;
  const reason = why ?? note;
  let buttons = '';
  if (act) {
    const armed = !why && state.armed?.id === row.id && act.cost !== undefined && (waiting || act.cost <= state.armed.cost);
    const off = why || waiting ? ' disabled' : '';
    const described = reason ? ` aria-describedby="${rid}"` : '';
    const button = (what: Press, label: string, cls = '') =>
      `<button${cls} data-do="${what}" aria-label="${escapeHtml(`${label}: ${row.text}`)}"${off}${described}>${escapeHtml(label)}</button>`;
    buttons = armed ? `<span class="tf-two">${button('pay', `Pay ${fmtGold(act.cost!)}`, ' class="primary"')}${button('no', 'Not now')}</span>` : state.gift?.id === row.id && !off ? button('free', state.gift.ask, ' class="primary"') : button('go', act.label);
  }
  return `<div class="recipe${mark ? ' tf-mark' : ''}" data-row="${escapeHtml(row.id)}"><span class="ic">${escapeHtml(row.icon)}</span><div class="tf-main"><div>${escapeHtml(row.text)}</div>${row.sub ? `<div class="fs-xs dim">${escapeHtml(row.sub)}</div>` : ''}${row.danger ? `<div class="fs-xs bad">${escapeHtml(row.danger)}</div>` : ''}${reason ? `<div class="fs-xs bad" id="${rid}">${escapeHtml(reason)}</div>` : ''}</div>${buttons}</div>`;
}

const doneHtml = (d: NonNullable<AnswerState['done']>, mark: boolean): string =>
  `<div class="recipe${mark ? ' tf-mark' : ''}"><span class="ic">${escapeHtml(d.icon)}</span><div class="tf-main good">${escapeHtml(d.text)}</div></div>`;

/** The answer's rows (ROWS_MAX at most) and the keeper's thin one. `pre` keeps the ids of card and slate apart. */
export function answerHtml(model: CardModel, state: AnswerState = {}, pre = 'tf'): string {
  const { done, note, sent } = state;
  const mark = model.mark;
  const list = model.rows.map((row, i) => rowHtml(row, state, `${pre}-why-${model.seat}-${i}`, false));
  // the row just done stands where it stood, whether or not the fresh answer still has it
  if (done && done.id !== mark?.id) {
    const i = model.rows.findIndex((r) => r.id === done.id);
    if (i >= 0) list.splice(i, 1);
    list.splice(Math.min(done.at, list.length), 0, doneHtml(done, false));
  }
  // a refusal whose row is gone still says why
  if (note && note.id !== sent?.id && note.id !== mark?.id && !model.rows.some((r) => r.id === note.id)) {
    list.splice(Math.min(note.at, list.length), 0, `<div class="recipe"><span class="ic">${escapeHtml(note.icon)}</span><div class="tf-main fs-xs bad">${escapeHtml(note.text)}</div></div>`);
  }
  const thin = !mark ? '' : done?.id === mark.id ? doneHtml(done, true) : rowHtml(mark, state, `${pre}-why-${model.seat}-mark`, true);
  return list.slice(0, ROWS_MAX).join('') + thin;
}

/** The buttons of the answer drawn in `el`, for this `model`. `changed`: something is to be drawn again. */
export function bindAnswer(el: HTMLElement, model: CardModel, desk: Desk, show: (what: 'listing' | 'recipe', id: string | number) => void, changed: () => void, now: () => number = () => performance.now()) {
  el.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
    if (!b || b.disabled) return;
    const what = b.dataset.do as Press;
    // (the second click of a double click lands on the "Pay" that the first one brought: it is not a yes)
    // (nor on the question of a gift; a finger's double tap may not count itself: `Desk.press` has DOUBLE_MS)
    if ((what === 'pay' || what === 'free') && e.detail > 1) return;
    const id = b.closest<HTMLElement>('[data-row]')?.dataset.row;
    const at = model.rows.findIndex((r) => r.id === id);
    const row = at >= 0 ? model.rows[at] : model.mark?.id === id ? model.mark : undefined;
    if (!row) return;
    if (desk.press(row, at >= 0 ? at : model.rows.length, what, now()) === 'show') return show(row.act!.args[0] as 'listing' | 'recipe', row.act!.args[1]);
    changed();
  };
  // a key held down presses once
  el.onkeydown = (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
  };
}

/** Words that stay on one line (the sub-title breaks at its dot). */
const whole = (text: string): string => escapeHtml(text).replaceAll(' ', '\u00a0');

/** The card's frame: the title, the question, and the places the rest goes in. */
export function cardHtml(m: CardModel): string {
  return `<h2 class="title">${escapeHtml(m.name)}<span class="sub">${whole(m.trade)} · ${whole(m.place)}</span><button class="x" data-close aria-label="Close">✕</button></h2>
    <div class="tf-q">${escapeHtml(m.question)}</div><div class="tf-line" role="status"></div><div class="tf-answer"></div><div class="tf-foot row"></div>`;
}

export const lineHtml = (line: readonly CardLine[]): string => line.map((l) => `<div>${l.who ? `${escapeHtml(l.who)}: ` : ''}"${escapeHtml(l.text)}"</div>`).join('');

/** The station's door, and how the resident's patron knows you. */
export function footHtml(station: string | undefined, standing?: { patron: string; tier: number }): string {
  const t = standing && REP_TIERS[standing.tier];
  const patron = standing && standing.patron.charAt(0).toUpperCase() + standing.patron.slice(1);
  return `${station ? `<button data-foot>Open the ${escapeHtml(station)}</button>` : ''}<span class="spacer"></span>${t ? `<span class="fs-xs dim">${escapeHtml(patron!)}: <span style="color:${t.color}">${t.name}</span></span>` : ''}`;
}

/** What the page remembers of your last visit, as facts for the words (a later visit says it once). */
function pastFacts(g: Game, seat: SeatId, acts: Acts): Facts {
  switch (seat) {
    case 'trader':
      return acts.sale ? { lastSale: acts.sale } : {};
    case 'vault_clerk': {
      const stored = takeStored(g);
      return { ...(acts.fetch && { lastFetch: acts.fetch }), ...(stored && { stored }) };
    }
    case 'apothecary': {
      const item = madeOf(g, 'brewed');
      return { ...(acts.filled && { lastFill: {} }), ...(item && { brewed: { item } }) };
    }
    case 'smith': {
      const item = madeOf(g, 'lastPiece');
      return { ...(acts.mended && { lastRepair: {} }), ...(item && { lastPiece: { item } }) };
    }
    case 'innkeeper':
      return acts.gift ? { lastGift: acts.gift } : {};
    case 'gate_wardens':
    case 'courier': {
      const p = acts.pin;
      if (!p) return {};
      const dir = compass(p.x - g.p.x, p.y - g.p.y);
      if (seat === 'gate_wardens') return { lastPin: { beast: p.name, dir } };
      return p.mat ? { lastPin: { mat: p.mat, dir }, ...(countMat(g.p.inv, p.mat) > 0 && { have: { mat: p.mat } }) } : {};
    }
  }
}

// ------------------------------------------------------------------------------------------------ the card
export class ResidentCard {
  el: HTMLElement;
  private seat: SeatId | null = null;
  private line: CardLine[] = [];
  private past: Facts = {};
  /** What each place of the card holds: it is written only when it changes. */
  private html = { line: '', answer: '', foot: '' };
  private timer = 0;
  private age = 0;
  /** A pointer is down on the card: a row must not move under the finger. */
  private down = false;
  /** To be drawn again at the next tick. */
  private soon = false;
  private visits = 0;
  /** Linus's notices on the card, and when they come down (game time): one that goes before was filled. */
  private board = new Map<number, number>();
  /** By seat, the page time a card that threw may be tried again. */
  private rest = new Map<SeatId, number>();

  constructor(
    private ui: UI,
    private g: Game,
    private now: () => number = () => performance.now(),
  ) {
    const el = (this.el = document.createElement('div'));
    el.id = 'resident';
    el.className = 'panel frame';
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    ui.root.appendChild(el);
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) this.leave();
      else if (b.hasAttribute('data-foot')) this.visit();
    });
    el.addEventListener('pointerdown', () => (this.down = true));
    for (const up of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(up, () => (this.down = false));
    // (a press anywhere but on a button takes the question of a gift back; the rows' buttons do it themselves)
    document.addEventListener('pointerdown', (e) => {
      if (this.seat && !(e.target as Element).closest?.('#resident button') && deskOf(this.g, this.seat).unask()) this.soon = true;
    }, true);
    g.on('death', () => this.close());
  }

  get isOpen() {
    return this.seat !== null;
  }

  open(seat: SeatId) {
    const now = this.now();
    if (now < (this.rest.get(seat) ?? 0)) return;
    const model = this.model(seat);
    if (!model) return;
    this.close();
    this.ui.profile.close();
    this.ui.openStation(null);
    this.ui.hideTip();
    this.seat = seat;
    const desk = deskOf(this.g, seat);
    // (what left before the card was last closed is settled quietly)
    desk.tick(now);
    desk.reply = desk.note = undefined;
    this.past = pastFacts(this.g, seat, desk.acts);
    this.line = this.speak(seat, { ...model.facts, ...this.past });
    // (just put away: said now or not at all)
    delete this.past.stored;
    this.board.clear();
    this.el.innerHTML = cardHtml(model);
    this.el.setAttribute('aria-label', model.name);
    this.el.classList.add('open');
    this.html = { line: '', answer: '', foot: '' };
    this.timer = this.age = 0;
    this.render(model);
    this.ui.underFrame(this.el);
    this.ui.clearOf(this.el);
    // (not out of the chat box, where one may be writing)
    if (!this.ui.chatFocused) this.el.focus({ preventScroll: true });
  }

  close() {
    if (!this.seat) return;
    const desk = deskOf(this.g, this.seat);
    desk.armed = desk.gift = desk.note = desk.done = undefined;
    this.seat = null;
    this.down = false;
    this.el.classList.remove('open');
    this.el.innerHTML = '';
    this.ui.hideTip();
  }

  /** The player closes it: who walked along with them stops. */
  leave() {
    const { g, seat } = this;
    if (seat && TOWNSFOLK[seat].bodies.some((b) => g.residentAt(b.key)?.moving)) g.stopAction();
    this.close();
  }

  /** Every frame; nothing while closed. */
  update(dt: number) {
    const seat = this.seat;
    if (!seat) return;
    if (this.ui.profile.isOpen) return this.close();
    if ((this.timer -= dt) > 0) return;
    this.timer = 0.25;
    this.age += 0.25;
    // away from the person and from their station
    if (!this.g.nearSeat(seat)) return this.close();
    if (deskOf(this.g, seat).tick(this.now()) || this.soon) this.age = 1;
    this.soon = false;
    if (this.age >= 1) this.render();
  }

  private model(seat: SeatId): CardModel | null {
    try {
      return townAnswer(this.g, seat, this.g.now);
    } catch (err) {
      console.error(err);
      this.rest.set(seat, this.now() + REST_MS);
      return null;
    }
  }

  private speak(seat: SeatId, facts: Facts, did?: string): CardLine[] {
    const hash = (hash2(SEATS.indexOf(seat), this.visits++, Math.floor(this.g.now)) * 0x100000000) >>> 0;
    return greet(seat, facts, deskOf(this.g, seat).said, this.now(), realmDay(this.g.now), this.g.p.name, hash, did);
  }

  private render(fresh?: CardModel) {
    const seat = this.seat;
    if (!seat || this.down) return;
    const model = fresh ?? this.model(seat);
    if (!model) return this.close();
    this.age = 0;
    const desk = deskOf(this.g, seat);
    desk.sync(model);
    if (seat === 'vault_clerk' && this.beaten(model)) desk.reply ??= { did: 'gone', slots: {} };
    const reply = desk.reply;
    desk.reply = undefined;
    if (reply) {
      let line: CardLine[];
      if (reply === 'fresh') {
        // (asked by nobody: it does not count as asking again)
        desk.said.at = undefined;
        line = this.speak(seat, { ...model.facts, ...this.past });
      } else {
        const slots = reply.slots ?? model.facts[reply.did];
        line = slots ? this.speak(seat, { [reply.did]: slots }, reply.did) : [];
      }
      if (line.length) this.line = line;
    }
    const station = this.station(seat);
    const patron = TOWNSFOLK[seat].patron;
    this.put('line', '.tf-line', lineHtml(this.line));
    this.put('foot', '.tf-foot', footHtml(station?.name, patron ? { patron: PATRON_BY_ID[patron].name, tier: repTier(repOf(mine(this.g), patron)) } : undefined));
    const box = this.put('answer', '.tf-answer', answerHtml(model, desk));
    bindAnswer(
      this.el.querySelector<HTMLElement>('.tf-answer')!,
      model,
      desk,
      (what, id) => {
        this.close();
        this.ui.showInStation(what, id);
      },
      // (the press is answered at once, the pointer still counted as down or not)
      () => ((this.down = false), this.render()),
      this.now,
    );
    // the button that had the keyboard keeps it
    if (box) (this.el.querySelector<HTMLElement>(box) ?? this.el).focus({ preventScroll: true });
  }

  /**
   * Did somebody fill one of the notices the card showed? (The player cannot: the board's window closes the card.) Only
   * the board tells: a row also goes when the goods do.
   */
  private beaten(model: CardModel): boolean {
    const { g, board } = this;
    const open = new Map((g.s.contracts?.open ?? []).map((c) => [c.id, c.expiresAt]));
    let gone = false;
    for (const [id, ends] of board) if (!open.has(id) && ends - g.now > NEAR_END) gone = true;
    board.clear();
    for (const { id } of model.rows) {
      const n = id.startsWith('notice:') ? Number(id.slice(7)) : NaN;
      if (open.has(n)) board.set(n, open.get(n)!);
    }
    return gone;
  }

  /** Write a place of the card if it changed. Returns where the focus was inside it, as a selector. */
  private put(key: 'line' | 'answer' | 'foot', sel: string, html: string): string | null {
    if (this.html[key] === html) return null;
    this.html[key] = html;
    const el = this.el.querySelector<HTMLElement>(sel)!;
    const had = document.activeElement as HTMLElement | null;
    const row = had && el.contains(had) ? had.closest<HTMLElement>('[data-row]')?.dataset.row : undefined;
    el.innerHTML = html;
    return row === undefined ? null : `[data-row="${row}"] button:not([disabled])`;
  }

  /** The seat's station in the town. */
  private station(seat: SeatId): Station | undefined {
    const t = residentsTown(this.g);
    if (!t) return undefined;
    const town = townOf(t.plan.hub)!;
    return this.g.world.stations.find((s) => s.id === TOWNSFOLK[seat].station && insideTown(town, s.x - t.x, s.y - t.y));
  }

  /** The foot's button: Kit's and the wardens' is the board, on their slate (slates.ts). */
  private visit() {
    const seat = this.seat;
    const st = seat && this.station(seat);
    if (!st) return;
    this.close();
    this.ui.goToStation(st, seat === 'courier' ? 'where' : seat === 'gate_wardens' ? 'beasts' : 'notices');
  }
}
