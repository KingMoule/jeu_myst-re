// R2-live (docs/design/r2-live.md §5): the realm's adventurers on a page. The list (`gs.folk`) becomes `g.s.agents`, so the
// panels, plates and renderer that read the solo game's adventurers read these; the bodies in view (`fk`) give the ones
// about the player a place, a pace and a target. Everyone else stands at OFF. Other players in view (n below 0) are kept
// apart, in `othersOf`: drawn, and never counted, listed or clicked as adventurers.
import { RNG } from '../core/rng';
import { BASE, type Rarity } from '../data/items';
import type { Personality } from '../data/names';
import { KILN_OPEN } from '../data/kilnopen';
import { SKILLS, levelForXp, xpForLevel } from '../data/skills';
import type { Game, Monster } from '../game/game';
import { makeItem } from '../game/loot';
import { hauled, raising, tug } from '../game/raising';
import type { Runtime } from '../game/sim';
import type { Act, Doing, FolkMsg, RosterRow } from '../game/realm/folkkit';
import { Q, VIEW_LEAVE } from '../game/realm/wire';
import { wear } from '../game/realm/worn';
import { emptyXp, type AgentState } from '../game/state';

/** Where an adventurer nobody told this page the place of is kept: off every view and map. */
export const OFF = -4096;

const others = new WeakMap<Game, AgentState[]>();
const NOBODY: readonly AgentState[] = [];
/** The other players in view on a realm's page, as figures to draw (ids `p:<n>`; their walk and target in `sim.rt`). */
export const othersOf = (g: Game): readonly AgentState[] => others.get(g) ?? NOBODY;

const ropers = new WeakMap<Game, AgentState[]>();
/** Those of them who hold a rope of the season's work now. */
export const ropersOf = (g: Game): readonly AgentState[] => ropers.get(g) ?? NOBODY;

/** The cloth every player has under their plates (render/figures.ts `PLAYER_CLOTH`). */
const CLOTH = '#2e5a8b';
/** Those of whom an older server told no more than that there is a helm. */
const guessed = new WeakSet<AgentState>();
/** Must what this one wears be guessed from their level (an older server)? */
export const wornGuessed = (a: AgentState): boolean => guessed.has(a);

const places = new WeakMap<Game, Map<string, string>>();
/** Where the realm's list last said an adventurer is ('—': it did not). */
export const folkWhere = (g: Game, id: string): string => places.get(g)?.get(id) || '—';

/** A body in view: the add row's look and the last two server positions with their times (as a ViewMonster's). */
interface Seen {
  id: string;
  name: string;
  level: number;
  tunic: string;
  hair: string;
  skin: string;
  weapon: string | 0;
  rarity: number;
  helm: 0 | 1;
  /** What they wear (worn.ts); undefined: an older server. */
  worn: number | undefined;
  ax: number;
  ay: number;
  at: number;
  bx: number;
  by: number;
  bt: number;
  /** Health, % of their maximum. */
  hp: number;
  doing: Doing;
  to: number;
  /** The ghost of this body (null: none yet), and whether it wears this look. */
  ghost: AgentState | null;
  dressed: boolean;
  /** Whom they were fighting at the last step, and its health then (their blows are read from it). */
  foe: Monster | null;
  foeHp: number;
}

/** An adventurer of whom only the name and combat level are known yet. */
function ghost(id: string, name: string, level: number): AgentState {
  const xp = emptyXp();
  for (const s of SKILLS) xp[s.id] = xpForLevel(s.id === 'combat' ? level : 1);
  return {
    id,
    name,
    personality: 'casual',
    look: { tunic: '#444444', hair: '#555', skin: '#c68863' },
    x: OFF,
    y: OFF,
    hp: 100,
    gold: 0,
    xp,
    gear: {},
    bag: {},
    online: true,
    sessionLen: 0,
    gapLen: 0,
    toggleAt: 0,
    task: { kind: 'idle', until: 0 },
    beliefs: {},
    joined: 0,
    kills: 0,
    deaths: 0,
    lastChat: 0,
    bestDrop: 0,
    quitAt: 0,
    deepest: 0,
    bonds: {},
  };
}

