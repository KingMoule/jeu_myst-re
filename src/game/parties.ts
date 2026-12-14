import type { RNG } from '../core/rng';
import { dist } from '../core/util';
import { levelForXp } from '../data/skills';
import { BASE, type Item } from '../data/items';
import { itemPower } from './loot';
import { adjustBond, affinity } from './bonds';
import type { Game, Monster, Ref } from './game';
import type { Runtime, Sim } from './sim';
import { armorReduction, type AgentState } from './state';

/**
 * Agent parties (runtime only, never saved). Combat-minded adventurers band together
 * for rifts, tougher hunting grounds and elite hunts; they travel together, share
 * kill XP, split elite gold and talk on a party channel the player can overhear nearby.
 */

export type PartyGoal = 'rift' | 'elite' | 'hunt';

export interface Party {
  id: number;
  /** Members: agent ids, plus 'player' when the player joined. First entry is the leader. */
  members: Ref[];
  color: string;
  goal: PartyGoal;
  formedAt: number;
  until: number;
  /** Elite the party is hunting. */
  focus: Monster | null;
  engaged: boolean;
  /** Last time this party said something minor (engage/split lines are throttled). */
  lastChat: number;
}

export interface PartyInvite {
  party: Party;
  expires: number;
}

const PARTY_COLORS = ['#7dffb0', '#ffb347', '#c89bff', '#6fe3ff', '#ff8fb8', '#e6ff6f', '#ffd36f', '#8fb8ff'];
export const PARTY_CHAT_COLOR = '#8fe3c8';
const FIGHTERS = new Set(['grinder', 'hunter', 'casual']);
/** Followers try to stay within this distance of their anchor. */
export const FOLLOW_DIST = 3.5;
/** Kill XP is shared with members within this range. */
const SHARE_RANGE = 14;
const XP_SHARE = 0.5;
/** Party chat is only overheard this close to the player. */
const HEAR_RANGE = 22;
/** Realm-wide: at most one party commits to a new elite hunt this often (seconds). */
export const ELITE_ENGAGE_GAP = 40;
/** Leaders look this far for partymates when forming / recruiting. */
const RECRUIT_RANGE = 26;

const LINES = {
  formed: ['Group up, heading to {goal}.', 'Party formed. {goal}, let\'s go.', 'Welcome aboard! Target: {goal}.', 'Full squad-ish. Off to {goal}.'],
  elite: ['Pulling {mob}! Focus it!', 'Engaging {mob}, stay close.', '{mob} spotted. Everyone on it!', 'On {mob} now, heals ready.'],
  down: ['{name} is down! ({mob})', 'Lost {name} to {mob}...', 'Rip {name}. {mob} hits hard.'],
  split: ['{mob} down! Splitting {gold}g, {each}g each.', 'Gold from {mob} split {n} ways: {each}g each.', 'GG on {mob}. {each}g each, sent.'],
  disband: ['Good run, disbanding. o/', 'That\'s it for me, party over. ty all', 'Disbanding, gg everyone.', 'Calling it here. gg'],
  logoff: ['{name} logged off.', '{name} had to go.'],
  invite: ['{p}, want to join us?', 'hey {p}, we have room. join?', '{p} inv? we are hunting nearby'],
  recruit: ['{name}, hop in, we have a spot.', 'Picked up {name}. Welcome!', '+1: {name} is with us now.', 'o/ {name}, stick close.'],
  rollWin: ['Rolled {n} for [{item}] — mine!', '{n}! [{item}] is coming with me.', 'Ha, {n}. Sorry all, [{item}] is mine.', '[{item}] for me with a {n}. Thanks, team!'],
  rollGrace: ['gz {w}, it suits you.', 'Fair roll. Enjoy it, {w}.', 'gz! next one is mine though.', 'Well earned, {w}.'],
  rollGrumble: ['{n}... again. Of course.', 'Rigged. I needed that one.', 'Sure, {w}. Take it. Again.', 'Three runs and not a single win. Ugh.'],
  welcome: ['welcome {p}!', 'o/ {p}, stick close', 'nice, {p} joined'],
};

