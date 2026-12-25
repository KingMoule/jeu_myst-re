// A resident's card (docs/design/town/ui.md §4): their question, one line, the answer's rows with their buttons, the
// station's door. The answers come from townanswers.ts, the words from townvoice.ts. `answerHtml` / `bindAnswer` and the
// `Desk` behind them are the rows' alone, shared with the station's slate. Loaded the first time somebody is met.
import { cardIcon } from './maticon';
import { escapeHtml, fmtGold } from '../core/util';
import { hash2 } from '../core/rng';
import { REALM2_HUBS } from '../data/realm2';
import { MARKS, SEATS, TOWNSFOLK, type MarkId, type SeatId } from '../data/townsfolk';
import { LINES, type Facts, type Slots } from '../data/townlines';
import { mine } from '../game/actor';
import { madeOf, takeStored } from './deeds';
import { PATRON_BY_ID, REP_TIERS, qtyName, repOf, repTier } from '../game/contracts';
import type { Game } from '../game/game';
import { countMat } from '../game/inventory';
import { OPS, refusalOf, act as sendOp, type OpDef, type OpName } from '../game/ops';
import { TOWN_SENDER, carriedRow, parcelRows, questBag } from '../game/parcels';
import { insideTown, townOf } from '../game/realm/town';
import { defOf, questView } from '../game/quests';
import { realmDay } from '../game/ruins';
import { mobsName, tallyView } from '../game/tally';
import { townAnswer } from '../game/townanswers';
import { goldWord } from '../game/townanswers/common';
import { beltPlan } from '../game/townanswers/gear';
import { weighAct, weighReply } from '../game/townanswers/pell';
import { bandOf } from '../game/realm/bandkit';
import { PARCEL_LIFE, ROWS_MAX, TALLY_KILLS, WEIGH_COST, WEIGH_MAT, compass, residentsTown, townWire, type CardAct, type CardLine, type CardModel, type CardOp, type CardQuest, type CardRow, type ParcelRow } from '../game/townkit';
import { greet, type Memory } from '../game/townvoice';
import { weighLists, type Guess } from '../game/weigh';
import type { Station } from '../game/world';
import type { Band } from '../game/worldlike';
import type { UI } from './ui';
import { onLeaf } from './leafcard';
import './leafcard.css';
import './townsfolk.css';
import { signs } from './kit/signs';
import { winHead } from './kit/kit';
import { nameMenu } from './kit/menus';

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

/** The ops that go to the realm, a card's rows' and its quest row's; `pin`, `unpin` and `show` are the page's own. */
type Sending = Exclude<CardOp, 'pin' | 'unpin' | 'show'> | CardQuest['acts'][number]['op'];
/** What a button was pressed for: its own action, the second step of a price, leaving it, or the yes of a gift. */
export type Press = 'go' | 'pay' | 'no' | 'free';

/** What a gift's button asks before anything leaves the bags; null: the row gives nothing away. */
function giftAsk(act: CardRow['act']): string | null {
  if (act?.op === 'markGive') return `Give ${act.args[1]} for free?`;
  return act?.op === 'potGive' ? `Put ${act.args[1]} in for free?` : null;
}

/** A riddle's row (townanswers/pell.ts): its id is this and the quest's. */
const WEIGH = 'weigh:';
/** What such a row shows under its words: the three lists, what is chosen in each ('': not named), and the button. */
export interface Weighing {
  lists: { part: keyof Guess; label: string; names: readonly string[]; chosen: string }[];
  act: CardAct;
  why?: string;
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
  /** A word under a row: a refusal, or no answer. `said`: a resident's own answer, and about which quest. */
  note?: { id: string; at: number; icon: string; text: string; said?: { quest: string; title: string } };
  /** What to do next in the quest just taken on, or moved on, here. */
  next?: NextStep;
  /** A riddle's row, by its id: without this it is its words alone. */
  weighing?: (id: string) => Weighing;
}

/** A running quest's step as the card tells it; `where`: where the rest of it is. */
export interface NextStep {
  id: string;
  title: string;
  text: string;
  where?: string;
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
  /** `parcelTake`: the row as it was taken (the town's own bag: made up, it has no number yet). */
  parcel?: ParcelRow;
  /** `tallyTake`, `tallyPay`: the kind it is of (paid, the character's own record has it no more). */
  mob?: string | null;
  /** `bandAsk`: who was asked. */
  who?: string;
  /** The realm said yes (page time, from the first tick after it). */
  yes?: number;
  /** They have answered in words (`tell`): there is nothing more to wait for. */
  told?: true;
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
  /** The parcel last seen in your hands (never a return bag): Kit speaks of it once it is gone. */
  parcel?: { id: number; to: string; who: string; gold: number; at: number };
}