/** What the list tells of one adventurer, onto their ghost. */
function tell(a: AgentState, [, name, personality, combat, total, gold, kills, deepest, online, act]: RosterRow) {
  a.name = name;
  a.personality = personality as Personality;
  // combat is told; the rest of the total is spread evenly over the other skills
  // (Kilncraft is left out: `state.ts` totalLevel counts it only for those who have some)
  const others = SKILLS.length - (KILN_OPEN ? 2 : 1);
  const rest = Math.max(others, total - combat);
  let i = 0;
  for (const s of SKILLS) {
    if (s.id === 'combat') a.xp[s.id] = xpForLevel(combat);
    else if (s.id === 'kilncraft') a.xp[s.id] = 0;
    else a.xp[s.id] = xpForLevel(Math.floor(rest / others) + (i++ < rest % others ? 1 : 0));
  }
  a.gold = gold;
  a.kills = kills;
  a.deepest = deepest;
  a.online = online === 1;
  a.task.kind = act as Act;
}

/** Farther than this between two words of the server (tiles) is no walk; and the health (of 100) under which it was a fall (better hurt, they may as well have left the realm: on a host as many do as die). */
const STRUCK_JUMP = 8;
const STRUCK_HP = 45;
/** Who is gone from farther off than this (tiles, either axis) was left behind at the view's edge, not struck down. */
export const FALL_R = VIEW_LEAVE - 4;

export class FolkView {
  private readonly seen = new Map<number, Seen>();
  private me: { x: number; y: number } | null | undefined;
  /** Ids of those dropped since the last step: they go to OFF. */
  private readonly gone: string[] = [];
  /** The list last taken (the same object again says nothing new). */
  private rows: unknown = null;
  /** The creatures struck since the last step, each with whom the blow is given to (null: nobody who could have). */
  private readonly struck = new Map<Monster, Runtime | null>();

  /** A message's `fk` (server time `t`, seconds). `me`: where the player stands; null: a whole view anew, nobody falls (it may tell of what was minutes ago). */
  apply(m: FolkMsg, t: number, me?: { x: number; y: number } | null): void {
    this.me = me;
    if (m.all) {
      const named = new Set<number>();
      for (const r of m.a ?? []) named.add(r[0]);
      for (const r of m.u ?? []) named.add(r[0]);
      for (const n of this.seen.keys()) if (!named.has(n)) this.drop(n);
    }
    for (const n of m.d ?? []) this.drop(n);
    for (const [n, name, qx, qy, hp, level, doing, to, tunic, hair, skin, weapon, rarity, helm, worn] of m.a ?? []) {
      const x = qx / Q;
      const y = qy / Q;
      // one already in view has changed their gear: they walk on, and stay who they are
      const was = this.seen.get(n);
      this.seen.set(n, { id: n < 0 ? 'p:' + -n : 'a' + n, name, level, tunic, hair, skin, weapon, rarity, helm, worn, ax: was?.bx ?? x, ay: was?.by ?? y, at: was?.bt ?? t, bx: x, by: y, bt: t, hp, doing, to, ghost: was?.ghost ?? null, dressed: false, foe: was?.foe ?? null, foeHp: was?.foeHp ?? 0 });
    }
    for (const [n, qx, qy, hp, doing, to] of m.u ?? []) {
      const s = this.seen.get(n);
      if (!s) continue;
      const x = qx / Q;
      const y = qy / Q;
      if (Math.abs(x - s.bx) + Math.abs(y - s.by) > STRUCK_JUMP) this.fell(s);
      // as the monsters': a new position (or a keyframe's) makes the last one the start of the way
      if (m.all || x !== s.bx || y !== s.by) {
        s.ax = s.bx;
        s.ay = s.by;
        s.at = s.bt;
        s.bx = x;
        s.by = y;
        s.bt = t;
      }
      s.hp = hp;
      s.doing = doing;
      s.to = to;
    }
  }