export class Parties {
  list: Party[] = [];
  invite: PartyInvite | null = null;
  private byMember = new Map<Ref, Party>();
  private nextId = 1;
  private formTimer = 8;
  private inviteTimer = 90;
  private followAt = new Map<string, number>();
  /** Realm-wide cooldown on parties picking a new elite to hunt. */
  private nextEliteAt = 0;

  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {
    g.on('death', () => {
      const p = this.partyOf('player');
      if (p) this.partyChat(p, this.leaderAgent(p), this.pick(LINES.down, { name: g.p.name, mob: 'the wilds' }));
    });
  }

  partyOf(ref: Ref): Party | null {
    return this.byMember.get(ref) ?? null;
  }
  colorOf(ref: Ref): string | null {
    return this.byMember.get(ref)?.color ?? null;
  }
  get playerParty(): Party | null {
    return this.partyOf('player');
  }

  private agentsOf(p: Party): AgentState[] {
    const out: AgentState[] = [];
    for (const id of p.members) {
      if (id === 'player') continue;
      const a = this.sim.byId(id);
      if (a) out.push(a);
    }
    return out;
  }
  private leaderAgent(p: Party): AgentState | null {
    return this.agentsOf(p)[0] ?? null;
  }
  /** Who followers stay close to: the player when they joined, else the leader. */
  anchorOf(p: Party): { x: number; y: number; ref: Ref } | null {
    if (p.members.includes('player')) return { x: this.g.p.x, y: this.g.p.y, ref: 'player' };
    const l = this.leaderAgent(p);
    return l ? { x: l.x, y: l.y, ref: l.id } : null;
  }
  nameOf(ref: Ref) {
    return ref === 'player' ? this.g.p.name : this.sim.byId(ref)?.name ?? '?';
  }

  private pick(lines: string[], vars: Record<string, string | number>) {
    let t = this.r.pick(lines);
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(String(v));
    return t;
  }

  /** Party chat: only heard by the player when in the party or nearby. */
  private partyChat(p: Party, from: AgentState | null, text: string, minor = false) {
    if (!from || this.sim.isQuiet) return;
    if (minor && this.g.now - p.lastChat < 25) return;
    p.lastChat = this.g.now;
    const mine = p.members.includes('player');
    if (!mine && dist(from.x, from.y, this.g.p.x, this.g.p.y) > HEAR_RANGE) return;
    from.lastChat = this.g.now;
    this.g.say(from.name, text, 'party', p.color);
  }

  // ------------------------------------------------------------ combat judgement
  /** Damage per second an agent deals to a monster (rough). */
  private dps(a: AgentState, m: Monster) {
    const st = this.sim.stats(a);
    const critMul = 1 + (st.crit / 100) * (st.critDmg / 100);
    return ((st.dmg * critMul) / st.atkInterval) * (1 - armorReduction(m.armor, levelForXp(a.xp.combat)));
  }
  private incoming(a: AgentState, m: Monster) {
    const st = this.sim.stats(a);
    return ((m.dmg / (1.6 * (m.elite?.atkMul ?? 1))) * (1 - st.armor / (st.armor + 40 + m.level * 8))) || 0.0001;
  }
  /** Can this group beat the monster with a safety margin? */
  canBeat(group: AgentState[], m: Monster): boolean {
    if (!group.length) return false;
    let dps = 0;
    let hp = 0;
    let inc = 0;
    for (const a of group) {
      dps += this.dps(a, m);
      hp += this.sim.stats(a).maxHp;
      inc = Math.max(inc, this.incoming(a, m));
    }
    const eff = m.hp + (m.elite?.shield ?? 0) * 2;
    const timeToKill = eff / Math.max(0.01, dps);
    // the elite focuses one target at a time; the group's pooled health is what it chews through
    const timeToWipe = hp / inc;
    return timeToKill < timeToWipe * 0.6;
  }

