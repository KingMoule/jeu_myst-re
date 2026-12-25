/**
 * The talk between adventurers that no single event sets off: small exchanges about the hour, the season, their work, their
 * purse, prices, a notice, and on the realm the town and its roads (chatfolk.ts); and, for every other adventurer line,
 * the words, so that none comes back within the hour. Lines: data/chattalk.ts, data/chattown.ts.
 *
 * - Every line stands on a fact read off the sim at that moment (`Fact`); nothing here changes the game.
 * - Every draw is the chat's own rng (`side`, chatdirector.ts) and nothing the sim reads is written (`lastChat`, budgets):
 *   what adventurers do is the same with it and without it. Where the sim itself draws a line (Sim.chatLine, the
 *   director's threads), that draw is still made, and only its words are replaced.
 * - It fills silences: it opens only while the feed is under `RATE` lines a minute, never twice at once.
 * - What has just happened to somebody (`saw`: a deal with a maker, a fight side by side, work on a house) is told first, once,
 *   by them or by who stood near; and a line just said may be answered on the spot (`follow`). Lines: data/chatlately.ts, and
 *   the realm's own data/chatrealm.ts.
 * Runtime only: nothing is saved. DOM-free.
 */
import { BANK_BY_PERSONALITY, chatPool, type ChatKind, type ThreadCause } from '../data/chatbank';
import { FOLLOW } from '../data/chatlately';
import { BOND_WORDS, BYE_HOUR, CAST, GREET_HOUR, NEWCOMER, REPLY_HI, REPLY_Q, REQUEST_WORDS, TALK, TRADE_WORDS, type Talk } from '../data/chattalk';
import { AIM_IDS, NODE_AIMS } from '../data/aims';
import { WHY } from '../data/chatwhy';
import { MAT, MATERIALS, NODE_DEF, NODE_DEFS } from '../data/items';
import { WARE_ROWS } from '../data/kiln';
import { KILN_OPEN } from '../data/kilnopen';
import { ZONES } from '../data/monsters';
import type { Personality } from '../data/names';
import { CLOSED_TALK } from '../data/realmclosed';
import { SKILLS, SKILL_BY_ID, levelForXp, type SkillId } from '../data/skills';
import { dayPhase } from '../render/daylight';
import { agentGood } from './aims';
import { FRIEND, RIVAL, affinity, goalProgress } from './bonds';
import type { ChatRng, Exchange } from './chatdirector';
import type { Game, Monster } from './game';
import { avgPrice, bestAsk, bestBid } from './market';
import { ensureNeeds, needPay } from './needs';
import { ragBy } from './rags';
import { campPose, campSleepers } from './roadcamps';
import { sceneBy } from './scenesaid';
import { lowestDurFrac } from './repair';
import { seasonAt } from './seasons';
import type { AgentState } from './state';
import { reasons, type MadeTrade, type Reason } from './tradewhy';

/** Seconds before the same template may be said again, realm-wide. */
export const FRESH = 3600;
/** The lines a minute the feed is filled up to: the solo game, a realm. */
export const RATE = { solo: 16, realm: 12 } as const;
/** Seconds from the end of one exchange to the next (range); between turns. */
const REST: [number, number] = [2.5, 8];
const TURN: [number, number] = [2.5, 6];
/** An adventurer opens at most once in this long, and does not join one so soon after speaking. */
const OPEN_REST = 240;
const JOIN_REST = 40;
/** The others of an exchange that must stand near: within this many tiles. */
export const HEARING = 14;
/** The part of the day's round (render/daylight.ts `dayPhase`) when one may call it midday. */
const MIDDAY: [number, number] = [0.22, 0.38];
/** The share of openings that are exchanges; of the lines said alone and tagged for the speaker's own voice. */
const MANY = 0.62;
const OWN_VOICE = 0.45;
/** The share of the director's trade talks that are said (they were half of all lines). */
const TRADE_SAID = 0.55;
/** How often a trade is spoken of by the reason it was made for (tradewhy.ts), when there is one with words left. */
const BY_REASON = 0.8;
/** What just happened: the share of openings that tell it when there is some; seconds it stays worth telling; as much as is remembered; between two of a kind. */
const TOLD_FIRST = 0.75;
const NEWS_FOR = 300;
const NEWS_MOST = 24;
const NEWS_GAP = 100;
/** Seconds since they last spoke, for one who has something to tell. */
const NEWS_REST = 60;
/** Seconds between two words on the item book's goods (`book.*`, items2.md §1.2). */
const BOOK_GAP = 150;
/** How often a line just said is answered by somebody near, by its kind; seconds between two answers of a kind. */
const FOLLOWED: Readonly<Record<keyof typeof FOLLOW, number>> = { bargain: 0.6, gear: 0.4, good: 0.25, find: 0.5, need: 0.35 };
const FOLLOW_GAP = 60;
/** Two at the same beasts side by side: struck down within so many seconds of one another. */
const SIDE_BY_SIDE = 45;
/** Who is a beginner at something, and by how many levels an old hand is ahead of them. */
const GREEN = 15;
const AHEAD = 15;
/** Told wherever and however it was done. */
const ANYWHERE = /^(house|deal)\./;
/** A red rag is spoken of within this many tiles of it. */
const RAG_R = 9;
/** Goods whose price one looks up before finding nothing to say of the book. */
const PRICES_READ = 18;
/** The longest line, its slots filled. */
const LONGEST = 130;

