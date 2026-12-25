/**
 * What the adventurers of a drawn realm have to talk of (chatter.ts `TalkSource`): where their body really is (realm/
 * folk.ts), the street or the counter they stand at, the residents a few steps away, the pot and the marks, the news, the
 * gates and roads, the beasts by them. Lines: data/chattown.ts. Reads only. Hung on the sim by `startFolk`: the solo game
 * never loads it.
 */
import { TOWN_TALK } from '../data/chattown';
import { MAT, NODE_DEFS } from '../data/items';
import { MONSTER } from '../data/monsters';
import { CLOSED_TALK } from '../data/realmclosed';
import type { SkillId } from '../data/skills';
import { MARK_IDS, TOWN_BODIES, type MarkId } from '../data/townsfolk';
import { agentGood } from './aims';
import type { ChatRng } from './chatdirector';
import { goodsName, partOfDay, type Fact, type TalkSource } from './chatter';
import type { Game, Monster } from './game';
import { HOME_NAMES, homeRank } from './homes';
import type { Folk } from './realm/folk';
import type { RealmGameWorld } from './realm/harness';
import { insideTown, townOf, type Town } from './realm/town';
import { whereIs } from './realm/townsfolk';
import { seasonAt } from './seasons';
import type { AgentState } from './state';
import { bowlsIn, markLacks, townWire } from './townkit';
import { newTown, stageOf } from './townwork';
import { wildLeave } from './wildbeasts';
import { T } from './world';

/** The talk of a street by its name in the plan; the squares by their middle and reach. */
const STREETS: Readonly<Record<string, string>> = {
  'Axle Street': 'axle', 'the Long Wait': 'long_wait', 'Nosebag Lane': 'nosebag', 'Wagon Row': 'wagon_row', 'Tailboard Lane': 'tailboard', 'South Street': 'south',
  "Sawyers' Way": 'sawyers', 'Quiet Street': 'quiet', 'Linen Lane': 'linen', Highside: 'highside', 'Slack footpath': 'slack',
};
const SQUARES: readonly [talk: string, x: number, y: number, r: number][] = [['well_square', -1, 2, 5], ['cartmarket', -17, 3, 5], ['bell_yard', 11, -1, 5]];
/** Tiles: by a gate; in talking distance of a resident; a beast that is there to be spoken of; a crowd's reach and its least. */
const GATE_R = 9;
const NEAR_R = 5;
const BEAST_R = 11;
const CROWD_R = 9;
const CROWD_N = 6;
/** Of the openings, those by somebody a player can see (when there is one). */
const SEEN = 0.75;
/** A row of news is told this many times, by as many people. */
const TELLINGS = 2;
/** What a mark is called in a sentence. */
const MARK_SAID: Readonly<Record<MarkId, string>> = { gate: 'the Bridge Gate', awnings: 'the awnings', lamps: 'the street lamps' };

const NODE_SKILL: Readonly<Record<string, SkillId>> = Object.fromEntries(NODE_DEFS.map((n) => [n.yields, n.skill]));
/** What is learnt at a counter. */
const COUNTER_SKILL: Readonly<Record<string, SkillId>> = { forge: 'smithing', workbench: 'woodcraft', hearth: 'cooking', alembic: 'alchemy', tannery: 'leatherwork' };
/** What they call their home: "a cottage"; the first of them "a room"; '' while there is nothing to speak of. */
export function homeSaid(a: AgentState): string {
  const rank = homeRank(a.home?.v ?? 0);
  return rank < 0 ? '' : HOME_NAMES[rank][1].replace(' of their own', '');
}