  /** Should agent `a` pick a fight with `m`? Solo agents avoid elites above their power; parties seek them. */
  canEngage(a: AgentState, m: Monster, cl: number): boolean {
    const p = this.partyOf(a.id);
    const bonus = p ? 3 : 0;
    if (m.level > cl + 2 + bonus || m.level < cl - 8 - bonus) return false;
    if (!m.elite) return true;
    const group = p ? this.agentsOf(p).filter((x) => x.online && dist(x.x, x.y, a.x, a.y) < SHARE_RANGE) : [a];
    return this.canBeat(group, m);
  }

  /**
   * Party behaviour for an agent in the 'fight' task with no target.
   * 0 = not in a party (normal logic), 1 = handled, 2 = stay put (only search locally).
   */
  assist(a: AgentState, rt: Runtime): 0 | 1 | 2 {
    const p = this.partyOf(a.id);
    if (!p) return 0;
    const focus = this.focusOf(p, a);
    if (focus) {
      rt.target = focus;
      return 1;
    }
    const anchor = this.anchorOf(p);
    if (!anchor || anchor.ref === a.id) return 0; // the leader picks the hunting ground
    if (dist(a.x, a.y, anchor.x, anchor.y) > FOLLOW_DIST) {
      this.follow(a, rt, anchor);
      return 1;
    }
    return 2;
  }

  /** The monster the party is fighting right now (elite focus, the anchor's target). */
  private focusOf(p: Party, self: AgentState): Monster | null {
    if (p.focus && !p.focus.dead) return p.focus;
    if (p.members.includes('player')) {
      const act = this.g.action;
      if (act && act.type === 'attack' && !act.monster.dead && dist(act.monster.x, act.monster.y, self.x, self.y) < SHARE_RANGE) return act.monster;
      for (const m of this.g.monsters) if (!m.dead && m.target === 'player' && dist(m.x, m.y, self.x, self.y) < SHARE_RANGE) return m;
    }
    for (const id of p.members) {
      if (id === self.id || id === 'player') continue;
      const t = this.sim.rt.get(id)?.target;
      if (t && !t.dead && dist(t.x, t.y, self.x, self.y) < 10) return t;
    }
    return null;
  }

  private follow(a: AgentState, rt: Runtime, anchor: { x: number; y: number }) {
    const now = this.g.now;
    if (rt.path.length && (this.followAt.get(a.id) ?? 0) > now) return;
    this.followAt.set(a.id, now + 1.2);
    const tx = Math.floor(anchor.x + this.r.range(-1.5, 1.5));
    const ty = Math.floor(anchor.y + this.r.range(-1.5, 1.5));
    if (!this.sim.walk(a, tx, ty)) this.sim.walk(a, Math.floor(anchor.x), Math.floor(anchor.y));
  }

  // ------------------------------------------------------------ lifecycle
  update(dt: number) {
    const g = this.g;
    const now = g.now;
    for (const p of [...this.list]) this.maintain(p, dt);
    this.formTimer -= dt;
    if (this.formTimer <= 0) {
      this.formTimer = this.r.range(6, 14);
      this.tryForm();
    }
    if (this.invite && (now > this.invite.expires || !this.list.includes(this.invite.party))) this.declineInvite(true);
    this.inviteTimer -= dt;
    if (this.inviteTimer <= 0) {
      this.inviteTimer = this.r.range(120, 260);
      this.tryInvite();
    }
  }