export type Slots = Record<string, string | number>;
/** Something true now, and how readily it is talked of. */
export interface Fact {
  id: string;
  slots?: Slots;
  w: number;
  /** Who the first answer must come from (the friend, the rival, whose notice it is). */
  with?: AgentState;
  /** Whom it is about: they do not tell it themselves. */
  not?: readonly string[];
  /** Called once it is said. */
  told?: () => void;
  /** Only the lines of one alone will do: whoever shares it is not about. */
  alone?: boolean;
}
/** Something that has just happened: told by `a` (nobody in particular: by anyone), `b` the first to answer. */
interface Lately {
  id: string;
  a?: AgentState;
  b?: AgentState;
  slots: Slots;
  not?: readonly string[];
  from: number;
  until: number;
}
/** Where facts come from beside the shared ones (chatfolk.ts on a realm). */
export interface TalkSource {
  talk: Record<string, Talk>;
  /** Who might speak now. */
  speaker(r: ChatRng): AgentState | null;
  facts(a: AgentState): Fact[];
  /** Is the drawn town here (newcomers are told its streets)? */
  town: boolean;
}

/** One turn of an exchange: who (0: A), the personalities asked for, the words. */
export interface Turn {
  who: number;
  want: Personality[] | null;
  text: string;
}
const TURNS = new Map<string, Turn[]>();
export function turnsOf(line: string): Turn[] {
  let t = TURNS.get(line);
  if (!t) {
    t = line.split('|').map((s) => {
      const m = /^([A-D])(?::([a-z]+))? (.+)$/s.exec(s);
      if (!m) throw new Error(`chat: a turn without its speaker: ${s}`);
      return { who: m[1].charCodeAt(0) - 65, want: m[2] ? [...m[2]].map((c) => CAST[c]) : null, text: m[3] };
    });
    TURNS.set(line, t);
  }
  return t;
}

/** A goal's label as one says it: "44 Pine Logs", "Iron Boots" (the label: "a stockpile of 44 Pine Log", "a fine Iron Boots"). */
export function saidGoal(label: string): string {
  const goods = /^a stockpile of (\d+) (.+)$/.exec(label);
  if (goods) return goodsName(MATERIALS.find((m) => m.name === goods[2])?.id ?? '', Number(goods[1])) || label;
  return label.replace(/^a fine (.+s)$/, '$1');
}

/** A template with its slots filled: `{qty} {mat}` as one ("6 Iron Bars", when `goods` is given), "an" before a vowel. */
export function fillLine(t: string, slots: Slots): string {
  if (slots.goods !== undefined) t = t.split('{qty} {mat}').join(String(slots.goods));
  t = t.replace(/\b(a) \{(\w+)\}/g, (all, a, k) => (slots[k] === undefined ? all : `${/^\[?[aeiou]/i.test(String(slots[k])) ? 'an' : a} ${slots[k]}`));
  for (const k in slots) t = t.split(`{${k}}`).join(k === 'goal' ? saidGoal(String(slots[k])) : String(slots[k]));
  return t.replace(/\b1 motes\b/g, '1 mote');
}

/** What somebody or other does every few minutes: said in words that have rested, or not at all. */
const ROUTINE: ReadonlySet<ChatKind> = new Set(['harvest', 'trapline', 'granary', 'household']);

/** An hour named in a line of chatbank.ts: said by the hour's own (GREET_HOUR, BYE_HOUR) alone. */
const HOURLY = /\b(morning|evening|night|late|gn|bed|sleep)\b/;

/** Of these, the ones said the fewest times so far. */
function leastSaid<T>(pool: readonly T[], times: (t: T) => number): T[] {
  let least = Infinity;
  let out: T[] = [];
  for (const t of pool) {
    const n = times(t);
    if (n > least) continue;
    if (n < least) (least = n), (out = []);
    out.push(t);
  }
  return out;
}

/**
 * What was said, when and how often: a pool gives one that has rested an hour, of those one said the fewest times (so an
 * evening goes through a whole bank before it says a thing again); else (not `strict`) the one that rested longest.
 */
export class Words {
  private at = new Map<string, number>();
  private n = new Map<string, number>();
  constructor(
    private now: () => number,
    private r: ChatRng,
  ) {}
  rested(t: string): boolean {
    return this.now() - (this.at.get(t) ?? -Infinity) >= FRESH;
  }
  said(t: string) {
    this.at.set(t, this.now());
    this.n.set(t, this.times(t) + 1);
  }
  /** How often it was said since the realm began to talk. */
  times = (t: string): number => this.n.get(t) ?? 0;
  pick(pool: readonly string[], strict = false): string | null {
    let from = leastSaid(pool.filter((t) => this.rested(t)), this.times);
    if (!from.length) {
      if (strict || !pool.length) return null;
      let old = pool[0];
      for (const t of pool) if (this.at.get(t)! < this.at.get(old)!) old = t;
      from = [old];
    }
    const t = this.r.pick(from);
    this.said(t);
    return t;
  }
}

/** The part of the day at a wall clock, as the residents keep it. */
export function partOfDay(wallMs: number): 'dawn' | 'day' | 'dusk' | 'night' {
  const t = dayPhase(wallMs);
  return t >= 0.93 || t < 0.1 ? 'dawn' : t < 0.55 ? 'day' : t < 0.7 ? 'dusk' : 'night';
}

/** "the Greenwood": a zone's, a land's or a guild's name inside a line. */
export const saidPlace = (name: string): string => name.replace(/^The /, 'the ');