const hubName = (g: Game, hub: string): string => townWire(g).posts?.find((p) => p[0] === hub)?.[1] ?? REALM2_HUBS.find((h) => h.id === hub)?.name ?? hub;

/** The row `parcelTake` [id, hub] is about to take. */
function parcelOf(g: Game, id: number, hub?: string): ParcelRow | undefined {
  if (id !== 0) return (g.remoteOp ? townWire(g).parcels : parcelRows(g))?.find((r) => r[0] === id);
  const to = hub ?? questBag(g, g.now);
  return to ? [0, TOWN_SENDER, to, 0, g.now, 0, 0] : undefined;
}

const parcelMemo = ([id, who, to, gold, at]: ParcelRow): Acts['parcel'] => ({ id, to, who, gold, at });

/** What Kit says of the parcel you carried and carry no more: delivered, or its day ran out. */
function parcelPast(g: Game, acts: Acts): Facts {
  const was = acts.parcel;
  const held = carriedRow(g);
  const rows = (g.remoteOp ? townWire(g).parcels : parcelRows(g)) ?? [];
  let facts: Facts = {};
  // (its row is in the realm's list while it lasts, whether or not the wire has said yet that it is taken)
  if (was && !rows.some((r) => r[0] === was.id)) {
    acts.parcel = undefined;
    // (a bag of the town holds no coin: nothing is said of one that ran out)
    if (g.now - was.at < PARCEL_LIFE) facts = was.to === 'gullwick' ? { sawSea: {} } : { wentTo: { dest: hubName(g, was.to) } };
    else if (was.gold) facts = { parcelBack: { who: was.who } };
  }
  if (held && !held[6]) acts.parcel = parcelMemo(held);
  return facts;
}

/** The offer a `bandAsk` [key, number] is of. */
const offerOf = (g: Game, [key, n]: readonly (string | number)[]) => bandOf(g)?.offers.find((o) => o.key === key && o.n === n);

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
    // (slice B2: ticket B2-10)
    case 'tallyTake':
      return g.p.town?.tally?.run ? 0 : 1;
    case 'tallyPay':
      return g.p.town?.tally?.run ? 1 : 0;
    case 'parcelTake':
      return g.p.town?.parcel?.id === args[0] ? 0 : 1;
    // (how a weighing's answer is told apart: Pell may say the same count as the last time, so `said` is not looked at.
    // Every weighing takes something from the save: the day's free one (`weigh.day` becomes today) or WEIGH_COST essence.
    // This one number falls by that either way)
    case 'weigh':
      return countMat(g.p.inv, WEIGH_MAT) + (g.p.town?.weigh?.day === realmDay(g.now) ? 0 : WEIGH_COST);
    // (who said yes is offered no more)
    case 'bandAsk':
      return offerOf(g, args) ? 1 : 0;
    case 'questAccept': {
      const run = g.p.quests?.a[String(args[0])];
      return run && !run.x ? 0 : 1;
    }
    case 'questClaim':
      return g.p.quests?.a[String(args[0])] ? 1 : 0;
    // (the step goes up)
    case 'questHandOver':
      return -(g.p.quests?.a[String(args[0])]?.s ?? 0);
    case 'townTalk':
      return -(g.p.quests?.a[String(args[1])]?.s ?? 0);
  }
}