  private maintain(p: Party, dt: number) {
    const now = this.g.now;
    // members who logged off or wandered off to other business leave
    for (const id of [...p.members]) {
      if (id === 'player') continue;
      const a = this.sim.byId(id);
      if (!a || !a.online) {
        this.removeMember(p, id);
        const l = this.leaderAgent(p);
        if (a && l) this.partyChat(p, l, this.pick(LINES.logoff, { name: a.name }));
        continue;
      }
      const k = a.task.kind;
      if (k !== 'fight' && k !== 'rift') this.removeMember(p, id);
    }
    if (!this.list.includes(p)) return;
    const hasPlayer = p.members.includes('player');
    if (p.members.length < 2 || (!hasPlayer && now > p.until)) return this.disband(p, true);
    if (hasPlayer) p.until = Math.max(p.until, now + 60);
    // keep everyone on the same plan
    const R = this.g.s.rift;
    const kind = p.goal === 'rift' && R.active ? 'rift' : 'fight';
    if (p.goal === 'rift' && !R.active) p.goal = 'hunt';
    for (const a of this.agentsOf(p)) {
      if (a.task.kind !== kind) a.task = { kind, until: p.until };
      else a.task.until = Math.max(a.task.until, Math.min(p.until, kind === 'rift' ? R.closesAt : p.until));
      // a fighting member pulls the others in
      const rt = this.sim.rt.get(a.id);
      if (kind === 'fight' && rt && !rt.target) {
        const f = this.focusOf(p, a);
        if (f) rt.target = f;
      }
    }
    if (p.focus) {
      if (p.focus.dead) {
        p.focus = null;
        p.goal = 'hunt';
      } else if (!p.engaged && this.agentsOf(p).some((a) => p.focus!.contrib.has(a.id))) {
        p.engaged = true;
        this.partyChat(p, this.leaderAgent(p), this.pick(LINES.elite, { mob: p.focus.name }), true);
      }
    } else if (p.goal !== 'rift' && this.r.chance(dt / 20)) this.seekElite(p);
    // small groups pick up a nearby free fighter now and then (pairs keep looking for a third)
    if (p.members.length < 4 && this.r.chance(dt / (p.members.length < 3 ? 25 : 70))) this.recruit(p);
  }

  /** Free fighters near the leader who could join, best candidates first (guildmates, friends, close by). */
  private candidates(leader: AgentState): AgentState[] {
    const cl = levelForXp(leader.xp.combat);
    const near = this.sim.online().filter(
      (a) =>
        a !== leader &&
        !this.byMember.has(a.id) &&
        FIGHTERS.has(a.personality) &&
        a.hp > 0 &&
        levelForXp(a.xp.combat) >= 4 &&
        (a.task.kind === 'fight' || a.task.kind === 'rift' || a.task.kind === 'idle') &&
        Math.abs(levelForXp(a.xp.combat) - cl) <= 8 &&
        dist(a.x, a.y, leader.x, leader.y) < RECRUIT_RANGE,
    );
    // guildmates prefer to group together, and friends reach further for each other
    const lg = this.sim.guilds?.guildOf(leader.id);
    const key = (a: AgentState) => dist(a.x, a.y, leader.x, leader.y) - (lg && this.sim.guilds.guildOf(a.id) === lg ? 12 : 0) - (this.sim.bonds?.partyBonus(leader, a) ?? 0);
    return near.sort((x, y) => key(x) - key(y));
  }

  private recruit(p: Party) {
    const l = this.leaderAgent(p);
    if (!l || p.goal === 'rift') return;
    const a = this.candidates(l)[0];
    if (!a) return;
    p.members.push(a.id);
    this.byMember.set(a.id, p);
    this.sim.bonds?.onParty(this.agentsOf(p));
    a.task = { kind: 'fight', until: p.until };
    this.partyChat(p, l, this.pick(LINES.recruit, { name: a.name }), true);
  }

  /** Parties look for a known elite they can take. */
  private seekElite(p: Party) {
    const l = this.leaderAgent(p);
    if (!l || this.g.now < this.nextEliteAt) return;
    const group = this.agentsOf(p);
    const cl = Math.max(...group.map((a) => levelForXp(a.xp.combat)));
    let best: Monster | null = null;
    let bd = 60;
    const taken = new Set(this.list.map((x) => x.focus));
    for (const m of this.g.monsters) {
      if (m.dead || !m.elite || m.level > cl + 6 || taken.has(m)) continue;
      const d = dist(l.x, l.y, m.x, m.y);
      if (d < bd && this.canBeat(group, m)) {
        bd = d;
        best = m;
      }
    }
    if (best) {
      this.nextEliteAt = this.g.now + ELITE_ENGAGE_GAP * this.r.range(0.8, 1.25);
      p.focus = best;
      p.engaged = false;
      p.goal = 'elite';
    }
  }