const SKILL_OF: Readonly<Record<string, string>> = Object.fromEntries([...NODE_DEFS.map((n) => [n.yields, n.skill]), ...NODE_AIMS.map((x) => [x.id, NODE_DEF[x.node].skill])]);
/** Goods spoken of by the heap: "6 Iron Ore", and "6 Iron Bars". */
const HEAP = /(Ore|Essence|Trout|Pike|Glowfin|Stew|Leather|Fieldstone|Fenslate|petal|wort|thistle|bell|root|barley|pepper|cap|Down|Musk|Mash|Jerky|comb|wax|Silk|Roast|Skin|Clay|Resin|Pitchwood|Bark|Perch|Bream|Baked|s)$/;
/** So many of a good, as people say it; one of it is only its name. */
export function goodsName(mat: string, n: number): string {
  const name = MAT[mat]?.name;
  if (!name) return '';
  return n === 1 ? name : `${n} ${name}${HEAP.test(name) ? '' : /(ch|sh|x)$/.test(name) ? 'es' : 's'}`;
}

/** What gathering a good is called (doing.*): its node's skill; '' for what no node gives. */
export const gatherTalk = (mat: string): string => (SKILL_OF[mat] ? `doing.${SKILL_OF[mat]}` : '');
/** A good's name as what is after it is called: "Minnow", for what bites. */
export const wildName = (mat: string): string => MAT[mat].name.replace(/^Raw /, '');

/** A ware as people call it: "clay flask", "clay flasks". */
export const wareSaid = (id: string): { ware: string; wares: string } => ({ ware: MAT[id].name.toLowerCase(), wares: `${MAT[id].name.toLowerCase()}s` });

export class Chatter {
  readonly words: Words;
  /** The realm's own talk (chatfolk.ts); null in the solo game. */
  source: TalkSource | null = null;
  /** Openings and their lines (diag). */
  opened = 0;
  lines = 0;
  private nextAt = 0;
  private heard: number[] = [];
  private spoke = new Map<string, number>();
  private causeAt = new Map<string, number>();
  private asked: (typeof NEWCOMER)[number] | null = null;
  /** What has just happened (`saw`), and when each kind last did; the last beast each put down; the last answer of each kind. */
  private lately: Lately[] = [];
  private sawAt = new Map<string, number>();
  private felled = new Map<string, { mob: string; at: number }>();
  private followedAt = new Map<string, number>();
  private bookAt = -Infinity;
  /** Told and answered (diag). */
  toldLately = 0;
  followed = 0;
  constructor(
    private g: Game,
    private r: ChatRng,
    private online: () => readonly AgentState[],
    private byId: (id: string) => AgentState | undefined,
    private queue: (from: string, text: string, delay: number, turn?: Exchange) => void,
  ) {
    this.words = new Words(() => g.now, r);
    g.on('chat', (m: { from: string; kind: string; out?: boolean }) => {
      if (m.from && !m.out && (m.kind === 'world' || m.kind === 'trade')) this.heard.push(g.now);
    });
    // (a quest of the web done: talked of later, by somebody else, and never what it was; `remoteOp`: the client's copy)
    g.on('quest', (kind: string, id: string) => {
      if (kind === 'claim' && !g.remoteOp) this.saw(`quest.${id}`, undefined, undefined, { p: g.p.name }, 90, 900);
    });
  }

  // ------------------------------------------------------------------ what has just happened
  /**
   * `id` (a talk's) has really just happened to `a`, with `b`: worth a word for a while (`keep` s, from `after` s on), told once.
   * At most one of a kind in `NEWS_GAP` s, and nothing while the realm catches up. A step the sim takes in silence is
   * no news either, but for what they would tell wherever it was done (`house.*`, `deal.*`: the realm's people see to their
   * house and their gear between two errands). Reads the sim, writes nothing of it.
   */
  saw(id: string, a: AgentState | undefined, b: AgentState | undefined, slots: Slots, after = 3, keep = NEWS_FOR) {
    const now = this.g.now;
    const { sim } = this.g;
    if (sim.isAway || (sim.isQuiet && !ANYWHERE.test(id)) || !this.talkOf(id) || now - (this.sawAt.get(id) ?? -Infinity) < NEWS_GAP) return;
    this.sawAt.set(id, now);
    const names = [slots.p, slots.who].filter((n) => n !== undefined && n !== b?.name).map(String);
    this.lately.push({ id, a, b, slots: b ? { ...slots, who: b.name } : slots, not: names, from: now + after, until: now + after + keep });
    if (this.lately.length > NEWS_MOST) this.lately.shift();
  }

  /** `a` struck `m` down: a word with whoever struck it too, or put down one of its kind beside them just now. */
  fought(a: AgentState, m: Monster) {
    const now = this.g.now;
    if (this.g.sim.isQuiet || !a.online) return;
    const by = (o: AgentState | undefined): o is AgentState => !!o && o !== a && o.online && o.hp > 0 && Math.abs(o.x - a.x) <= HEARING && Math.abs(o.y - a.y) <= HEARING;
    // (`contrib`: a test's own beast may have none)
    let b = [...(m.contrib?.keys() ?? [])].map((ref) => this.byId(ref)).find(by);
    if (m.elite) {
      if (b) this.saw('fight.elite', a, b, { mob: m.name, kind: m.def.name.toLowerCase() });
      return;
    }
    if (!b)
      for (const [id, f] of this.felled) {
        if (now - f.at > SIDE_BY_SIDE) this.felled.delete(id);
        else if (!b && f.mob === m.def.id) b = [this.byId(id)].find(by);
      }
    this.felled.set(a.id, { mob: m.def.id, at: now });
    if (b && !m.def.regional) this.saw('fight.both', a, b, { mob: m.def.name });
  }

