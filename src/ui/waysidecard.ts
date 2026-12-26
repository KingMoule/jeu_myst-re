// The cards of the first lands (docs/design/first-lands.md §2c, §3), on one frame: a waysider's (their question, one line,
// their rows, their quest) and a place's (`landCard`, a button an act). Drawn as a resident's card (townsfolk.ts); what
// they say and which rows are true: game/townanswers/wayside.ts. Opening sends nothing: a button takes, never the tap.
import { escapeHtml } from '../core/util';
import { hash2 } from '../core/rng';
import { LAND } from '../data/lands';
import { WAYSIDE_IDS, type WaysideId } from '../data/waysiders';
import { landCard, type LandCard } from '../game/firstlands';
import type { Game } from '../game/game';
import { OPS, refusalOf, act as sendOp, type OpDef, type OpName } from '../game/ops';
import { PLACE_REACH } from '../game/places';
import { defOf } from '../game/quests';
import { realmDay } from '../game/ruins';
import { waysideAnswer, waysideGreet, type WaysideModel, type WaysideRow } from '../game/townanswers/wayside';
import type { CardLine, CardModel, CardRow } from '../game/townkit';
import type { Memory } from '../game/townvoice';
import { DOUBLE_MS, SHOW_MS, WAIT_MS, answerHtml, cardHtml, lineHtml, type AnswerState } from './townsfolk';
import type { UI } from './ui';
import { onLeaf } from './leafcard';
import './leafcard.css';
import './waysidecard.css';
import { signs } from './kit/signs';
import { actSign, costSign } from './placesigns';
import { winHead } from './kit/kit';
import { nameMenu } from './kit/menus';

/** The op of Marten's swap; until ops.ts has it, the row stands without its button. */
export const SWAP_OP = 'waysideSwap';
const CLICK_TO = /\s*\bClick to [^.!?]*[.!?]?/g;

/** What a place says of itself on its card: its plate's line, less "Click to ...", which the buttons say. */
export const placeLine = (card: LandCard): string => card.line.replace(CLICK_TO, '');

/**
 * A place's acts, a row each: its picture, what it gives, what it takes beside the button that takes it, and why not. A
 * reason that several acts in a row share is said once, over them; so is "Takes nothing." where no act takes a thing.
 */
export function placeRowsHtml(card: LandCard, state: AnswerState = {}): string {
  const { kind } = LAND[card.id], { acts } = card;
  const free = acts.length > 1 && acts.every((a) => !a.cost);
  // (the good a cost names is drawn beside it, unless a row's own picture is that good)
  const shown = new Set(acts.map((a) => actSign(kind, a.act)));
  const priced = (cost: string) => (shown.has(costSign(cost)) ? '' : costSign(cost));
  let html = free ? '<div class="wp-all fs-xs dim">Takes nothing.</div>' : '';
  let over = '';
  acts.forEach((a, i) => {
    const waiting = state.sent?.id === a.act;
    const again = !!a.why && acts[i - 1]?.why === a.why;
    if (!again) over = '';
    if (a.why && !again && acts[i + 1]?.why === a.why) {
      over = `wc-why-${card.id}-${i}-all`;
      html += `<div class="wp-all bad" id="${over}">${escapeHtml(a.why)}</div>`;
    }
    // (while its op is away a row's own reason says nothing: the state under it is moving)
    const why = over || waiting ? '' : (a.why ?? (state.note?.id === a.act ? state.note.text : ''));
    const rid = `wc-why-${card.id}-${i}`;
    const button = `<button data-do="go" aria-label="${escapeHtml(`${a.label}: ${a.gain}`)}"${a.why || waiting ? ' disabled' : ''}${over || why ? ` aria-describedby="${over || rid}"` : ''}>${escapeHtml(a.label)}</button>`;
    const takes = free ? '' : `<span class="wp-cost dim">${a.cost ? `${priced(a.cost)}Takes ${escapeHtml(a.cost)}` : 'Takes nothing.'}</span>`;
    html += `<div class="recipe${free ? ' wp-free' : ''}" data-row="${escapeHtml(a.act)}"><span class="ic">${actSign(kind, a.act)}</span><div class="k-main tf-main"><div class="wp-gain">${escapeHtml(a.gain)}</div><div class="wp-do">${takes}${button}</div>${why ? `<div class="fs-xs bad" id="${rid}">${escapeHtml(why)}</div>` : ''}</div></div>`;
  });
  return html;
}
/** A waysider's rows as the residents' markup draws them (the act's `op` is not read: the card binds its own). */
const personRows = (rows: readonly WaysideRow[]): CardRow[] =>
  rows.map(({ act, ...row }) => ({ ...row, ...(act && (act.do !== 'swap' || Object.hasOwn(OPS, SWAP_OP)) && { act: { label: act.label, op: 'pin' as const, args: [] } }) }));