  private tryForm() {
    const on = this.sim.online();
    if (this.list.length >= Math.max(1, Math.floor(on.length / 7))) return;
    const leaders = on.filter(
      (a) => !this.byMember.has(a.id) && FIGHTERS.has(a.personality) && levelForXp(a.xp.combat) >= 4 && a.hp > 0 && (a.task.kind === 'fight' || a.task.kind === 'rift'),
    );
    if (!leaders.length) return;
    const leader = this.r.pick(leaders);
    const near = this.candidates(leader);
    if (!near.length) return;
    // most groups aim for three or four
    const roll = this.r.next();
    const want = roll < 0.2 ? 1 : roll < 0.65 ? 2 : 3;
    this.form([leader, ...near.slice(0, want)]);
  }

  /** Create a party from 2-4 agents (the first leads). Exposed for tests. */
  form(members: AgentState[]): Party | null {
    members = members.filter((a) => !this.byMember.has(a.id)).slice(0, 4);
    if (members.length < 2) return null;
    const g = this.g;
    const R = g.s.rift;
    const leader = members[0];
    const goal: PartyGoal = leader.task.kind === 'rift' && R.active ? 'rift' : 'hunt';
    const used = new Set(this.list.map((p) => p.color));
    const color = PARTY_COLORS.find((c) => !used.has(c)) ?? this.r.pick(PARTY_COLORS);
    const p: Party = { id: this.nextId++, members: members.map((a) => a.id), color, goal, formedAt: g.now, until: g.now + this.r.range(300, 720), focus: null, engaged: false, lastChat: -999 };
    this.list.push(p);
    this.sim.bonds?.onParty(members);
    for (const a of members) {
      this.byMember.set(a.id, p);
      a.task = { kind: goal === 'rift' ? 'rift' : 'fight', until: goal === 'rift' ? R.closesAt : p.until };
    }
    this.seekElite(p);
    const label = p.goal === 'rift' ? 'the Rift' : p.focus ? p.focus.name : 'tougher grounds';
    this.partyChat(p, leader, this.pick(LINES.formed, { goal: label }));
    return p;
  }

  private removeMember(p: Party, ref: Ref) {
    const i = p.members.indexOf(ref);
    if (i < 0) return;
    p.members.splice(i, 1);
    this.byMember.delete(ref);
    if (ref !== 'player') this.followAt.delete(ref);
  }

  disband(p: Party, announce = false) {
    if (!this.list.includes(p)) return;
    if (announce && p.members.length) {
      const l = this.leaderAgent(p);
      if (l) this.partyChat(p, l, this.r.pick(LINES.disband));
    }
    const hadPlayer = p.members.includes('player');
    for (const id of [...p.members]) this.removeMember(p, id);
    this.list.splice(this.list.indexOf(p), 1);
    if (this.invite?.party === p) this.invite = null;
    if (hadPlayer) {
      this.g.toast('Your party has disbanded.', PARTY_CHAT_COLOR);
      this.g.emit('party');
    }
  }