  /** An adventurer a player at (x, y) can be seen by, if any stands there. */
  onlooker(x: number, y: number, not?: AgentState): AgentState | undefined {
    const near = this.online().filter((o) => o !== not && o.hp > 0 && Math.abs(o.x - x) <= HEARING && Math.abs(o.y - y) <= HEARING);
    return near.length ? this.r.pick(near) : undefined;
  }

  /**
   * `a` says a line of this kind in `after` s (its `turn` queued): now and then somebody near answers it, and `a` them. The
   * budgets are only read, every draw is the chat's.
   */
  follow(kind: keyof typeof FOLLOW, a: AgentState, after: number, turn: Exchange, slots: Slots, not: readonly (string | undefined)[] = []): boolean {
    const now = this.g.now;
    if (now - (this.followedAt.get(kind) ?? -Infinity) < FOLLOW_GAP || this.g.sim.pace.hushed(now) || !this.r.chance(FOLLOWED[kind])) return false;
    const near = this.company(a, { id: '', w: 0, not: not.filter((n) => n !== undefined) }, true);
    if (!near.length) return false;
    const pool = this.byRest(FOLLOW[kind].many.filter((t) => this.words.rested(t)));
    for (const t of pool.slice(0, 8)) {
      const turns = turnsOf(t);
      // (`A`, who has spoken, is no part to fill: the turns are `B`'s first)
      const b = near.find((o) => turns.every((q) => !q.want || q.want.includes((q.who ? o : a).personality)));
      const texts = b && turns.map((q) => fillLine(q.text, { ...slots, A: a.name, B: b.name }));
      if (!b || !texts || texts.some((x) => x.length > LONGEST || !this.open(x))) continue;
      this.words.said(t);
      this.followedAt.set(kind, now);
      this.followed++;
      turn.at = { x: a.x, y: a.y };
      let at = after;
      turns.forEach((q, i) => this.say(q.who ? b : a, texts[i], (at += this.r.range(TURN[0], TURN[1])), turn));
      return true;
    }
    return false;
  }

  /** These templates in a drawn order, the ones said least first. */
  private byRest(pool: readonly string[]): string[] {
    return pool.map((t) => [this.words.times(t) + this.r.range(0, 0.9), t] as const).sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  }

  /** The next thing to tell and who tells it, when they can. */
  private tellLately(): number | null {
    const now = this.g.now;
    this.lately = this.lately.filter((x) => now < x.until && (!x.a || x.a.online));
    const book = now - this.bookAt >= BOOK_GAP;
    const due = this.lately.filter((x) => now >= x.from && (!x.a || this.rested(x.a, NEWS_REST)) && (book || !x.id.startsWith('book.')));
    if (!due.length || !this.r.chance(TOLD_FIRST)) return null;
    const x = this.r.pick(due);
    const a = x.a ?? (this.source ? this.source.speaker(this.r) : this.anyone());
    if (!a || !this.rested(a, NEWS_REST)) return null;
    const near = !!x.b && this.rested(x.b, 12) && Math.abs(x.b.x - a.x) <= HEARING && Math.abs(x.b.y - a.y) <= HEARING;
    const last = this.speak(a, [{ id: x.id, w: 1, slots: x.slots, with: near ? x.b : undefined, alone: !!x.b && !near, not: x.not }]);
    if (last === null) return null;
    this.lately.splice(this.lately.indexOf(x), 1);
    if (x.id.startsWith('book.')) this.bookAt = now;
    this.toldLately++;
    return last;
  }

  private open(text: string): boolean {
    return !(this.g.chunked && CLOSED_TALK.test(text));
  }

  // ------------------------------------------------------------------ openings
  tick() {
    const now = this.g.now;
    if (now < this.nextAt) return;
    while (this.heard.length && now - this.heard[0] > 60) this.heard.shift();
    this.nextAt = now + 1;
    if (this.heard.length >= (this.source ? RATE.realm : RATE.solo)) return;
    const told = this.tellLately();
    if (told !== null) return void (this.nextAt = now + told + this.r.range(REST[0], REST[1]));
    const a = this.source ? this.source.speaker(this.r) : this.anyone();
    if (!a || !this.rested(a, OPEN_REST)) return;
    const last = this.speak(a, this.facts(a));
    if (last !== null) this.nextAt = now + last + this.r.range(REST[0], REST[1]);
  }

  private anyone(): AgentState | null {
    const on = this.online();
    return on.length ? this.r.pick(on as AgentState[]) : null;
  }

  private rested(a: AgentState, s: number): boolean {
    const now = this.g.now;
    return a.online && a.hp > 0 && now - (this.spoke.get(a.id) ?? -Infinity) >= s && now - a.lastChat >= 12;
  }

  /** One of these facts is talked of: the seconds until its last turn, null when nothing fresh was found to say. */
  private speak(a: AgentState, facts: Fact[]): number | null {
    for (let tries = 0; tries < 4 && facts.length; tries++) {
      const f = this.choose(facts);
      facts.splice(facts.indexOf(f), 1);
      if (f.not?.includes(a.name)) continue;
      const talk = this.talkOf(f.id);
      if (!talk) continue;
      const slots = f.slots ?? {};
      // (hushed after a player's words, turns would be refused: nothing is begun that could not be answered)
      const many = !f.alone && !this.g.sim.pace.hushed(this.g.now);
      const at = (many && this.r.chance(MANY) ? this.exchange(a, f, talk, slots) : null) ?? this.alone(a, talk, slots) ?? (many ? this.exchange(a, f, talk, slots) : null);
      if (at === null) continue;
      this.causeAt.set(f.id, this.g.now);
      this.opened++;
      f.told?.();
      return at;
    }
    return null;
  }