  private drop(n: number) {
    const s = this.seen.get(n);
    if (!s) return;
    this.fell(s);
    this.gone.push(s.id);
    this.seen.delete(n);
  }

  /** Is anybody in view at creature `id`? */
  strikes(id: number): boolean {
    for (const s of this.seen.values()) if (s.doing === 2 && s.to === id) return true;
    return false;
  }

  /** Out of a fight at one bound, and badly hurt in it: they were struck down (the page is not told), and the picture lets them fall. */
  private fell(s: Seen) {
    const me = this.me;
    if (me === null || (me && Math.max(Math.abs(s.bx - me.x), Math.abs(s.by - me.y)) > FALL_R)) return;
    if (s.ghost && s.doing === 2 && s.hp < STRUCK_HP) s.ghost.deaths++;
  }

  /** The bodies onto the game's adventurers, `rt` the moment shown (the monsters' INTERP_S in the past). */
  step(g: Game, rt: number, dt: number): void {
    const sim = g.sim;
    for (const id of this.gone) {
      const a = sim.byId(id);
      if (!a) {
        // (another player)
        sim.rt.delete(id);
        continue;
      }
      a.x = a.y = OFF;
      sim.grid.move(a);
      const r = sim.rt.get(id);
      if (!r) continue;
      if (r.path.length) r.path = [];
      r.target = null;
      r.node = null;
    }
    this.gone.length = 0;
    let mates = others.get(g);
    if (mates) mates.length = 0;
    let hold = ropers.get(g);
    if (hold) hold.length = 0;
    const raise = raising(g);
    const pull = raise ? tug(raise, g.now) : 0;
    for (const [n, s] of this.seen) {
      let a = n < 0 ? (s.ghost ?? ghost(s.id, s.name, s.level)) : sim.byId(s.id);
      if (n < 0) {
        if (!mates) others.set(g, (mates = []));
        mates.push(a!);
      }
      if (!a) {
        // in view and not in the list (an arrival): there all the same
        a = s.ghost ?? ghost(s.id, s.name, s.level);
        sim.mirrorAgents([...g.s.agents, a]);
      }
      if (s.ghost !== a || !s.dressed) {
        s.ghost = a;
        s.dressed = true;
        const told = s.worn !== undefined;
        a.look = { tunic: told && n < 0 ? CLOTH : s.tunic, hair: s.hair, skin: s.skin };
        if (n < 0) a.xp.combat = xpForLevel(s.level);
        a.gear = {};
        if (s.weapon && BASE[s.weapon]) a.gear.weapon = makeItem(new RNG(1), s.weapon, 0, 1, s.rarity as Rarity);
        if (told) wear(a.gear, s.worn!);
        else if (s.helm) a.gear.head = makeItem(new RNG(1), 'helm', 0, 1, 0);
        if (told) guessed.delete(a);
        else guessed.add(a);
        // their stats follow what they wear (the blow they were at goes on)
        const timer = sim.rt.get(a.id)?.timer;
        sim.rt.delete(a.id);
        if (timer) sim.runtimeOf(a).timer = timer;
      }
      // (the list is a minute old at most: who is in view is online)
      if (n >= 0 && !a.online) sim.setOnline(a, true);
      // the monsters' `lerpAt` rule (realmview.ts)
      const span = s.bt - s.at;
      if (span <= 0 || rt >= s.bt) {
        a.x = s.bx;
        a.y = s.by;
      } else {
        const k = Math.max(0, (rt - s.at) / span);
        a.x = s.ax + (s.bx - s.ax) * k;
        a.y = s.ay + (s.by - s.ay) * k;
      }
      // (one of the crew at their rope: the beat is worked out here, and they look at the work as they haul)
      const spot = raise && n >= 0 && s.doing === 0 ? hauled(g, raise, s.id, a.x, a.y) : null;
      if (spot) {
        a.x += spot.dx * pull;
        a.y += spot.dy * pull;
      }
      if (n >= 0) sim.grid.move(a);
      else if (s.doing === 5 && raise) {
        if (!hold) ropers.set(g, (hold = []));
        hold.push(a);
      }
      const r = sim.runtimeOf(a);
      a.hp = (s.hp / 100) * r.stats.maxHp;
      if (s.doing === 1) {
        const tx = Math.floor(s.bx);
        const ty = Math.floor(s.by);
        if (r.path.length !== 1 || r.path[0][0] !== tx || r.path[0][1] !== ty) r.path = [[tx, ty]];
      } else if (spot) {
        const tx = Math.floor(spot.x - spot.dx * 2);
        const ty = Math.floor(spot.y - spot.dy * 2);
        if (r.path.length !== 1 || r.path[0][0] !== tx || r.path[0][1] !== ty) r.path = [[tx, ty]];
      } else if (r.path.length) r.path = [];
      let target: typeof r.target = null;
      if (s.doing === 2)
        for (const m of g.monsters)
          if (m.id === s.to) {
            target = m;
            break;
          }
      r.target = target;
      r.node = null;
      if (s.doing === 3) {
        const x = s.to % g.world.mapW;
        const y = Math.floor(s.to / g.world.mapW);
        // (ground not in memory yet: looking would make its chunk on this frame; a later step looks again)
        if (!g.world.ready || g.world.ready(x, y)) r.node = g.world.nodeOn(x, y) ?? null;
      }
      r.timer -= dt;
      // the health of their foe falls, or it is gone: somebody's blow (`swings`)
      if (s.foe && (s.foe === target ? target.hp < s.foeHp : !g.monsters.includes(s.foe))) this.struck.set(s.foe, null);
    }
    this.swings(g);
  }