/** The quest row and the rows, of either card. A place shows every act it has: the Answering Reeds have four. */
export function waysideAnswerHtml(model: WaysideModel | LandCard, state: AnswerState = {}): string {
  if (!('facts' in model)) return placeRowsHtml(model, state);
  return answerHtml({ seat: model.id, rows: personRows(model.rows), quest: model.quest } as unknown as CardModel, state, 'wc');
}
/** The frame: a waysider's as a resident's; a place's its name, its line and its acts. */
export function waysideCardHtml(model: WaysideModel | LandCard): string {
  if ('facts' in model) return cardHtml(model as unknown as CardModel);
  return `${winHead({ title: escapeHtml(model.name) })}<div class="cut-scroll"><div class="tf-line" role="status"></div><div class="tf-answer"></div></div>`;
}

type Open = { who: WaysideId } | { land: string };
interface Sent {
  row: string;
  op: string;
  since: number;
  /** The rows as they were when it left. */
  was: string;
  /** What they say to it, once it is done. */
  did?: string;
  /** The realm said yes (page time). */
  yes?: number;
}

export class WaysideCard {
  el: HTMLElement;
  private at: Open | null = null;
  private line: CardLine[] = [];
  private html = { line: '', answer: '' };
  private sent?: Sent;
  private note?: AnswerState['note'];
  private pressedAt = -Infinity;
  private timer = 0;
  private age = 0;
  /** A pointer is down on the card: a row must not move under the finger. */
  private down = false;
  private soon = false;
  private visits = 0;
  private readonly said = new Map<WaysideId, Memory>();