  // ------------------------------------------------------------ events from the sim / game
  /** A monster died: party members nearby get a share of the XP; elite gold is split. */
  onKill(killer: Ref, m: Monster) {
    this.sim.bonds?.onKill(killer, m);
    const p = this.partyOf(killer);
    if (!p || m.boss) return;
    const kpos = this.g.posOf(killer) ?? { x: m.x, y: m.y };
    const playerCredited = killer === 'player' || (m.contrib.get('player') ?? 0) > m.maxHp * 0.3;
    const share = Math.max(1, Math.round(m.xp * XP_SHARE));
    for (const id of p.members) {
      if (id === killer) continue;
      if (id === 'player') {
        if (!playerCredited && dist(this.g.p.x, this.g.p.y, kpos.x, kpos.y) < SHARE_RANGE) this.g.addXp('combat', share);
        continue;
      }
      const a = this.sim.byId(id);
      if (a && a.online && dist(a.x, a.y, kpos.x, kpos.y) < SHARE_RANGE) {
        a.kills++;
        this.sim.grantXp(a, 'combat', share);
      }
    }
    if (m.elite && killer !== 'player') {
      const k = this.sim.byId(killer);
      const mates = this.agentsOf(p).filter((a) => a !== k && a.online && dist(a.x, a.y, m.x, m.y) < SHARE_RANGE);
      if (k && mates.length) {
        const each = Math.floor(m.gold / (mates.length + 1));
        if (each > 0) {
          // pure transfer between adventurers: no gold enters or leaves the realm
          for (const a of mates) {
            a.gold += each;
            k.gold -= each;
          }
          this.partyChat(p, k, this.pick(LINES.split, { mob: m.name, gold: Math.round(m.gold), each, n: mates.length + 1 }), true);
        }
      }
    }
    if (p.focus === m) {
      p.focus = null;
      p.goal = 'hunt';
    }
  }

  /** A party member died and respawned in town: they leave the party. */
  onDeath(a: AgentState, by: string) {
    const p = this.partyOf(a.id);
    if (!p) return;
    this.removeMember(p, a.id);
    const l = this.leaderAgent(p);
    this.partyChat(p, l, this.pick(LINES.down, { name: a.name, mob: by }));
    if (p.members.length < 2) this.disband(p, true);
  }

  // ------------------------------------------------------------ loot rolls
  /** Would this item replace what `ref` wears in that slot? */
  private isUpgrade(ref: Ref, it: Item): boolean {
    const slot = BASE[it.base].slot;
    if (ref === 'player') {
      const cur = this.g.p.equip[slot];
      return this.g.level('combat') >= Math.max(1, it.ilvl - 4) && (!cur || itemPower(it) > itemPower(cur) * 1.05);
    }
    const a = this.sim.byId(ref);
    if (!a) return false;
    const cur = a.gear[slot];
    return levelForXp(a.xp.combat) >= Math.max(1, it.ilvl - 4) && (!cur || itemPower(it) > itemPower(cur) * 1.05);
  }

  /**
   * A partymate found a notable item: everyone close by rolls 1-100 for it. Whoever would actually wear it
   * rolls twice and keeps the better ("a claim"); the finder gets a small nudge. Returns the winner's ref
   * (the finder when they are not in a party or alone). The caller hands the item over.
   */
  lootRoll(finder: AgentState, it: Item): Ref {
    const p = this.partyOf(finder.id);
    if (!p) return finder.id;
    const rollers = p.members.filter((id) => {
      if (id === finder.id) return true;
      // below ground the player only "stands" at the stair for the overworld's upkeep: they are not there to roll
      if (id === 'player') return !this.g.delve && dist(this.g.p.x, this.g.p.y, finder.x, finder.y) < SHARE_RANGE && this.g.p.hp > 0;
      const a = this.sim.byId(id);
      return !!a && a.online && a.hp > 0 && dist(a.x, a.y, finder.x, finder.y) < SHARE_RANGE;
    });
    if (rollers.length < 2) return finder.id;
    const rolls = rollers.map((ref) => {
      const claim = this.isUpgrade(ref, it);
      let n = this.r.int(1, 100);
      if (claim) n = Math.max(n, this.r.int(1, 100));
      if (ref === finder.id) n = Math.min(100, n + 5);
      return { ref, n, claim };
    });
    // claims beat plain rolls on ties; otherwise the higher roll wins, then the finder
    rolls.sort((x, y) => y.n - x.n || Number(y.claim) - Number(x.claim) || Number(y.ref === finder.id) - Number(x.ref === finder.id));
    const win = rolls[0];
    const winName = this.nameOf(win.ref);
    const w = win.ref === 'player' ? null : this.sim.byId(win.ref);
    if (w) this.partyChat(p, w, this.pick(LINES.rollWin, { n: win.n, item: it.name }));
    // the best loser answers: gracious if they like the winner, grumbling otherwise
    const runner = rolls.slice(1).find((x) => x.ref !== 'player');
    const loser = runner ? this.sim.byId(runner.ref) : null;
    if (loser && runner) {
      const fond = affinity(loser, win.ref) >= 0 && !(runner.claim && win.n - runner.n <= 3);
      adjustBond(loser, win.ref, fond ? 1 : -2);
      if (this.r.chance(0.7)) this.partyChat(p, loser, this.pick(fond ? LINES.rollGrace : LINES.rollGrumble, { w: winName, n: runner.n }));
    }
    if (p.members.includes('player') && rollers.includes('player') && !this.sim.isQuiet) {
      const list = rolls.map((x) => `${x.ref === 'player' ? 'You' : this.nameOf(x.ref)} ${x.n}${x.claim ? '*' : ''}`).join(', ');
      this.g.say('', `Party roll for [${it.name}]: ${list} — ${win.ref === 'player' ? 'you win' : `${winName} wins`}. (* = claim)`, 'loot', PARTY_CHAT_COLOR);
      this.g.toast(win.ref === 'player' ? `You won the roll for [${it.name}]!` : `${winName} won [${it.name}] (${win.n})`, PARTY_CHAT_COLOR);
    }
    this.g.emit('partyRoll', win.ref, it, rolls);
    return win.ref;
  }