  private talkOf(id: string): Talk | undefined {
    return this.source?.talk[id] ?? TALK[id];
  }

  /** The share of a talk's words nobody has used yet. */
  private unsaid(id: string): number {
    const t = this.talkOf(id);
    if (!t) return 0;
    let n = 0;
    let left = 0;
    for (const pool of [t.one, t.many ?? [], ...Object.values(t.by ?? {})]) for (const l of pool) n++, (left += this.words.times(l) ? 0 : 1);
    return left / n;
  }

  /** By weight, a cause just heard far less readily, and one with little new to say less too. */
  private choose(facts: Fact[]): Fact {
    const now = this.g.now;
    const w = facts.map((f) => f.w * (0.03 + Math.min(1, (now - (this.causeAt.get(f.id) ?? -Infinity)) / 1500)) * (0.05 + 0.95 * this.unsaid(f.id) ** 2));
    let r = this.r.range(0, w.reduce((x, y) => x + y, 0));
    for (let i = 0; i < facts.length; i++) if ((r -= w[i]) <= 0) return facts[i];
    return facts[facts.length - 1];
  }

  private say(a: AgentState, text: string, at: number, turn?: Exchange) {
    this.queue(a.name, text, at, turn);
    this.spoke.set(a.id, this.g.now + at);
    this.lines++;
  }

  private line(a: AgentState, talk: Talk, slots: Slots, strict: boolean): string | null {
    const good = (t: string) => {
      const text = fillLine(t, slots);
      return text.length <= LONGEST && this.open(text);
    };
    const own = talk.by?.[a.personality]?.filter(good) ?? [];
    const any = talk.one.filter(good);
    const [first, second] = own.length && this.r.chance(OWN_VOICE) ? [own, any] : [any, own];
    const t = this.words.pick(first, true) ?? this.words.pick(second, true) ?? (strict ? null : this.words.pick([...any, ...own]));
    return t === null ? null : fillLine(t, slots);
  }

  private alone(a: AgentState, talk: Talk, slots: Slots): number | null {
    const text = this.line(a, talk, slots, true);
    if (text === null) return null;
    this.say(a, text, 0.2);
    return 0;
  }

  /** An exchange that has rested, and people for its parts. */
  private exchange(a: AgentState, f: Fact, talk: Talk, slots: Slots): number | null {
    const pool = this.byRest((talk.many ?? []).filter((t) => this.words.rested(t)));
    if (!pool.length) return null;
    const near = this.company(a, f, !!talk.here);
    for (const t of pool.slice(0, 8)) {
      const turns = turnsOf(t);
      if (!this.g.sim.pace.room(this.g.now, turns.length)) continue;
      const cast = this.cast(a, f, turns, near);
      if (!cast) continue;
      const names: Slots = { ...slots };
      cast.forEach((c, i) => (names['ABCD'[i]] = c.name));
      const texts = turns.map((q) => fillLine(q.text, names));
      if (texts.some((x) => x.length > LONGEST || !this.open(x))) continue;
      this.words.said(t);
      const turn: Exchange = talk.here ? { at: { x: a.x, y: a.y } } : {};
      let at = 0.2;
      turns.forEach((q, i) => {
        if (i) at += this.r.range(TURN[0], TURN[1]);
        this.say(cast[q.who], texts[i], at, turn);
      });
      return at;
    }
    return null;
  }

  /** Who may answer, in the order they are asked: those near first; anyone in the realm unless it must be said there. */
  private company(a: AgentState, f: Fact, here: boolean): AgentState[] {
    const near: AgentState[] = [];
    const far: AgentState[] = [];
    for (const o of this.online()) {
      if (o === a || o === f.with || f.not?.includes(o.name) || !this.rested(o, JOIN_REST)) continue;
      (Math.abs(o.x - a.x) <= HEARING && Math.abs(o.y - a.y) <= HEARING ? near : far).push(o);
    }
    const mix = (l: AgentState[]) => {
      for (let i = l.length - 1; i > 0; i--) {
        const j = Math.floor(this.r.range(0, i + 1));
        [l[i], l[j]] = [l[j], l[i]];
      }
      return l;
    };
    return here ? mix(near) : [...mix(near), ...mix(far)];
  }

  private cast(a: AgentState, f: Fact, turns: readonly Turn[], near: readonly AgentState[]): AgentState[] | null {
    const cast: AgentState[] = [];
    for (const q of turns) {
      const who = cast[q.who];
      if (who) continue;
      const fits = (o: AgentState) => !q.want || q.want.includes(o.personality);
      const c = q.who === 0 ? a : q.who === 1 && f.with ? f.with : near.find((o) => !cast.includes(o) && fits(o));
      if (!c || !fits(c) || (c === f.with && !c.online)) return null;
      cast[q.who] = c;
    }
    return cast;
  }

  // ------------------------------------------------------------------ what is true
  private facts(a: AgentState): Fact[] {
    const own = this.source ? this.source.facts(a) : this.soloFacts(a);
    return [...own, ...this.sharedFacts(a)];
  }