  constructor(
    private ui: UI,
    private g: Game,
    private now: () => number = () => performance.now(),
    /** The place whose card is open ('' for none): the world does not say its name and its line a second time. */
    private reads: (land: string) => void = () => {},
  ) {
    const el = (this.el = document.createElement('div'));
    el.id = 'wayside';
    nameMenu(el, 'wayside');
    el.className = 'panel frame';
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    ui.root.appendChild(el);
    el.addEventListener('click', (e) => this.click(e as MouseEvent));
    el.addEventListener('pointerdown', () => (this.down = true));
    for (const up of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(up, () => (this.down = false));
    // (a key held down presses once)
    el.addEventListener('keydown', (e) => {
      const k = e as KeyboardEvent;
      if (k.repeat && (k.key === 'Enter' || k.key === ' ')) k.preventDefault();
    });
    g.on('death', () => this.close());
    g.on('link', () => this.close());
    g.on('op', (op: string, ok: boolean, err: string | undefined, msg: string | undefined, left: number) => {
      if (this.sent?.op === op && !left) this.answered(ok, err, msg);
    });
  }

  get isOpen() {
    return this.at !== null;
  }

  /** A waysider's card (a tap on them). */
  openPerson(who: WaysideId) {
    this.open({ who });
    this.ui.marchbook?.met(`person.${who}`);
  }

  /** A `card` place's, once the player stands by it. */
  openPlace(land: string) {
    this.open({ land });
  }

  close() {
    if (!this.at) return;
    this.at = null;
    this.reads('');
    this.sent = this.note = undefined;
    this.down = this.soon = false;
    this.el.classList.remove('open');
    this.el.innerHTML = '';
  }

  /** The player closes it: who walked along with them stops. */
  leave() {
    if (this.at && 'who' in this.at && this.g.residentAt(this.at.who)?.moving) this.g.stopAction();
    this.close();
  }

  /**
   * Words the game would toast: true when this card says them instead: the one it shows, about the quest `of`; or ('op')
   * the refusal of what was pressed here, which its row says.
   */
  hears(text: string, from: string, of?: string): boolean {
    if (!this.at) return false;
    if (from === 'op') return this.sent?.op === of;
    if (!('who' in this.at) || from !== this.at.who || !of) return false;
    this.note = { id: `quest:${of}`, at: 0, icon: '📜', text, said: { quest: of, title: defOf(this.g, of)?.title ?? '' } };
    this.soon = true;
    return true;
  }

  /** Every frame; nothing while closed. */
  update(dt: number) {
    const at = this.at;
    if (!at) return;
    if (this.ui.profile.isOpen) return this.close();
    if ((this.timer -= dt) > 0) return;
    this.timer = 0.25;
    this.age += 0.25;
    if (!this.near(at)) return this.close();
    if (this.tick() || this.soon) this.age = 1;
    this.soon = false;
    if (this.age >= 1) this.render();
  }

  private near(at: Open): boolean {
    const { g } = this;
    if ('who' in at) return g.nearPerson(at.who);
    const site = g.world.places?.find((p) => p.id === at.land);
    // (a step more than the act's reach: the row says to go closer before the card goes)
    return !g.delve && !!site && Math.hypot(g.p.x - site.x - 0.5, g.p.y - site.y - 0.5) <= PLACE_REACH + 1;
  }

  private model(at: Open | null = this.at): WaysideModel | LandCard | null {
    if (!at) return null;
    try {
      return 'who' in at ? waysideAnswer(this.g, at.who) : landCard(this.g, at.land);
    } catch (err) {
      console.error(err);
      return null;
    }
  }

  private open(at: Open) {
    const model = this.model(at);
    if (!model) return;
    this.close();
    this.ui.resident?.close();
    this.ui.reads?.close();
    this.ui.profile.close();
    this.ui.openStation(null);
    this.ui.hideTip();
    this.at = at;
    this.reads('land' in at ? at.land : '');
    this.line = 'facts' in model ? this.speak(model) : [];
    this.el.innerHTML = signs(waysideCardHtml(model));
    this.el.setAttribute('aria-label', model.name);
    this.el.classList.add('open');
    this.html = { line: '', answer: '' };
    this.timer = this.age = 0;
    this.render(model);
    onLeaf(this.el);
    this.ui.underFrame(this.el);
    this.ui.clearOf(this.el);
    if (!this.ui.chatFocused) this.el.focus({ preventScroll: true });
  }

  private speak(model: WaysideModel, did?: string): CardLine[] {
    const who = model.id;
    let mem = this.said.get(who);
    if (!mem) this.said.set(who, (mem = { last: [], once: [] }));
    const hash = (hash2(WAYSIDE_IDS.indexOf(who), this.visits++, Math.floor(this.g.now)) * 0x100000000) >>> 0;
    const facts = did ? { [did]: model.facts[did] ?? {} } : model.facts;
    return waysideGreet(who, facts, mem, this.now(), realmDay(this.g.now), this.g.p.name, hash, did);
  }

  private render(fresh?: WaysideModel | LandCard) {
    if (!this.at || this.down) return;
    const model = fresh ?? this.model();
    if (!model) return this.close();
    this.age = 0;
    // (a place's line is its plate's, less "Click to ...": the buttons say it; a waysider's, what they said)
    const line = 'facts' in model ? lineHtml(this.line) : escapeHtml(placeLine(model));
    this.put('line', line);
    this.put('answer', waysideAnswerHtml(model, { note: this.note, sent: this.sent && { id: this.sent.row } }));
  }

  /** Write a place of the card if it changed; a button that had the keyboard keeps it. */
  private put(key: 'line' | 'answer', html: string) {
    if (this.html[key] === html) return;
    this.html[key] = html;
    const el = this.el.querySelector<HTMLElement>(`.tf-${key}`)!;
    const had = document.activeElement as HTMLElement | null;
    const row = had && el.contains(had) ? had.closest<HTMLElement>('[data-row]')?.dataset.row : undefined;
    el.innerHTML = signs(html);
    if (row !== undefined) (el.querySelector<HTMLElement>(`[data-row="${row}"] button:not([disabled])`) ?? this.el).focus({ preventScroll: true });
  }

  private click(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) return this.leave();
    // (the second click of a double click is not a second yes)
    if (b.disabled || !b.dataset.do || e.detail > 1) return;
    this.press(b.closest<HTMLElement>('[data-row]')?.dataset.row, b.dataset.do === 'quest' ? Number(b.dataset.act) : undefined);
    this.down = false;
    this.render();
  }