  // ------------------------------------------------------------ the player
  private tryInvite() {
    const g = this.g;
    if (this.invite || this.playerParty || g.delve || g.world.inTown(g.p.x, g.p.y)) return;
    const pl = g.level('combat');
    const cands = this.list.filter((p) => {
      if (p.members.length >= 4 || p.goal === 'rift') return false;
      const l = this.leaderAgent(p);
      return !!l && dist(l.x, l.y, g.p.x, g.p.y) < 16 && Math.abs(levelForXp(l.xp.combat) - pl) <= 10;
    });
    if (!cands.length) return;
    this.sendInvite(this.r.pick(cands));
  }

  /** Offer the player a spot in party `p` (exposed for tests). */
  sendInvite(p: Party) {
    const l = this.leaderAgent(p);
    if (!l || this.playerParty) return;
    this.invite = { party: p, expires: this.g.now + 25 };
    this.partyChat({ ...p, members: [...p.members, 'player'] }, l, this.pick(LINES.invite, { p: this.g.p.name }));
    this.g.emit('partyInvite', l.name, p.members.length);
    this.g.emit('sfx', 'coin');
  }

  acceptInvite(): boolean {
    const inv = this.invite;
    this.invite = null;
    if (!inv || !this.list.includes(inv.party) || this.playerParty || inv.party.members.length >= 4) {
      this.g.emit('party');
      return false;
    }
    const p = inv.party;
    p.members.push('player');
    this.byMember.set('player', p);
    this.sim.bonds?.onPlayerJoined(this.agentsOf(p));
    p.until = Math.max(p.until, this.g.now + 300);
    const mate = this.r.pick(this.agentsOf(p));
    this.g.toast(`You joined ${this.leaderAgent(p)?.name ?? 'a'}'s party`, PARTY_CHAT_COLOR);
    this.partyChat(p, mate, this.pick(LINES.welcome, { p: this.g.p.name }));
    this.g.emit('party');
    return true;
  }

  declineInvite(expired = false) {
    if (!this.invite) return;
    this.invite = null;
    if (!expired) this.g.toast('Invite declined', '#cccccc');
    this.g.emit('party');
  }

  leave() {
    const p = this.playerParty;
    if (!p) return;
    this.removeMember(p, 'player');
    this.g.toast('You left the party', '#cccccc');
    if (p.members.length < 2) this.disband(p, true);
    this.g.emit('party');
  }
}