  private sharedFacts(a: AgentState): Fact[] {
    const g = this.g;
    const now = g.now;
    const out: Fact[] = [];
    const add = (id: string, w: number, slots?: Slots, with_?: AgentState) => out.push({ id, w, slots, with: with_ });
    const season = seasonAt(now).def;
    add('banter', 1.6);
    add(`hour.${partOfDay(g.wallClock())}`, 2);
    const phase = dayPhase(g.wallClock());
    if (phase >= MIDDAY[0] && phase <= MIDDAY[1]) add('hour.midday', 1);
    add(`season.${season.id}`, 1.8, { season: season.name.replace('The ', 'the ') });
    // their own
    const gold = Math.floor(a.gold);
    if (gold >= 2500) add('self.rich', 0.7, { gold: Math.round(gold / 100) * 100 });
    else if (gold >= 2 && gold < 40) add('self.poor', 1, { gold });
    if (Object.keys(a.gear).length && lowestDurFrac(a.gear) < 0.3) add('self.worn', 1.2);
    if (a.goal) {
      const p = goalProgress(a);
      if (p < 1) add(p >= 0.75 ? 'self.goalNear' : 'self.goalFar', 0.9, { goal: a.goal.label });
    }
    let best = SKILLS[0];
    for (const s of SKILLS) if (s.id !== 'combat' && (best.id === 'combat' || a.xp[s.id] > a.xp[best.id])) best = s;
    const lvl = levelForXp(a.xp[best.id]);
    if (lvl >= 12) add('self.skill', 0.6, { skill: best.name.toLowerCase(), lvl });
    if (a.deaths >= 3) add('self.deaths', 0.5, { n: a.deaths });
    if (a.kills >= 60) add('self.kills', 0.5, { n: a.kills });
    let most = '';
    for (const id in a.bag) if (MAT[id] && a.bag[id] >= 12 && a.bag[id] > (a.bag[most] ?? 0)) most = id;
    if (most) add('self.bag', 1, { qty: a.bag[most], mat: MAT[most].name, goods: goodsName(most, a.bag[most]) });
    const rt = g.sim.rt.get(a.id);
    if (rt && a.hp < rt.stats.maxHp * 0.45) add('self.hurt', 2);
    if (a.gear.weapon) add('self.weapon', 0.5, { item: `[${a.gear.weapon.name}]` });
    const lender = a.debt && this.byId(a.debt.to);
    if (lender && a.debt!.gold >= 1) add('self.debt', 0.6, { who: lender.name, gold: Math.round(a.debt!.gold) });
    const guild = g.sim.guilds?.guildOf(a.id);
    if (guild) add('self.guild', 0.3, { guild: saidPlace(guild.name) });
    // whom they like, and do not
    let friend: AgentState | undefined;
    let rival: AgentState | undefined;
    for (const id in a.bonds) {
      const v = affinity(a, id);
      if (v < FRIEND && v > RIVAL) continue;
      const o = this.byId(id);
      if (!o || !o.online || !this.rested(o, JOIN_REST)) continue;
      if (v >= FRIEND) friend ??= o;
      else rival ??= o;
    }
    if (friend) add('self.friend', 1.6, { who: friend.name }, friend);
    if (rival) add('self.rival', 1.6, { who: rival.name }, rival);
    // what they fight, and what they stand by
    const m = rt?.target;
    if (m && !m.dead && !m.def.regional && m.def.behavior) add(`lore.${m.def.behavior}`, 3, { mob: m.def.name });
    const rag = ragBy(g.world, a.x, a.y, RAG_R);
    if (rag?.what) add('rag.near', 5, { what: rag.what });
    const scene = sceneBy(g.world, a.x, a.y);
    if (scene) add(`wild.${scene}`, 1.4);
    this.bookFacts(add);
    this.wareFacts(add);
    this.boardFacts(a, add);
    return out;
  }

  /** A beginner at what they are doing (`skill`), an old hand at it a few steps away: `learn.*`. */
  learnFact(a: AgentState, skill: SkillId | undefined): Fact[] {
    if (!skill) return [];
    const id = `learn.${SKILL_BY_ID[skill].kind === 'crafting' ? 'craft' : skill}`;
    const lvl = levelForXp(a.xp[skill]);
    if (!TALK[id] || lvl > GREEN) return [];
    const b = this.online().find((o) => o !== a && Math.abs(o.x - a.x) <= HEARING && Math.abs(o.y - a.y) <= HEARING && levelForXp(o.xp[skill]) >= lvl + AHEAD && this.rested(o, JOIN_REST));
    return b ? [{ id, w: 5, slots: { who: b.name }, with: b }] : [];
  }

  /** What they take at a node (`good`), by the talk of the thing itself when it is an aim (data/aims.ts), and of the skill. */
  gatherFacts(good: string, place: string, w: number): Fact[] {
    if (!gatherTalk(good)) return [];
    const slots = { mat: wildName(good), place };
    const aim = AIM_IDS.includes(good) && !!TALK[`aim.${good}`];
    return [...(aim ? [{ id: `aim.${good}`, w: w * 1.5, slots }] : []), { id: gatherTalk(good), w: aim ? w / 2 : w, slots }];
  }

  /** A ware of the kiln: for sale, or asked for in vain. */
  private wareFacts(add: (id: string, w: number, slots: Slots) => void) {
    if (!KILN_OPEN) return;
    const id = this.r.pick(WARE_ROWS as (typeof WARE_ROWS)[number][]).ware; // (the pots of the benches: what the lines speak of)
    const m = this.g.s.market;
    const ask = bestAsk(m, id);
    if (ask) add('ware.shelf', 1.6, { ...wareSaid(id), price: Math.max(1, Math.round(ask.price)) });
    else if (bestBid(m, id)) add('ware.none', 1.2, wareSaid(id));
  }