  /** A button: the `quest`th of the quest row, else the row's own. One at a time. */
  private press(row: string | undefined, quest?: number) {
    const model = this.model();
    if (!model || !row || this.sent || this.now() - this.pressedAt < DOUBLE_MS) return;
    if (!('facts' in model)) {
      const act = model.acts.find((a) => a.act === row);
      if (act && !act.why) this.send(model, row, 'landAct', [model.id, row]);
      return;
    }
    if (quest !== undefined) {
      const act = model.quest?.acts[quest];
      if (act && !act.why) this.send(model, row, act.op, act.args, act.op === 'questClaim' ? `${act.args[0]}_end` : act.op === 'questAccept' ? 'fresh' : undefined);
      return;
    }
    const r = model.rows.find((x) => x.id === row);
    if (!r?.act || r.why) return;
    if (r.act.do === 'pin') return this.pin(r.act.to);
    if (r.act.do === 'step') return this.stepUp();
    if (Object.hasOwn(OPS, SWAP_OP)) this.send(model, row, SWAP_OP, [], 'swapped');
  }

  private pin([x, y, name, lo, hi]: [number, number, string, number, number]) {
    const { guide } = this.g.world;
    guide?.setGround?.({ x, y, name, band: [lo, hi] });
    guide?.update(this.g.p.x, this.g.p.y, this.g.now);
    this.g.toast('Pinned. Follow the gold arrow.');
  }

  /** As a click on the sack: the walk there, then the step into the chalk. The card goes, so the ring can be seen. */
  private stepUp() {
    const site = this.g.world.places?.find((p) => p.id === 'fl_sack');
    if (!site) return;
    this.close();
    this.g.clickWorld(site.x + 0.5, site.y + 0.5);
  }

  private send(model: WaysideModel | LandCard, row: string, op: string, args: readonly (string | number)[], did?: string) {
    this.note = undefined;
    this.pressedAt = this.now();
    this.sent = { row, op, since: this.pressedAt, was: waysideAnswerHtml(model), did };
    const answer = (sendOp as (g: Game, op: OpName, ...a: (string | number)[]) => unknown)(this.g, op as OpName, ...args);
    // (with no server the op has run: what it returned is its answer)
    if (this.g.remoteOp) return;
    const def = (OPS as Record<string, OpDef>)[op];
    const err = def.ok!(answer);
    this.answered(err === null, err ?? undefined, def.msg?.(answer));
    if (this.sent) this.settle();
  }

  private answered(ok: boolean, code = '', words?: string) {
    const s = this.sent!;
    this.soon = true;
    if (ok) return void (s.yes = this.now());
    this.sent = undefined;
    this.note = { id: s.row, at: 0, icon: '📜', text: words || refusalOf(this.g, s.op, code) };
  }

  /** Done: the card shows what is true now, and they say their word on it. */
  private settle() {
    const { did } = this.sent!;
    this.sent = undefined;
    this.soon = true;
    const model = this.model();
    if (!did || !model || !('facts' in model)) return;
    // (the greeting after a quest is taken is asked by nobody: it does not count as asking again)
    const mem = this.said.get(model.id);
    if (did === 'fresh' && mem) mem.at = undefined;
    const line = this.speak(model, did === 'fresh' ? undefined : did);
    if (line.length) this.line = line;
  }

  /** What was sent is done or given up on. True when the card changed. */
  private tick(): boolean {
    const s = this.sent;
    if (!s) return false;
    const now = this.now();
    if (s.yes === undefined) {
      if (now - s.since < WAIT_MS) return false;
      this.sent = undefined;
      this.note = { id: s.row, at: 0, icon: '📜', text: 'No answer. Try again.' };
      return true;
    }
    const model = this.model();
    if (now - s.yes < SHOW_MS && model && waysideAnswerHtml(model) === s.was) return false;
    this.settle();
    return true;
  }
}