const both = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** How far (x, y) is from a line of points. */
export function awayFrom(line: readonly (readonly [number, number])[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

export class FolkTalk implements TalkSource {
  readonly talk = TOWN_TALK;
  readonly town: boolean;
  private readonly plan: Town | null;
  private readonly hub: { x: number; y: number; name: string };
  private readonly hubs: ReadonlySet<string>;
  private readonly told = new Map<number, number>();

  constructor(
    private g: Game,
    private folk: Folk,
  ) {
    const w = g.world as unknown as RealmGameWorld;
    this.hub = w.big.plan.hubs().find((h) => h.woven && h.kind === 'capital')!;
    this.plan = townOf((this.hub as unknown as { id: string }).id) ?? null;
    this.town = !!this.plan;
    this.hubs = new Set(w.big.plan.hubs().map((h) => h.name));
  }

  speaker(r: ChatRng): AgentState | null {
    const on = this.g.sim.online();
    if (!on.length) return null;
    const seen = r.chance(SEEN) ? on.filter((a) => this.folk.live(a)) : [];
    return r.pick(seen.length ? seen : (on as AgentState[]));
  }

  private inside(x: number, y: number): boolean {
    return !!this.plan && insideTown(this.plan, Math.floor(x) - this.hub.x, Math.floor(y) - this.hub.y);
  }
  /** A hub's name as it is, a land's with its article ("Sallowmere", "the Levels"); '' for what this realm does not talk of. */
  private place(x: number, y: number): string {
    const name = this.g.world.placeName!(x, y);
    if (!name || CLOSED_TALK.test(name)) return '';
    return this.hubs.has(name) ? name : `the ${name.replace(/^The /, '')}`;
  }

  facts(a: AgentState): Fact[] {
    const out: Fact[] = [];
    const add = (id: string, w: number, slots?: Fact['slots'], more?: Partial<Fact>) => void out.push({ id, w, slots, ...more });
    const b = this.folk.body(a);
    const inTown = this.inside(a.x, a.y);
    if (b?.at) add(`at.${b.at}`, 5);
    else if (b?.phase === 'work' && b.apart && (b.act === 'craft' || b.act === 'trade')) add(`full.${b.act}`, 5);
    if (b?.phase === 'work' && b.act === 'craft' && b.at) add('doing.craft', 1);
    if (b?.phase === 'work' && b.act === 'idle') add('doing.rest', 1.2);
    const here = this.place(a.x, a.y);
    if (b?.phase === 'work' && !inTown && here) {
      // (what they really take there: aims.ts; `b.yields` is the ground's plain good)
      const good = b.act === 'gather' && b.yields ? agentGood(a, b.yields, !!this.g.sim.rt.get(a.id)?.gatherFor) : '';
      out.push(...this.g.sim.chatter.gatherFacts(good, here, 4));
      if (b.act === 'fight') add('doing.fight', 3, { place: here });
    }
    if (b?.phase === 'work') out.push(...this.g.sim.chatter.learnFact(a, b.act === 'fight' ? 'combat' : b.act === 'gather' && b.yields ? NODE_SKILL[b.yields] : b.act === 'craft' && b.at ? COUNTER_SKILL[b.at] : undefined));
    this.houses(a, add);
    if (b?.live) this.beasts(a, add);
    if (inTown) this.streets(a, add);
    else this.lands(a, add);
    if (b?.phase === 'go') this.ways(a, b.x, b.y, inTown, here, add);
    if (this.plan) this.common(inTown ? 1 : 0.5, add);
    this.news(a, add);
    return out;
  }

  /** The house they keep, and a neighbour's a few steps away (homes.ts). */
  private houses(a: AgentState, add: (id: string, w: number, slots?: Fact['slots'], more?: Partial<Fact>) => void) {
    const home = homeSaid(a);
    if (home) add('house.mine', 0.9, { home });
    let best: AgentState | undefined;
    for (const o of this.g.sim.online()) if (o !== a && o.home && Math.abs(o.x - a.x) <= NEAR_R * 2 && Math.abs(o.y - a.y) <= NEAR_R * 2 && homeRank(o.home.v) > homeRank(best?.home?.v ?? 0)) best = o;
    if (best) add('house.tease', 2.2, { home: homeSaid(best), who: best.name }, { with: best });
  }

  /** The beast in hand, else one of the land's own kinds near by; none of the wild that lies low just now (a pilferer in its hole, a heap of stones). */
  private beasts(a: AgentState, add: (id: string, w: number, slots?: Fact['slots']) => void) {
    const t = this.g.sim.rt.get(a.id)?.target;
    const low = (q: Monster) => !!q.def.wild && wildLeave(this.g, q);
    let m = t && !t.dead && !t.elite && !low(t) ? t : undefined;
    const busy = !!m;
    if (!m) m = this.g.monsters.find((q) => !q.dead && !q.elite && this.talk[`kind.${q.def.id}`] && Math.abs(q.x - a.x) <= BEAST_R && Math.abs(q.y - a.y) <= BEAST_R && !low(q));
    if (!m || m.def.regional) return;
    if (this.talk[`kind.${m.def.id}`]) add(`kind.${m.def.id}`, 5, { mob: m.def.name });
    else if (busy) add('doing.fightMob', 3, { mob: m.def.name });
  }

  private streets(a: AgentState, add: (id: string, w: number, slots?: Fact['slots']) => void) {
    const { plan, hub, g } = this;
    if (!plan) return;
    const x = a.x - 0.5 - hub.x;
    const y = a.y - 0.5 - hub.y;
    const square = SQUARES.find(([, sx, sy, r]) => Math.hypot(x - sx, y - sy) <= r);
    if (square) add(`street.${square[0]}`, 2);
    else {
      let best = '';
      let by = Infinity;
      for (const s of plan.plan.streets) {
        const d = STREETS[s.name] ? awayFrom(s.line, x, y) - s.width / 2 : Infinity;
        if (d < by && d <= 1.5) (best = STREETS[s.name]), (by = d);
      }
      if (best) add(`street.${best}`, 2.5);
    }
    let n = 0;
    for (const o of g.sim.online()) if (Math.abs(o.x - a.x) <= CROWD_R && Math.abs(o.y - a.y) <= CROWD_R) n++;
    if (n >= CROWD_N) add('street.home', 0.8, { n });
    const wire = townWire(g);
    const season = seasonAt(g.now).def.id;
    for (const { seat, body } of TOWN_BODIES) {
      const p = whereIs(plan, body.key, g.wallClock(), season, wire.gather);
      if (!p.home && Math.hypot(p.x - x, p.y - y) <= NEAR_R) {
        add(`near.${seat}`, 2.5);
        break;
      }
    }
  }

  /** The hub's yard or the land around them, and the bridge underfoot. */
  private lands(a: AgentState, add: (id: string, w: number) => void) {
    const w = this.g.world as unknown as RealmGameWorld;
    const plan = w.big.plan;
    const hub = plan.nearestHub(a.x, a.y);
    if (hub && hub.id !== (this.hub as unknown as { id: string }).id && w.placeName!(a.x, a.y) === hub.name) return add(`land.${hub.id}`, 3);
    const r = plan.regions()[w.regionAt(a.x, a.y)];
    if (r?.woven) add(`land.${r.id}`, 1.8);
    if (w.tile(Math.floor(a.x), Math.floor(a.y)) === T.BRIDGE) add('road.bridge', 5);
  }

  /** On their way: out by a gate, home by one, or the road between. */
  private ways(a: AgentState, x: number, y: number, inTown: boolean, here: string, add: (id: string, w: number, slots?: Fact['slots']) => void) {
    const home = this.inside(x, y);
    const to = home ? this.hub.name : this.place(x, y);
    if (inTown && home) return;
    const gate = this.plan?.plan.gates.find((q) => !q.shut && Math.hypot(a.x - this.hub.x - q.at[0], a.y - this.hub.y - q.at[1]) <= GATE_R);
    if (gate && home) return add('gate.back', 5, { gate: gate.name });
    if (gate && to) return add('gate.out', 5, { gate: gate.name, place: to });
    if (inTown || !to || to === here) return;
    if (home) add('road.home', 3, { place: to });
    else add(Math.hypot(a.x - x, a.y - y) > 80 ? 'road.long' : 'doing.road', 3, { place: to });
    if (Math.hypot(a.x - x, a.y - y) > 80) add('doing.road', 2, { place: to });
  }

  /** The pot, the marks and the beasts: what everybody in the town knows. */
  private common(w: number, add: (id: string, w: number, slots?: Fact['slots'], more?: Partial<Fact>) => void) {
    const { g } = this;
    const town = g.s.town ?? newTown();
    const bowls = bowlsIn(town.pot.pts);
    if (!bowls) add('pot.empty', 0.9 * w);
    else if (bowls > 1) add(bowls >= 30 ? 'pot.full' : 'pot.some', 0.9 * w, { n: bowls });
    const giver = bowls && town.pot.by[0];
    if (giver) add('pot.by', 0.6 * w, { who: giver }, { not: [giver] });
    const day = partOfDay(g.wallClock()) === 'day';
    for (const id of MARK_IDS) {
      if (id === 'lamps' && day) continue; // (what one says of lamps is said of them lit, or in the dark)
      const { pts } = town.marks[id];
      const n = markLacks(id, pts);
      const stage = stageOf(id, pts);
      if (stage === 2 || n > 2) add(`mark.${id}${stage}`, 0.7 * w, { n });
    }
    for (const [id, state] of townWire(g).beasts) if (state === 1 && MONSTER[id]?.regional) add('kind.beastUp', 0.35 * w, { beast: MONSTER[id].regional!.title });
  }

  /** What they saw happen they tell as theirs; anyone else tells it as heard (`heard.*`). */
  private news(a: AgentState, add: (id: string, w: number, slots?: Fact['slots'], more?: Partial<Fact>) => void) {
    const { g } = this;
    for (const row of this.folk.news) {
      const n = this.told.get(row.id) ?? 0;
      if (n >= TELLINGS || !row.who.length || g.now - row.t > 480) continue;
      const slots: Record<string, string | number> = { who: both(row.who) };
      let id = '';
      if (row.kind === 'craft') (id = `news.${row.at}`), (slots.item = row.at === 'forge' ? `[${row.what}]` : row.what);
      else if (row.kind === 'gave') {
        const qty = row.n ?? 1;
        Object.assign(slots, { qty, mat: MAT[row.what].name, goods: goodsName(row.what, qty) });
        if (row.at === 'pot') id = 'news.pot';
        else (id = 'news.mark'), (slots.what = MARK_SAID[row.at as MarkId]);
      } else if (row.kind === 'beast') (id = 'news.beast'), (slots.beast = row.what);
      else if (row.kind === 'fall') (id = 'news.fall'), (slots.mob = row.what);
      else if (row.what === 'whole') id = 'mark.whole';
      if (id.startsWith('news.') && !this.folk.saw.get(row.id)?.has(a.name)) id = `heard.${id.slice(5)}`;
      if (id) add(id, row.kind === 'beast' || row.kind === 'mark' ? 6 : 2.5, slots, { not: row.who, told: () => this.told.set(row.id, n + 1) });
    }
    if (this.told.size > 200) this.told.clear();
  }
}