  /** Prices that really moved, and goods asked for that nobody sells: some goods looked at, the first with something to say of it. */
  private bookFacts(add: (id: string, w: number, slots: Slots) => void) {
    const m = this.g.s.market;
    const now = this.g.now;
    for (let i = 0; i < PRICES_READ; i++) {
      const { id, name } = this.r.pick(MATERIALS);
      if (!m.history[id]?.length) continue;
      const price = Math.round(avgPrice(m, id, now, 1800));
      const was = Math.round(avgPrice(m, id, now - 3600, 3600));
      if (price >= 4 && was >= 4 && price >= was * 1.25) return add('market.up', 2.4, { mat: name, price, was });
      if (price >= 2 && was >= 4 && price <= was * 0.75) return add('market.down', 2.4, { mat: name, price, was });
      if (bestBid(m, id) && !bestAsk(m, id)) return add('market.none', 1.2, { mat: name });
    }
  }

  private boardFacts(a: AgentState, add: (id: string, w: number, slots: Slots, with_?: AgentState) => void) {
    const open = ensureNeeds(this.g.s).open.filter((n) => n.mat && n.qty && n.by !== a.id && n.q === undefined && n.expiresAt > this.g.now);
    if (!open.length) return;
    const n = this.r.pick(open);
    const poster = this.byId(n.by);
    if (poster?.online && this.rested(poster, JOIN_REST)) add('board.need', 1.4, { who: n.name, qty: n.qty!, mat: MAT[n.mat!].name, goods: goodsName(n.mat!, n.qty!), gold: Math.round(needPay(n, this.g.now)) }, poster);
  }

  /** The solo game: what their task has them really doing, and where. */
  private soloFacts(a: AgentState): Fact[] {
    const g = this.g;
    const z = g.world.zoneAt(a.x, a.y);
    const place = saidPlace(ZONES[z]?.name ?? '');
    const rt = g.sim.rt.get(a.id);
    const w = 4;
    const kind = a.task.kind;
    if (campPose(g, a)?.kind === 'sit') return [{ id: 'camp.fire', w }, ...(campSleepers(g, a) ? [{ id: 'camp.asleep', w }] : [])];
    // (out in one company: parties.ts, which the shared realm has none of)
    const mate = z && g.sim.parties.partyOf(a.id)?.members.map((id) => this.byId(id)).find((o) => o && o !== a && this.rested(o, JOIN_REST) && Math.abs(o.x - a.x) <= HEARING && Math.abs(o.y - a.y) <= HEARING);
    const own: Fact[] = mate ? [{ id: 'out.mates', w: 4, slots: { who: mate.name }, with: mate }] : [];
    if (kind === 'fight' || kind === 'gather' || kind === 'craft') own.push(...this.learnFact(a, kind === 'fight' ? 'combat' : kind === 'gather' ? rt?.node?.def.skill : rt?.crafting?.skill));
    if (kind === 'fight' && rt?.target && !rt.target.dead && !rt.target.elite) return [...own, { id: 'doing.fightMob', w, slots: { mob: rt.target.def.name } }, { id: 'doing.fight', w: z ? w : 0, slots: { place } }];
    // (what they really take there: aims.ts)
    const good = kind === 'gather' && rt?.node ? agentGood(a, rt.node.def.yields, !!rt.gatherFor) : '';
    if (gatherTalk(good)) return [...own, ...this.gatherFacts(good, place, w)];
    if (kind === 'fight' && z) return [...own, { id: 'doing.fight', w, slots: { place } }];
    if (z === 0 && (kind === 'craft' || kind === 'trade')) return [...own, { id: `doing.${kind}`, w: 2 }];
    if (kind === 'farm' || kind === 'trap') return [{ id: `doing.${kind}`, w: 2 }];
    if (z === 0 && kind === 'idle') return [{ id: 'doing.rest', w: 2 }];
    return own;
  }

  // ------------------------------------------------------------------ words for the sim's own lines
  /** The template for a line of `kind` by `a`, in place of the one the sim drew; null: keep that one; '': not worth saying again. */
  template(kind: ChatKind, a: AgentState): string | null {
    if (kind === 'idle') return this.musing(a);
    if (kind === 'newPlayer') {
      const pool = NEWCOMER.filter((n) => !n.town || this.source?.town);
      const ask = this.words.pick(pool.map((n) => n.ask));
      this.asked = pool.find((n) => n.ask === ask) ?? null;
      return ask;
    }
    const hour = kind === 'greet' ? GREET_HOUR : kind === 'bye' ? BYE_HOUR : null;
    const good = (t: string) => this.open(t) && !HOURLY.test(t);
    if (ROUTINE.has(kind) && !chatPool(kind, a.personality).some((t) => good(t) && this.words.rested(t))) return '';
    const own = BANK_BY_PERSONALITY[kind]?.[a.personality]?.filter((t) => good(t) && this.words.rested(t));
    if (own?.length && this.r.chance(OWN_VOICE)) return this.words.pick(own);
    const pool = chatPool(kind).filter(good);
    if (hour) pool.push(...hour[partOfDay(this.g.wallClock())]);
    return this.words.pick(pool);
  }