/** The quest row's id among the rows. */
const questRow = (quest: CardQuest): string => `quest:${quest.id}`;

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
  /** `parcel`: the one refused (a bag of the town's: 0, told by its hub), whose row the next parcel takes over (`sync`). */
  note?: AnswerState['note'] & { parcel?: { id: number; to?: string; code: string } };
  /** The quest last taken on or moved on here, while the card is open (`next`). */
  after?: string;
  /** Where the tally's pin leads: it goes when the tally is paid. */
  private hunt?: { x: number; y: number };
  /** What they should answer next (the card takes it): a bank's trigger and its slots, or a fresh greeting. */
  reply?: { did: string; slots?: Slots } | 'fresh';
  /** One given up on whose yes came after all. */
  private late?: Sent;
  /** The lines they have said (townvoice.ts `greet`). */
  readonly said: Memory = { last: [], once: [] };
  readonly acts: Acts = {};
  private dirty = false;
  /** When a button of the quest row, or a riddle's, was last pressed (page time). */
  private askedAt = -Infinity;
  /** What is chosen in each riddle's lists, by row id: kept while the card is open. */
  readonly guesses = new Map<string, Partial<Guess>>();

  constructor(
    private g: Game,
    readonly seat: SeatId,
    /** Everything the page sent and still waits for, oldest first (`deskOf`). */
    private out: Waiting[] = [],
  ) {}

  /** A name chosen in one of a riddle's lists. */
  pick(id: string, part: keyof Guess, name: string) {
    this.guesses.set(id, { ...this.guesses.get(id), [part]: name });
  }

  /** What a resident says about a quest (`ResidentCard.hears`): under the row it was asked from (a riddle's may stand on another quest's). */
  tell(quest: string, text: string) {
    const s = this.sent;
    const asked = s && (s.op === 'townTalk' ? s.args[1] : s.op === 'questHandOver' ? s.args[0] : undefined) === quest;
    this.note = { id: asked ? s.id : `quest:${quest}`, at: 0, icon: '📜', text, said: { quest, title: defOf(this.g, quest)?.title ?? '' } };
    if (asked) s.told = true;
    this.dirty = true;
  }

  /** The step the quest of `after` is at, in the Questbook's words. */
  get next(): NextStep | undefined {
    const run = this.after !== undefined ? this.g.p.quests?.a[this.after] : undefined;
    const v = run && !run.x ? questView(this.g, this.after!) : null;
    if (!v) return undefined;
    const step = v.steps.find((s) => s.state === 'current');
    const { id, title } = v;
    if (!step) return { id, title, text: 'Done, all of it.', where: 'Your reward waits in the Questbook.' };
    return { id, title, text: `Next: ${step.text}`, ...(v.kind === 'riddle' && { where: 'The clue is in your Questbook.' }) };
  }

  /** A riddle's row as it stands: the lists are `weighLists`, the button `weighAct` of what is chosen. */
  weighing(id: string): Weighing {
    const { places, parts, items } = weighLists(this.g);
    const kept = this.guesses.get(id);
    const lists = (
      [
        ['place', 'A place', places],
        ['part', 'An hour', parts],
        ['item', 'A thing', items],
      ] as const
    ).map(([part, label, names]) => {
      const was = kept?.[part] ?? '';
      // (a name no longer offered shows as not named, and is sent so; it is kept, should it come back)
      return { part, label, names, chosen: names.includes(was) ? was : '' };
    });
    const [place, part, item] = lists.map((l) => l.chosen);
    return { lists, ...weighAct(this.g, id.slice(WEIGH.length), { place, part, item }, this.g.now) };
  }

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
    // (it may cost goods, and another riddle's button may come under a second tap)
    if (act.op === 'weigh') {
      if (now - this.askedAt < DOUBLE_MS) return null;
      this.askedAt = now;
    }
    this.send(row.id, at, row.icon, act.op, act.args, now);
    return null;
  }

  /** The `i`th button of the quest row. */
  ask(quest: CardQuest, i: number, now: number) {
    const act = quest.acts[i];
    this.gift = this.armed = undefined;
    // (a finger's double tap: the second is not the answer to what the first one brought)
    if (!act || act.why || this.sent || now - this.askedAt < DOUBLE_MS) return;
    this.askedAt = now;
    this.send(questRow(quest), 0, '📜', act.op, act.args, now);
  }

  private send(id: string, at: number, icon: string, op: Sending, args: (string | number)[], now: number) {
    this.note = this.done = undefined;
    const parcel = op === 'parcelTake' ? parcelOf(this.g, Number(args[0]), args[1] as string | undefined) : undefined;
    const lack = op === 'townBelt' ? beltLack(this.g) : 0;
    const mob = op === 'tallyTake' || op === 'tallyPay' ? tallyView(this.g, this.g.now)?.mob : undefined;
    const s: Sent = (this.sent = { id, at, icon, op, args, before: probe(this.g, op, args), gold: this.g.p.gold, lack, since: now, parcel, mob, ...(op === 'bandAsk' && { who: offerOf(this.g, args)?.name }) });
    if (this.g.remoteOp) this.out.push({ desk: this, s });
    const answer = (sendOp as (g: Game, op: OpName, ...a: (string | number)[]) => unknown)(this.g, op, ...args);
    // (with no server the op has run: what it returned is its answer)
    if (!this.g.remoteOp) {
      const def: OpDef = OPS[op];
      const err = def.ok!(answer);
      if (err === null) this.succeed(s, now);
      else this.refuse(s, err, def.msg?.(answer));
    }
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
    // (a beast or a good is what they ask after; a tally's pin or a parcel's is neither, and takes the place of the last)
    if (kind === 'tally') this.hunt = { x, y };
    this.acts.pin = kind === 'ground' || kind === 'beast' ? { x, y, name, ...(kind === 'ground' && { mat }) } : undefined;
    this.g.toast('Pinned. Follow the gold arrow.');
  }

  /** The tally is paid: a pin that still leads to its beasts goes. */
  private unpinHunt() {
    const { hunt } = this;
    const { guide } = this.g.world;
    this.hunt = undefined;
    const pin = guide?.pin;
    if (!hunt || !pin?.ground || Math.floor(pin.x) !== Math.floor(hunt.x) || Math.floor(pin.y) !== Math.floor(hunt.y)) return;
    guide!.setGround?.(null);
    guide!.update(this.g.p.x, this.g.p.y, this.g.now);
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
    if (!s.told) this.note = { id: s.id, at: s.at, icon: s.icon, text: 'No answer. Try again.' };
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
    if (s.who && (code === 'gone' || code === 'none')) words ||= `${s.who} has just left.`;
    this.note = { id: s.id, at: s.at, icon: s.icon, text: words || refusalOf(this.g, s.op, code), ...(s.op === 'parcelTake' && { parcel: { id: Number(s.args[0]), to: s.parcel?.[2], code } }) };
    if (code === 'risen' && this.seat === 'apothecary') this.reply = { did: 'rose', slots: {} };
    if (code === 'empty' && s.op === 'potEat') this.reply = { did: 'lastBowl', slots: {} };
  }

  /** Done. The numbers are the character's own, before and after; where they do not show (yet), none is named. */
  private succeed(s: Sent, now: number) {
    const g = this.g;
    this.settled(s);
    // (a wrong answer is a yes too: what they said to it stays)
    if (!s.told) this.note = undefined;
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
      case 'tallyTake': {
        const mob = g.p.town?.tally?.run?.mob ?? s.mob;
        text = `Tally taken${mob ? ` · ${TALLY_KILLS} ${mobsName(mob)}` : ''}`;
        break;
      }
      case 'tallyPay':
        this.unpinHunt();
        text = s.mob ? `${TALLY_KILLS} ${mobsName(s.mob)} tallied` : 'Tallied';
        if (gain > 0) {
          text += ` · ${fmtGold(gain)}`;
          reply('tallyPaid', { gold: goldWord(gain) });
        }
        break;
      case 'parcelTake': {
        text = 'Yours';
        if (!s.parcel) break;
        const [, , to, fee] = s.parcel;
        if (fee) text += ` · ${fmtGold(fee)} on delivery`;
        // (the town's own bag has no number until the realm tells it: the card notes it as it sees it)
        if (s.parcel[0]) this.acts.parcel = parcelMemo(s.parcel);
        reply('parcelTaken', { dest: hubName(g, to) });
        break;
      }
      case 'bandAsk':
        text = s.who ? `${s.who} comes with you` : 'They come with you';
        break;
      // (the count alone, never which; `of 3` is the three lists, whatever the riddle has)
      case 'weigh': {
        const said = g.p.town?.weigh?.said;
        // (until the state shows this weighing, `said` may be the last one's: no count is named)
        if (fell <= 0 || said?.[0] !== String(s.args[0])) {
          text = 'Weighed';
          break;
        }
        const [, right, all] = said;
        text = all ? 'All of it is right' : `${right} of 3 right`;
        this.reply = weighReply(right, all);
        break;
      }
      // (the quest row, or `next`, shows what follows)
      case 'questAccept':
        this.after = String(s.args[0]);
        // (what they greeted with may not hold any more: "You carry no riddle.")
        this.reply = 'fresh';
        return;
      // (their own word on it, where the quest has one: quests2.md)
      case 'questClaim':
        this.after = undefined;
        return this.say(`${s.args[0]}_end`);
      case 'questHandOver':
      case 'townTalk': {
        // (a right answer moves the step on; what is said to any other is the runner's: `tell`)
        if (fell <= 0) return;
        const quest = String(s.args[s.op === 'townTalk' ? 1 : 0]);
        this.after = quest;
        if (s.op === 'townTalk') this.say(`${quest}_yes`);
        return;
      }
    }
    this.done = { id: s.id, at: s.at, icon: s.icon, text: `✓ ${text}`, until: now + DONE_MS };
  }

  /** Their reply of this trigger, where their bank has one. */
  private say(did: string) {
    if (Object.hasOwn(LINES[this.seat], did)) this.reply = { did, slots: {} };
  }

  /** The model as it is now: a gift that is no longer the one asked about is not asked; a second step whose price rose (or whose row no longer offers one) goes back to the first. */
  sync(model: CardModel) {
    const { gift, note } = this;
    // (a refused parcel's row is the next one's as soon as the realm tells it: the word is not said of that one)
    if (note?.parcel) {
      const { id, to, code } = note.parcel;
      const row = model.rows.find(({ act }) => act?.op === 'parcelTake' && act.args[0] === id && (id || (act.args[1] ?? to) === to));
      // (two of them may stand there, and change places)
      if (row) note.id = row.id;
      else this.note = code === 'gone' ? { id: `gone:${id}`, at: note.at, icon: note.icon, text: to ? `The one for ${hubName(this.g, to)}: somebody was first.` : note.text } : undefined;
    }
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
      if (s.told || probe(this.g, s.op, s.args) < s.before || now - s.yes >= SHOW_MS) this.succeed(s, now);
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
function barHtml({ bar, text }: CardRow): string {
  if (!bar) return '';
  const [n, of] = bar;
  return `<div class="bar" role="progressbar" aria-label="${escapeHtml(text)}" aria-valuemin="0" aria-valuenow="${n}" aria-valuemax="${of}"><i style="width:${Math.round(Math.min(1, Math.max(0, n / of || 0)) * 100)}%"></i></div>`;
}

/** `under`: the quest whose row it stands in; an answer about another one names it. */
const noteHtml = ({ said, text }: NonNullable<AnswerState['note']>, under?: string): string =>
  `<div ${said ? 'class="tf-said" role="status"' : 'class="fs-xs bad"'}>${said && said.quest !== under ? `<div class="tf-title">${escapeHtml(said.title)}</div>` : ''}${escapeHtml(text)}</div>`;

/** The quest just taken on or moved on: what to do next. No button: the Questbook has it from here. */
const nextHtml = (n: NextStep): string =>
  `<div class="recipe tf-quest"><span class="ic">📜</span><div class="k-main tf-main"><div class="tf-title">${escapeHtml(n.title)}</div><div class="fs-xs">${escapeHtml(n.text)}</div>${n.where ? `<div class="fs-xs dim">${escapeHtml(n.where)}</div>` : ''}</div></div>`;

/** The quest to give, to speak of or to hand in: the scroll, its title and words, a button an answer. */
function questHtml(quest: CardQuest, state: AnswerState, rid: string): string {
  const id = questRow(quest);
  const waiting = state.sent?.id === id;
  let reasons = '';
  const buttons = quest.acts.map((act, i) => {
    const why = waiting ? undefined : act.why;
    if (why) reasons += `<div class="fs-xs bad" id="${rid}-${i}">${escapeHtml(why)}</div>`;
    // (another quest's, on this row: never the first thing to press)
    const own = act.args[act.op === 'townTalk' ? 1 : 0] === quest.id;
    return `<button${own ? ' class="primary"' : ''} data-do="quest" data-act="${i}" aria-label="${escapeHtml(own ? `${act.label}: ${quest.title}` : act.label)}"${why || waiting ? ' disabled' : ''}${why ? ` aria-describedby="${rid}-${i}"` : ''}>${escapeHtml(act.label)}</button>`;
  });
  if (state.note?.id === id) reasons += noteHtml(state.note, quest.id);
  // (just taken on, and its first step is with them: the clue has made room for the answers)
  if (state.next?.id === quest.id && state.next.where) reasons += `<div class="fs-xs dim">${escapeHtml(state.next.where)}</div>`;
  return `<div class="recipe tf-quest" data-row="${escapeHtml(id)}"><span class="ic">📜</span><div class="k-main tf-main"><div class="tf-title">${escapeHtml(quest.title)}</div><div class="fs-xs">${escapeHtml(quest.text)}</div>${reasons}</div><span class="tf-acts">${buttons.join('')}</span></div>`;
}

/** A riddle's three lists. The first choice of each is empty: not named. */
const listsHtml = ({ lists }: Weighing, text: string): string =>
  lists
    .map(({ part, label, names, chosen }) => `<select data-pick="${part}" aria-label="${escapeHtml(`${label}: ${text}`)}"><option value="">${label}</option>${names.map((n) => `<option value="${escapeHtml(n)}"${n === chosen ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select>`)
    .join('');

function rowHtml(row: CardRow, state: AnswerState, rid: string, mark: boolean): string {
  // (a riddle's row has no act of its own: its button is made of what is chosen in its lists)
  const weighing = row.id.startsWith(WEIGH) ? state.weighing?.(row.id) : undefined;
  const act = weighing?.act ?? row.act;
  const waiting = state.sent?.id === row.id;
  const note = state.note?.id === row.id ? state.note.text : '';
  // (while its op is away a row's own reason says nothing: the state under it is moving)
  const why = act && !waiting ? (weighing ? weighing.why : row.why) : undefined;
  const reason = why ?? note;
  let buttons = '';
  // (`.primary`: the yes of a second step or of a gift, and a finished tally handed in)
  if (act) {
    const armed = !why && state.armed?.id === row.id && act.cost !== undefined && (waiting || act.cost <= state.armed.cost);
    const off = why || waiting ? ' disabled' : '';
    const described = reason ? ` aria-describedby="${rid}"` : '';
    const button = (what: Press, label: string, cls = '') =>
      `<button${cls} data-do="${what}" aria-label="${escapeHtml(`${label}: ${row.text}`)}"${off}${described}>${escapeHtml(label)}</button>`;
    buttons = armed ? `<span class="tf-two">${button('pay', `Pay ${fmtGold(act.cost!)}`, ' class="primary"')}${button('no', 'Not now')}</span>` : state.gift?.id === row.id && !off ? button('free', state.gift.ask, ' class="primary"') : button('go', act.label, act.op === 'tallyPay' ? ' class="primary"' : '');
  }
  if (weighing) buttons = `<span class="tf-picks">${listsHtml(weighing, row.text)}${buttons}</span>`;
  return `<div class="recipe${mark ? ' tf-mark' : ''}${weighing ? ' tf-weigh' : ''}" data-row="${escapeHtml(row.id)}"><span class="ic">${cardIcon(row.icon)}</span><div class="k-main tf-main"><div>${escapeHtml(row.text)}</div>${barHtml(row)}${row.sub ? `<div class="fs-xs dim">${escapeHtml(row.sub)}</div>` : ''}${row.danger ? `<div class="fs-xs bad">${escapeHtml(row.danger)}</div>` : ''}${reason ? `<div class="fs-xs bad" id="${rid}">${escapeHtml(reason)}</div>` : ''}</div>${buttons}</div>`;
}

const doneHtml = (d: NonNullable<AnswerState['done']>, mark: boolean): string =>
  `<div class="recipe${mark ? ' tf-mark' : ''}"><span class="ic">${escapeHtml(d.icon)}</span><div class="k-main tf-main good">${escapeHtml(d.text)}</div></div>`;

/** The quest row, the answer's rows (`most` of them) and the keeper's thin one. `pre` keeps the ids of card and slate apart. */
export function answerHtml(model: CardModel, state: AnswerState = {}, pre = 'tf', most = ROWS_MAX): string {
  const { done, note, sent, next } = state;
  const mark = model.mark;
  const list = model.rows.map((row, i) => rowHtml(row, state, `${pre}-why-${model.seat}-${i}`, false));
  // the row just done stands where it stood, whether or not the fresh answer still has it
  if (done && done.id !== mark?.id) {
    const i = model.rows.findIndex((r) => r.id === done.id);
    if (i >= 0) list.splice(i, 1);
    list.splice(Math.min(done.at, list.length), 0, doneHtml(done, false));
  }
  // a refusal whose row is gone still says why
  const quest = model.quest && questHtml(model.quest, state, `${pre}-why-${model.seat}-quest`);
  if (note && note.id !== sent?.id && note.id !== mark?.id && !(model.quest && note.id === questRow(model.quest)) && !model.rows.some((r) => r.id === note.id)) {
    list.splice(Math.min(note.at, list.length), 0, `<div class="recipe"><span class="ic">${escapeHtml(note.icon)}</span><div class="k-main tf-main">${noteHtml(note)}</div></div>`);
  }
  const thin = !mark ? '' : done?.id === mark.id ? doneHtml(done, true) : rowHtml(mark, state, `${pre}-why-${model.seat}-mark`, true);
  // (the same quest's own row says the step already, or that it is done)
  const same = !!next && model.quest?.id === next.id && (next.text === `Next: ${model.quest.text}` || next.text === model.quest.text);
  return (next && !same ? nextHtml(next) : '') + (quest ?? '') + list.slice(0, most).join('') + thin;
}

/** A name was chosen: the riddle's button and its reason say what is true now, the lists untouched. */
function reweigh(el: HTMLElement, row: CardRow, desk: Desk, rid: string) {
  const fresh = document.createElement('div');
  fresh.innerHTML = signs(rowHtml(row, desk, rid, false));
  for (const part of ['.tf-main', '.tf-picks button']) {
    const [was, now] = [el.querySelector(`[data-row="${row.id}"] ${part}`), fresh.querySelector(part)];
    if (was && now) was.outerHTML = now.outerHTML;
  }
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
    if (b.dataset.do === 'quest') {
      // (nor on the answer the first one brought: a choice is kept)
      if (e.detail > 1 || !model.quest) return;
      desk.ask(model.quest, Number(b.dataset.act), now());
      return changed();
    }
    const id = b.closest<HTMLElement>('[data-row]')?.dataset.row;
    const at = model.rows.findIndex((r) => r.id === id);
    const row = at >= 0 ? model.rows[at] : model.mark?.id === id ? model.mark : undefined;
    if (!row) return;
    const weighing = row.id.startsWith(WEIGH) ? desk.weighing(row.id) : undefined;
    // (a double click weighs once: the second may fall on the next riddle's button)
    if (weighing && e.detail > 1) return;
    if (desk.press(weighing ? { ...row, act: weighing.act, why: weighing.why } : row, at >= 0 ? at : model.rows.length, what, now()) === 'show') return show(row.act!.args[0] as 'listing' | 'recipe', row.act!.args[1]);
    changed();
  };
  el.onchange = (e) => {
    const list = e.target as HTMLSelectElement;
    const id = list.closest<HTMLElement>('[data-row]')?.dataset.row;
    const part = list.dataset.pick as keyof Guess | undefined;
    if (!id || !part) return;
    desk.pick(id, part, list.value);
    // (the lists stay as they are: a closed one tells each letter typed as a change, and forgets the last when it is written)
    const at = model.rows.findIndex((r) => r.id === id);
    if (at >= 0) reweigh(el, model.rows[at], desk, `tf-why-${model.seat}-${at}`);
  };
  // a key held down presses once
  el.onkeydown = (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    // (in a list the keys are the list's: the arrows would walk the character off, a letter fire a hotkey)
    if ((e.target as Element | null)?.tagName === 'SELECT' && e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
  };
}

/** Words that stay on one line (the sub-title breaks at its dot). */
const whole = (text: string): string => escapeHtml(text).replaceAll(' ', '\u00a0');

/** The card's frame: the title, the question, and the places the rest goes in. */
export function cardHtml(m: CardModel): string {
  return `${winHead({ title: escapeHtml(m.name), sub: `${whole(m.trade)} · ${whole(m.place)}` })}
    <div class="cut-scroll"><div class="tf-q">${escapeHtml(m.question)}</div><div class="tf-line" role="status"></div><div class="tf-answer"></div><div class="tf-foot row"></div></div>`;
}

export const lineHtml = (line: readonly CardLine[]): string => line.map((l) => `<div>${l.who ? `${escapeHtml(l.who)}: ` : ''}"${escapeHtml(l.text)}"</div>`).join('');

/** The station's door, and how the resident's patron knows you. */
export function footHtml(station: string | undefined, standing?: { patron: string; tier: number }): string {
  const t = standing && REP_TIERS[standing.tier];
  const patron = standing && standing.patron.charAt(0).toUpperCase() + standing.patron.slice(1);
  return `${station ? `<button data-foot>Open the ${escapeHtml(station)}</button>` : ''}<span class="spacer"></span>${t ? `<span class="fs-xs dim">${escapeHtml(patron!)}: <b class="tf-rep" style="--c:${t.color}">${t.name}</b></span>` : ''}`;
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
    case 'gate_wardens': {
      const p = acts.pin;
      return p ? { lastPin: { beast: p.name, dir: compass(p.x - g.p.x, p.y - g.p.y) } } : {};
    }
    case 'courier': {
      const p = acts.pin;
      const parcel = parcelPast(g, acts);
      if (!p?.mat) return parcel;
      return { ...parcel, lastPin: { mat: p.mat, dir: compass(p.x - g.p.x, p.y - g.p.y) }, ...(countMat(g.p.inv, p.mat) > 0 && { have: { mat: p.mat } }) };
    }
    case 'registrar':
      return {};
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
  /** The button that had the keyboard and is away (waiting, or done): it gets it back. */
  private back: { row: string; sel: string } | null = null;
  /** By seat, the page time a card that threw may be tried again. */
  private rest = new Map<SeatId, number>();

  constructor(
    private ui: UI,
    private g: Game,
    private now: () => number = () => performance.now(),
  ) {
    const el = (this.el = document.createElement('div'));
    el.id = 'resident';
    nameMenu(el, 'resident');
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
    // (`change`: a list's own window swallows the pointer's going up)
    for (const up of ['pointerup', 'pointercancel', 'pointerleave', 'change']) el.addEventListener(up, () => (this.down = false));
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
    this.ui.marchbook?.met(`person.${seat}`);
    const desk = deskOf(this.g, seat);
    // (what left before the card was last closed is settled quietly)
    desk.tick(now);
    desk.reply = desk.note = undefined;
    this.past = pastFacts(this.g, seat, desk.acts);
    this.line = this.speak(seat, { ...model.facts, ...this.past });
    // (just put away, or just come of a parcel: said now or not at all)
    delete this.past.stored;
    delete this.past.wentTo;
    delete this.past.sawSea;
    delete this.past.parcelBack;
    this.board.clear();
    this.el.innerHTML = signs(cardHtml(model));
    this.el.setAttribute('aria-label', model.name);
    this.el.classList.add('open');
    this.html = { line: '', answer: '', foot: '' };
    this.timer = this.age = 0;
    this.render(model);
    onLeaf(this.el);
    this.ui.underFrame(this.el);
    this.ui.clearOf(this.el);
    // (not out of the chat box, where one may be writing)
    if (!this.ui.chatFocused) this.el.focus({ preventScroll: true });
  }

  close() {
    if (!this.seat) return;
    const desk = deskOf(this.g, this.seat);
    desk.armed = desk.gift = desk.note = desk.done = desk.after = undefined;
    desk.guesses.clear();
    this.seat = this.back = null;
    this.down = false;
    this.el.classList.remove('open');
    this.el.innerHTML = '';
    this.ui.hideTip();
  }

  /**
   * Words the game would toast: true when this card says them instead. `from` a resident: their answer about the quest `of`.
   * 'op': the refusal of what was pressed here, which its row says (`Desk.refuse`).
   */
  hears(text: string, from: string, of?: string): boolean {
    if (!this.seat) return false;
    const desk = deskOf(this.g, this.seat);
    if (from === 'op') return desk.sent?.op === of;
    if (from !== this.seat || !of) return false;
    desk.tell(of, text);
    return true;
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

  /** `shut`: a press has just been made, so no list of the answer is open. */
  private render(fresh?: CardModel, shut = false) {
    const seat = this.seat;
    if (!seat || this.down) return;
    const model = fresh ?? this.model(seat);
    if (!model) return this.close();
    this.age = 0;
    const desk = deskOf(this.g, seat);
    desk.sync(model);
    const held = seat === 'courier' ? carriedRow(this.g) : undefined;
    if (held && !held[6]) desk.acts.parcel = parcelMemo(held);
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
    const box = this.put('answer', '.tf-answer', answerHtml(model, desk), shut);
    bindAnswer(
      this.el.querySelector<HTMLElement>('.tf-answer')!,
      model,
      desk,
      (what, id) => {
        this.close();
        this.ui.showInStation(what, id);
      },
      // (the press is answered at once, the pointer still counted as down or not)
      () => ((this.down = false), this.render(undefined, true)),
      this.now,
    );
    // the button that had the keyboard keeps it; away for a moment, it has it again when it is back
    if (box) {
      const to = this.el.querySelector<HTMLElement>(box.sel);
      this.back = to ? null : box;
      (to ?? this.el).focus({ preventScroll: true });
    } else if (this.back !== null) {
      const to = document.activeElement === this.el ? (this.el.querySelector<HTMLElement>(this.back.sel) ?? this.el.querySelector<HTMLElement>(`[data-row="${this.back.row}"] select`)) : null;
      if (to || document.activeElement !== this.el) this.back = null;
      to?.focus({ preventScroll: true });
    }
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

  /** Write a place of the card if it changed. Returns where the focus was inside it: its row, and a selector. */
  private put(key: 'line' | 'answer' | 'foot', sel: string, html: string, shut = false): { row: string; sel: string } | null {
    if (this.html[key] === html) return null;
    const el = this.el.querySelector<HTMLElement>(sel)!;
    const had = document.activeElement as HTMLElement | null;
    const inside = had && el.contains(had);
    // (a list with the keyboard may be open, and writing over it would shut it: it waits until the focus has left)
    if (!shut && inside && had.tagName === 'SELECT') return null;
    this.html[key] = html;
    const row = inside ? had.closest<HTMLElement>('[data-row]')?.dataset.row : undefined;
    el.innerHTML = signs(html);
    if (row === undefined) return null;
    const pick = had!.dataset?.pick;
    if (pick !== undefined) return { row, sel: `[data-row="${row}"] select[data-pick="${pick}"]` };
    // (the quest row has a button an answer: that very one, by its words. Enter pressed again is never another answer)
    const says = had!.dataset?.act === undefined ? '' : `[aria-label="${(had!.getAttribute('aria-label') ?? '').replace(/["\\]/g, '\\$&')}"]`;
    return { row, sel: `[data-row="${row}"] button${says}:not([disabled])` };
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