  /**
   * Whose blows those were: a page is told a creature's health, not who took of it. Of those on it who could have struck
   * (within their weapon's reach, their own interval gone by since their last swing here) the one whose swing has been
   * due longest swings, one swing a loss. A loss nobody could have made (a player's blow, poison) moves nobody.
   */
  private swings(g: Game): void {
    const struck = this.struck;
    for (const s of this.seen.values()) {
      const a = s.ghost!;
      const r = g.sim.runtimeOf(a);
      const target = r.target;
      if (struck.size) {
        // (one that is gone was struck by whoever was on it, though they may be on to the next already)
        const m = s.foe && s.foe !== target && struck.has(s.foe) && !g.monsters.includes(s.foe) ? s.foe : target;
        // (the reach is the sim's own, `Sim.attack`)
        if (m && struck.has(m) && r.timer <= 1e-6 && Math.hypot(a.x - m.x, a.y - m.y) <= r.stats.range + 0.3 + m.size * 0.3) {
          const best = struck.get(m);
          if (!best || r.timer < best.timer) struck.set(m, r);
        }
      }
      if ((s.foe = target)) s.foeHp = target.hp;
    }
    for (const r of struck.values()) if (r) r.timer = r.stats.atkInterval;
    struck.clear();
  }

  /** The realm's list as the game's adventurers (`Sim.mirrorAgents`). A known one keeps their object. No list: none. */
  roster(g: Game, rows: unknown): void {
    if (!Array.isArray(rows)) {
      if (this.rows) g.sim.mirrorAgents([]);
      places.delete(g);
      this.rows = null;
      return;
    }
    if (rows === this.rows) return;
    this.rows = rows;
    const list: AgentState[] = [];
    const where = new Map<string, string>();
    places.set(g, where);
    for (const row of rows as RosterRow[]) {
      const [n, name, , combat] = row;
      if (n < 0) continue;
      const id = 'a' + n;
      where.set(id, row[10]);
      const known = g.sim.byId(id);
      const a = known ?? ghost(id, name, combat);
      // a new combat level: their stats are worked out again
      if (known && levelForXp(known.xp.combat) !== combat) g.sim.rt.delete(id);
      tell(a, row);
      list.push(a);
    }
    g.sim.mirrorAgents(list);
  }
}