  /** A line alone on something true of them. */
  private musing(a: AgentState): string | null {
    const facts = this.facts(a).filter((f) => !f.with && !f.not?.includes(a.name));
    while (facts.length) {
      const f = this.choose(facts);
      facts.splice(facts.indexOf(f), 1);
      const talk = this.talkOf(f.id);
      const text = talk && this.line(a, talk, f.slots ?? {}, facts.length > 0);
      if (!text) continue;
      this.causeAt.set(f.id, this.g.now);
      f.told?.();
      return text;
    }
    return null;
  }

  /**
   * Words of `pool` for a line another system says of something that happens every few minutes: one that rested an hour, those
   * said least first; none left: '' when the line may as well stay unsaid (`spare`), else the one that rested longest. Whoever
   * asks has made its own draw first and does nothing else with the answer: the sim's dice never hang on it.
   */
  own(pool: readonly string[], spare = false): string {
    return this.words.pick(pool, spare) ?? '';
  }

  /** One of these, on the chat's own dice. */
  draw<T>(of: readonly T[]): T {
    return this.r.pick(of as T[]);
  }

  /** An old hand's word to a newcomer: the answer to what they just asked. */
  welcome(): string | null {
    const say = this.asked?.say ?? chatPool('welcomeNew');
    this.asked = null;
    return this.words.pick(say.filter((t) => this.open(t)));
  }

  reply(kind: 'replyHi' | 'replyQ'): string {
    return this.words.pick([...chatPool(kind), ...(kind === 'replyHi' ? REPLY_HI : REPLY_Q)].filter((t) => this.open(t)))!;
  }

  /**
   * What `a` and `b` say of the trade, the bid or the friendship the director starts a talk about (`a` opens): the turns in
   * order, an even one `a`'s. Null: they leave it unsaid.
   */
  thread(cause: ThreadCause, a: AgentState, b: AgentState, vars: Slots, made?: MadeTrade): string[] | null {
    let pool: readonly string[];
    if (cause === 'trade') {
      if (!this.r.chance(TRADE_SAID)) return null;
      const why = made && this.r.chance(BY_REASON) ? this.whyTalk(made, vars) : null;
      if (why) return why;
      const own = TRADE_WORDS[String(vars.sort ?? '')];
      pool = own && this.r.chance(0.6) ? own : TRADE_WORDS.any;
      if (!pool.some((t) => this.words.rested(t))) pool = TRADE_WORDS.any;
      // (a word on how many there were only when there were many)
      if (Number(vars.qty) < 6) pool = pool.filter((t) => !t.includes('{qty}'));
    } else pool = cause === 'request' ? REQUEST_WORDS : BOND_WORDS;
    const slots: Slots = { ...vars, A: a.name, B: b.name };
    const fit = pool.filter((t) => turnsOf(t).every((q) => (!q.want || q.want.includes((q.who ? b : a).personality)) && this.open(fillLine(q.text, slots))));
    const t = this.words.pick(fit, true);
    return t === null ? null : turnsOf(t).map((q) => fillLine(q.text, slots));
  }

  /** The true reasons of a trade in a drawn order, the ones not heard of lately first. */
  private whys(made: MadeTrade): Reason[] {
    const at = (x: Reason) => this.causeAt.get(`why.${x.why}`) ?? -Infinity;
    const stale = (x: Reason) => Math.min(1, (this.g.now - at(x)) / 600);
    return reasons(this.g, made, this.r, this.byId)
      .map((x) => [stale(x) * 2 + this.r.range(0, 1), x] as const)
      .sort((x, y) => y[0] - x[0])
      .map(([, x]) => x);
  }

  /** What the two of a trade say of why it was made; null: nothing about it that has rested. */
  private whyTalk(made: MadeTrade, vars: Slots): string[] | null {
    const { buyer: a, seller: b } = made;
    if (!b) return null;
    for (const x of this.whys(made)) {
      const slots: Slots = { ...vars, ...x.slots, A: a.name, B: b.name };
      const fit = WHY[x.why].many!.filter((t) => {
        if (made.qty < 6 && t.includes('{qty}')) return false;
        return turnsOf(t).every((q) => (!q.want || q.want.includes((q.who ? b : a).personality)) && this.fits(q.text, slots));
      });
      const t = this.words.pick(fit, true);
      if (t === null) continue;
      this.causeAt.set(`why.${x.why}`, this.g.now);
      return turnsOf(t).map((q) => fillLine(q.text, slots));
    }
    return null;
  }

  /** What a buyer says of what they just bought: why, in words that have rested; null: nothing. */
  whyLine(made: MadeTrade): string | null {
    const { buyer: a, id, qty } = made;
    const goods: Slots = { mat: MAT[id].name, qty, price: Math.max(1, Math.round(made.price)), goods: goodsName(id, qty) };
    for (const x of this.whys(made)) {
      const slots: Slots = { ...goods, ...x.slots };
      const fit = (l: readonly string[] | undefined) => (l ?? []).filter((t) => (qty > 1 || !t.includes('{qty}')) && this.fits(t, slots));
      const own = fit(WHY[x.why].by?.[a.personality]);
      const t = (this.r.chance(OWN_VOICE) ? this.words.pick(own, true) : null) ?? this.words.pick(fit(WHY[x.why].one), true) ?? this.words.pick(own, true);
      if (t === null) continue;
      this.causeAt.set(`why.${x.why}`, this.g.now);
      return fillLine(t, slots);
    }
    return null;
  }

  private fits(t: string, slots: Slots): boolean {
    const text = fillLine(t, slots);
    return text.length <= LONGEST && this.open(text);
  }
}
