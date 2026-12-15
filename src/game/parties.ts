import type { RNG } from '../core/rng';
import { dist } from '../core/util';
import { levelForXp } from '../data/skills';
import { BASE, MAT, type Item } from '../data/items';
import { RECIPES } from '../data/recipes';
import type { SkillId } from '../data/skills';
import { itemPower } from './loot';
import { adjustBond, affinity, FRIEND, RIVAL } from './bonds';
import type { Game, Monster, Ref } from './game';
import type { Runtime, Sim } from './sim';
import { armorReduction, type AgentState } from './state';
import { ZONES } from '../data/monsters';
/** Adventurers already helping someone (rescue, aid, escort) finish that before joining a party. */
const HELP_REFS = new Set<string>(['rescue', 'aid', 'escort']);

/**
 * Agent parties (runtime only, never saved). Combat-minded adventurers band together
 * for rifts, tougher hunting grounds and elite hunts; they travel together, share
 * kill XP, split elite gold and talk on a party channel the player can overhear nearby.
 */

export type PartyGoal = 'rift' | 'elite' | 'hunt';

/**
 * Party roles (runtime only): picked from gear and skills whenever the roster changes.
 * Warden: draws nearby foes off partymates and takes a little less damage. Mender: now and then
 * patches up the most hurt partymate close by. Striker: hits a little harder.
 */
export type PartyRole = 'warden' | 'mender' | 'striker';
export const ROLE_INFO: Record<PartyRole, { name: string; icon: string; color: string; desc: string }> = {
  warden: { name: 'Warden', icon: '🛡', color: '#8fb8ff', desc: 'Draws foes off nearby partymates; takes 12% less damage.' },
  mender: { name: 'Mender', icon: '✚', color: '#7dffb0', desc: 'Every few seconds, heals the most hurt partymate nearby a little.' },
  striker: { name: 'Striker', icon: '⚔', color: '#ffb347', desc: 'Deals 8% more damage.' },
};
/** Role tuning: modest on purpose. */
export const ROLE_TUNE = {
  wardenTaken: 0.88,
  strikerDmg: 1.08,
  /** Foes attacking a partymate within this range of the warden may turn on the warden. */
  tauntRange: 6,
  tauntChance: 0.5,
  tauntEvery: 1.5,
  mendEvery: 4,
  mendRange: 8,
  /** Share of the patient's max health restored per mend. */
  mendPct: 0.05,
};
/**
 * Parties 4.0: composition. A "true" Mender brews well or carries a staff; a true Warden carries a sword
 * or is clearly the sturdiest. Groups missing one go looking for it (agents first, the player when they fit),
 * and a balanced group (true Warden + true Mender + a Striker) fights its elite a little more in step.
 */
export const COMP_TUNE = {
  /** Mend score (alchemy + herbalism/2, +20 with a staff) that makes a real healer. */
  trueMender: 20,
  /** Leaders look for a missing role at most this often (seconds), and say so in world chat. */
  seekEvery: 90,
  /** Damage bonus of a balanced group's members against the elite they hunt. */
  balancedFocusDmg: 1.06,
  /** Recruit sort bonus (tiles) for a candidate who fills the gap. */
  fillPull: 18,
  /** A player who fills a gap is invited from further away. */
  fillInviteRange: 24,
};
/**
 * Parties 5.0: the player's own group call. The player posts "looking for more" (optionally for one role);
 * fitting adventurers (close in level, free, not rivals, filling the asked role) whisper back and join after a moment.
 */
export const LFM_TUNE = {
  /** How long a call stays open (seconds), and the wait before the player can call again. */
  open: 75,
  cooldown: 45,
  /** Answers are looked for this often while a call is open (one scan of the online list per tick). */
  scanEvery: 2.5,
  /** Combat levels away from the player an answer can be. */
  levelGap: 7,
  /** Tiles: adventurers further away do not hear about it (they still walk over once they say yes). */
  reach: 70,
  /** At most this many say yes to one call; one busy friend may whisper a polite no. */
  maxAnswers: 2,
  /** Seconds between the yes whisper and joining. */
  joinDelay: [4, 9] as [number, number],
};
export interface PlayerLfm {
  role: PartyRole | null;
  at: number;
  until: number;
  /** Who said yes (agent ids) and when they join; who already answered (yes or no). */
  coming: { id: string; at: number; role: PartyRole | null }[];
  answered: Set<string>;
  scanAt: number;
  joined: number;
  declined: boolean;
}

/** Rare materials: tier 3+ drops worth this much are rolled for in a party (boss spoils are per contributor). */
export const RARE_MAT_VALUE = 90;
/** A party rolls for materials at most this often (seconds); in between, finders keep them. */
export const MAT_ROLL_GAP = 30;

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
  /** Each member's role (see PartyRole), refreshed when the roster changes. */
  roles: Map<Ref, PartyRole>;
  /** Next role ticks (warden taunt, mender heal) and the last material roll. */
  tauntAt: number;
  mendAt: number;
  matRollAt: number;
  /** Parties 4.0: the role the group lacks (refreshed with roles), when it last called for one, and balance. */
  need: PartyRole | null;
  seekAt: number;
  balanced: boolean;
}

export interface PartyInvite {
  party: Party;
  expires: number;
  /** The role the group hopes the player fills (Parties 4.0). */
  role?: PartyRole | null;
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
  matWin: ['Rolled {n} for {q}[{item}]. Into my bag it goes.', '{n} on {q}[{item}]! Mine.', '{q}[{item}] with a {n}. I\'ll put it to use.'],
  roles: ['{w} holds them, {m} keeps us standing, the rest of us hit hard.', 'Roles: {w} up front, {m} on mending. Let\'s go.', '{w}, you tank. {m}, keep us alive. Everyone else, swing.'],
  rolesNoMend: ['{w} holds them, everyone else hits hard.', '{w} up front, rest of us on damage.', '{w}, you take the hits. We\'ll do the rest.'],
  lfm: ['LFM: a {role} for the {target} hunt. Anyone?', 'Looking for a {role} for {target}, we have a spot.', 'Need a {role}! Heading for {target}, /w {name}.', '{role} wanted for {target}. Friendly group, fair rolls.'],
  filled: ['Found our {role}: {name}. Welcome!', 'Finally, a {role}! Glad to have you, {name}.', '{name} is our {role} now. We\'re complete.'],
  inviteRole: ['{p}, we need a {role} and you look the part. Join us?', 'hey {p}, short a {role}. want in?', '{p}! You\'d make a fine {role}. We have a spot.'],
  balancedKill: ['Textbook. That\'s how a full group takes {mob}.', '{mob} down. Wall, mender, blades: it works.', 'Clean kill on {mob}. Good roles, everyone.'],
  lfmYes: ['I can do {role}, {p}. Omw!', 'Free right now, {role} here. Coming to you.', 'hey {p}, saw your call. {role}, on my way.', 'Count me in. I\'ll {verb}.'],
  lfmYesAny: ['I\'m free, {p}. Heading over.', 'Saw your call. Coming!', 'Sure, I\'ll join. omw {p}', 'Need a hand? On my way.'],
  lfmFriendNo: ['Wish I could, {p}, I\'m with {who} right now. Next time!', 'Sorry {p}, already grouped. Ping me later?', 'Can\'t, mid-run with my group. Good luck!'],
  lfmJoin: ['o/ {p}, here. Where to?', 'Made it. Lead the way, {p}.', 'Here! {role} reporting.', 'Hi all. Ready when you are.'],
  taunt: ['Over here, {mob}!', 'Eyes on me, {mob}!', 'I\'ve got {mob}, back off it.'],
};

export class Parties {
  list: Party[] = [];
  invite: PartyInvite | null = null;
  private byMember = new Map<Ref, Party>();
  private nextId = 1;
  private formTimer = 8;
  private roleTick = 0;
  private inviteTimer = 90;
  private followAt = new Map<string, number>();
  /** Parties 5.0: the player's open group call (runtime only). */
  lfm: PlayerLfm | null = null;
  private lfmReadyAt = 0;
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

  roleOf(ref: Ref): PartyRole | null {
    return this.byMember.get(ref)?.roles.get(ref) ?? null;
  }
  /** Damage dealt multiplier from the party role (strikers hit harder). */
  dmgMul(ref: Ref, m?: Monster): number {
    let mul = this.roleOf(ref) === 'striker' && this.roleActive(ref) ? ROLE_TUNE.strikerDmg : 1;
    // a balanced group fights its hunted elite a little more in step
    const p = m ? this.byMember.get(ref) : null;
    if (p && p.balanced && p.focus === m && this.roleActive(ref)) mul *= COMP_TUNE.balancedFocusDmg;
    return mul;
  }
  /** Damage taken multiplier from the party role (wardens shrug off a little). */
  takenMul(ref: Ref): number {
    return this.roleOf(ref) === 'warden' && this.roleActive(ref) ? ROLE_TUNE.wardenTaken : 1;
  }
  /** Roles only matter in the overworld: below ground the player is not with their partymates. */
  private roleActive(ref: Ref) {
    return ref !== 'player' || !this.g.delve;
  }

  /** How well `ref` would guard and mend (the role scores). */
  roleScores(ref: Ref): { ref: Ref; guard: number; mend: number; sword: boolean } {
    let armor = 0, maxHp = 0, weapon = 'sword', brew = 0;
    if (ref === 'player') {
      const st = this.g.stats;
      armor = st.armor;
      maxHp = st.maxHp;
      weapon = st.weapon;
      brew = this.g.level('alchemy') + this.g.level('herbalism') * 0.5;
    } else {
      const a = this.sim.byId(ref);
      if (a) {
        const st = this.sim.stats(a);
        armor = st.armor;
        maxHp = st.maxHp;
        weapon = st.weapon;
        brew = levelForXp(a.xp.alchemy) + levelForXp(a.xp.herbalism) * 0.5;
      }
    }
    return { ref, guard: armor + maxHp * 0.15 + (weapon === 'sword' ? 15 : 0), mend: brew + (weapon === 'staff' ? 20 : 0), sword: weapon === 'sword' };
  }

  /** Would `ref` fill this missing role? */
  fills(ref: Ref, role: PartyRole): boolean {
    const s = this.roleScores(ref);
    return role === 'mender' ? s.mend >= COMP_TUNE.trueMender : role === 'warden' ? s.sword : true;
  }

  /** Recompute roles from gear and skills: the toughest guards, the best brewer/staff mends (3+), the rest strike. */
  assignRoles(p: Party) {
    const info = p.members.map((ref) => this.roleScores(ref));
    const roles = new Map<Ref, PartyRole>();
    const byGuard = [...info].sort((x, y) => y.guard - x.guard || (x.ref < y.ref ? -1 : 1));
    if (byGuard.length) roles.set(byGuard[0].ref, 'warden');
    const rest = info.filter((x) => !roles.has(x.ref)).sort((x, y) => y.mend - x.mend || (x.ref < y.ref ? -1 : 1));
    // a pair has no spare hands for mending unless one of them really is a healer
    if (rest.length && (info.length >= 3 || rest[0].mend >= 20)) roles.set(rest[0].ref, 'mender');
    for (const x of info) if (!roles.has(x.ref)) roles.set(x.ref, 'striker');
    const before = p.roles;
    p.roles = roles;
    // what the group lacks: a real healer first, then someone with a sword up front
    const w = byGuard[0];
    const mender = [...roles].find(([, r]) => r === 'mender')?.[0];
    const mendOk = !!mender && info.find((x) => x.ref === mender)!.mend >= COMP_TUNE.trueMender;
    const wardOk = !!w && w.sword;
    p.need = !mendOk ? 'mender' : !wardOk ? 'warden' : null;
    p.balanced = info.length >= 3 && mendOk && wardOk && [...roles.values()].includes('striker');
    if (p.members.includes('player') && before.get('player') !== roles.get('player')) {
      const r = ROLE_INFO[roles.get('player')!];
      this.g.toast(`Party role: ${r.icon} ${r.name}`, r.color);
      this.g.emit('party');
    }
  }
  private memberWith(p: Party, role: PartyRole): Ref | null {
    for (const [ref, r] of p.roles) if (r === role && p.members.includes(ref)) return ref;
    return null;
  }
  /** Where a member stands, if they are here to act (alive, online, in the overworld). */
  private here(ref: Ref): { x: number; y: number } | null {
    if (ref === 'player') return this.g.delve || this.g.p.hp <= 0 ? null : this.g.p;
    const a = this.sim.byId(ref);
    return a && a.online && a.hp > 0 ? a : null;
  }

  /** Wardens pull foes off partymates; menders patch up the most hurt one nearby. */
  private roleEffects(p: Party) {
    const now = this.g.now;
    if (now >= p.tauntAt) {
      p.tauntAt = now + ROLE_TUNE.tauntEvery;
      const w = this.memberWith(p, 'warden');
      const wp = w ? this.here(w) : null;
      if (w && wp && !(w === 'player' && this.g.world.safeAt(wp.x, wp.y))) {
        for (const m of this.g.monsters) {
          if (m.dead || m.boss || !m.target || m.target === w || !p.members.includes(m.target)) continue;
          if (dist(m.x, m.y, wp.x, wp.y) > ROLE_TUNE.tauntRange || !this.r.chance(ROLE_TUNE.tauntChance)) continue;
          m.target = w;
          if (w === 'player') this.g.float(m.x, m.y - 1, '!', ROLE_INFO.warden.color, false, true);
          else if (m.elite) this.partyChat(p, this.sim.byId(w) ?? null, this.pick(LINES.taunt, { mob: m.name }), true);
        }
      }
    }
    if (now >= p.mendAt) {
      p.mendAt = now + ROLE_TUNE.mendEvery;
      const h = this.memberWith(p, 'mender');
      const hp = h ? this.here(h) : null;
      if (!h || !hp) return;
      let best: { ref: Ref; pct: number; max: number } | null = null;
      for (const ref of p.members) {
        const pos = this.here(ref);
        if (!pos || dist(pos.x, pos.y, hp.x, hp.y) > ROLE_TUNE.mendRange) continue;
        const max = ref === 'player' ? this.g.stats.maxHp : this.sim.stats(this.sim.byId(ref)!).maxHp;
        const cur = ref === 'player' ? this.g.p.hp : this.sim.byId(ref)!.hp;
        const pct = cur / max;
        if (pct < 0.85 && (!best || pct < best.pct)) best = { ref, pct, max };
      }
      if (!best) return;
      const n = Math.max(1, Math.round(best.max * ROLE_TUNE.mendPct));
      if (best.ref === 'player') this.g.healPlayer(n);
      else {
        const a = this.sim.byId(best.ref)!;
        a.hp = Math.min(best.max, a.hp + n);
        if (p.members.includes('player') || dist(a.x, a.y, this.g.p.x, this.g.p.y) < HEAR_RANGE) this.g.float(a.x, a.y - 1, `+${n}`, ROLE_INFO.mender.color, false, true);
      }
    }
  }

  private announceRoles(p: Party) {
    const w = this.memberWith(p, 'warden');
    const m = this.memberWith(p, 'mender');
    if (!w) return;
    const vars = { w: w === 'player' ? this.g.p.name : this.nameOf(w), m: m ? this.nameOf(m) : '' };
    this.partyChat(p, this.leaderAgent(p), this.pick(m ? LINES.roles : LINES.rolesNoMend, vars));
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
    this.roleTick -= dt;
    if (this.roleTick <= 0) {
      this.roleTick = 0.5;
      for (const p of this.list) if (p.members.length >= 2) this.roleEffects(p);
    }
    this.formTimer -= dt;
    if (this.formTimer <= 0) {
      this.formTimer = this.r.range(6, 14);
      this.tryForm();
    }
    if (this.lfm) this.tickLfm();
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
        // someone already helping (rescue, aid, escort) finishes that first
        !(a.task.kind === 'fight' && HELP_REFS.has(a.task.ref as string)) &&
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
    const need = p.members.length >= 2 ? p.need : null;
    let cands = this.candidates(l);
    if (need) {
      // prefer whoever fills the gap (a stable sort keeps the guild/friend/distance order otherwise)
      const pull = (a: AgentState) => (this.fills(a.id, need) ? -1 : 0);
      cands = [...cands].sort((x, y) => pull(x) - pull(y));
      if (!cands.length || !this.fills(cands[0].id, need)) {
        this.callForRole(p, l, need);
        // the last spot is kept for the missing role
        if (p.members.length >= 3) return;
      }
    }
    const a = cands[0];
    if (!a) return;
    const filled = !!need && this.fills(a.id, need);
    p.members.push(a.id);
    this.byMember.set(a.id, p);
    this.sim.bonds?.onParty(this.agentsOf(p));
    this.assignRoles(p);
    a.task = { kind: 'fight', until: p.until };
    if (filled && need) {
      this.partyChat(p, l, this.pick(LINES.filled, { name: a.name, role: ROLE_INFO[need].name }));
      this.g.emit('partyFilled', p.id, a.id, need);
    } else this.partyChat(p, l, this.pick(LINES.recruit, { name: a.name }), true);
  }

  /** What a group is out for, in a few words (an elite's name, else the leader's zone). */
  private targetLabel(p: Party, l: AgentState) {
    return p.focus && !p.focus.dead ? p.focus.name : ZONES[this.g.world.zoneAt(l.x, l.y)]?.name ?? 'the wilds';
  }

  /** No one nearby fills the gap: the leader asks the realm (world chat, throttled per party). */
  private callForRole(p: Party, l: AgentState, need: PartyRole) {
    const now = this.g.now;
    if (now < p.seekAt) return;
    p.seekAt = now + COMP_TUNE.seekEvery * this.r.range(0.9, 1.3);
    this.g.emit('partyLfm', p.id, need);
    if (this.sim.isQuiet) return;
    l.lastChat = now;
    this.g.say(l.name, this.pick(LINES.lfm, { role: ROLE_INFO[need].name, target: this.targetLabel(p, l), name: l.name }), 'world');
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
    const p: Party = { id: this.nextId++, members: members.map((a) => a.id), color, goal, formedAt: g.now, until: g.now + this.r.range(300, 720), focus: null, engaged: false, lastChat: -999, roles: new Map(), tauntAt: 0, mendAt: 0, matRollAt: -999, need: null, seekAt: 0, balanced: false };
    this.list.push(p);
    this.sim.bonds?.onParty(members);
    for (const a of members) {
      this.byMember.set(a.id, p);
      a.task = { kind: goal === 'rift' ? 'rift' : 'fight', until: goal === 'rift' ? R.closesAt : p.until };
    }
    this.seekElite(p);
    const label = p.goal === 'rift' ? 'the Rift' : p.focus ? p.focus.name : 'tougher grounds';
    this.partyChat(p, leader, this.pick(LINES.formed, { goal: label }));
    this.assignRoles(p);
    // groups of three or more call out who does what
    if (p.members.length >= 3) this.announceRoles(p);
    return p;
  }

  private removeMember(p: Party, ref: Ref) {
    const i = p.members.indexOf(ref);
    if (i < 0) return;
    p.members.splice(i, 1);
    this.byMember.delete(ref);
    if (ref !== 'player') this.followAt.delete(ref);
    p.roles.delete(ref);
    if (p.members.length >= 2 && this.list.includes(p)) this.assignRoles(p);
  }

  disband(p: Party, announce = false) {
    if (!this.list.includes(p)) return;
    if (announce && p.members.length) {
      const l = this.leaderAgent(p);
      if (l) this.partyChat(p, l, this.r.pick(LINES.disband));
    }
    const hadPlayer = p.members.includes('player');
    this.list.splice(this.list.indexOf(p), 1);
    for (const id of [...p.members]) this.removeMember(p, id);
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
      if (p.balanced) {
        const l = this.leaderAgent(p);
        if (l) this.partyChat(p, l, this.pick(LINES.balancedKill, { mob: m.name }), true);
        this.g.emit('partyBalancedKill', p.id, m.name);
      }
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
    const win = this.roll(p, finder, it.name, '', (ref) => this.isUpgrade(ref, it), LINES.rollWin);
    if (win) this.g.emit('partyRoll', win.ref, it, win.rolls);
    return win?.ref ?? finder.id;
  }

  /** Could `ref` craft with this material now (a recipe they have the level for uses it)? */
  canUseMat(ref: Ref, mat: string): boolean {
    const lvl = (s: SkillId) => (ref === 'player' ? this.g.level(s) : levelForXp(this.sim.byId(ref)?.xp[s] ?? 0));
    return RECIPES.some((r) => !r.patron && r.inputs.some((i) => i.id === mat) && lvl(r.skill) >= r.level);
  }

  /** Is this material drop rare enough to roll for in a party? */
  isRareMat(mat: string, qty: number): boolean {
    const d = MAT[mat];
    return !!d && d.tier >= 3 && d.baseValue * qty >= RARE_MAT_VALUE;
  }

  /**
   * A partymate looted a rare material stack: those close by roll for it like gear. Members whose craft
   * uses it claim (best of two); everyone else could still sell it. Parties roll at most every
   * MAT_ROLL_GAP seconds (finders keep the rest). Returns the winner; the caller hands the stack over.
   */
  matRoll(finder: AgentState, mat: string, qty: number): Ref {
    const p = this.partyOf(finder.id);
    if (!p || !this.isRareMat(mat, qty) || this.g.now < p.matRollAt + MAT_ROLL_GAP) return finder.id;
    const label = MAT[mat].name;
    const q = qty > 1 ? `${qty}x ` : '';
    const win = this.roll(p, finder, label, q, (ref) => this.canUseMat(ref, mat), LINES.matWin, 'can craft with it');
    if (!win) return finder.id;
    p.matRollAt = this.g.now;
    this.g.emit('partyMatRoll', win.ref, mat, qty, win.rolls);
    return win.ref;
  }

  /** The shared roll: who is close enough rolls 1-100, claims roll twice, the finder gets +5; talk about it. */
  private roll(p: Party, finder: AgentState, label: string, q: string, claimOf: (ref: Ref) => boolean, winLines: string[], note = 'claim') {
    const rollers = p.members.filter((id) => {
      if (id === finder.id) return true;
      // below ground the player only "stands" at the stair for the overworld's upkeep: they are not there to roll
      if (id === 'player') return !this.g.delve && dist(this.g.p.x, this.g.p.y, finder.x, finder.y) < SHARE_RANGE && this.g.p.hp > 0;
      const a = this.sim.byId(id);
      return !!a && a.online && a.hp > 0 && dist(a.x, a.y, finder.x, finder.y) < SHARE_RANGE;
    });
    if (rollers.length < 2) return null;
    const rolls = rollers.map((ref) => {
      const claim = claimOf(ref);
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
    if (w) this.partyChat(p, w, this.pick(winLines, { n: win.n, item: label, q }));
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
      this.g.say('', `Party roll for ${q}[${label}]: ${list} — ${win.ref === 'player' ? 'you win' : `${winName} wins`}. (* = ${note})`, 'loot', PARTY_CHAT_COLOR);
      this.g.toast(win.ref === 'player' ? `You won the roll for ${q}[${label}]!` : `${winName} won ${q}[${label}] (${win.n})`, PARTY_CHAT_COLOR);
    }
    return { ref: win.ref, rolls };
  }

  // ------------------------------------------------------------ the player
  private tryInvite() {
    const g = this.g;
    if (this.invite || this.playerParty || g.delve || g.world.safeAt(g.p.x, g.p.y)) return;
    const pl = g.level('combat');
    const fit = (p: Party) => !!p.need && this.fills('player', p.need);
    const cands = this.list.filter((p) => {
      if (p.members.length >= 4 || p.goal === 'rift') return false;
      const l = this.leaderAgent(p);
      // a group short a role the player fills reaches a little further for them
      return !!l && dist(l.x, l.y, g.p.x, g.p.y) < (fit(p) ? COMP_TUNE.fillInviteRange : 16) && Math.abs(levelForXp(l.xp.combat) - pl) <= 10;
    });
    if (!cands.length) return;
    const wanted = cands.filter(fit);
    this.sendInvite(this.r.pick(wanted.length ? wanted : cands));
  }

  /** Offer the player a spot in party `p` (exposed for tests). */
  sendInvite(p: Party) {
    const l = this.leaderAgent(p);
    if (!l || this.playerParty) return;
    const role = p.need && this.fills('player', p.need) ? p.need : null;
    this.invite = { party: p, expires: this.g.now + 25, role };
    const line = role ? this.pick(LINES.inviteRole, { p: this.g.p.name, role: ROLE_INFO[role].name }) : this.pick(LINES.invite, { p: this.g.p.name });
    this.partyChat({ ...p, members: [...p.members, 'player'] }, l, line);
    this.g.emit('partyInvite', l.name, p.members.length, role);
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
    this.assignRoles(p);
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

  // ------------------------------------------------------------ Parties 5.0: the player's group call
  /** Can the player post a call now? Returns why not, or null. */
  lfmBlock(): string | null {
    const g = this.g;
    if (g.delve) return 'Your call would not carry from below ground.';
    if (this.lfm) return 'Your group call is still open.';
    if ((this.playerParty?.members.length ?? 1) >= 4) return 'Your party is already full.';
    if (g.now < this.lfmReadyAt) return `You can call again in ${Math.ceil(this.lfmReadyAt - g.now)}s.`;
    return null;
  }

  /** The player asks the realm for partymates (optionally one role). Fitting adventurers whisper back and join. */
  postLfm(role: PartyRole | null = null): boolean {
    const g = this.g;
    const why = this.lfmBlock();
    if (why) {
      g.toast(why, '#cccccc');
      return false;
    }
    const now = g.now;
    this.lfm = { role, at: now, until: now + LFM_TUNE.open, coming: [], answered: new Set(), scanAt: now + this.r.range(1.5, 3), joined: 0, declined: false };
    this.lfmReadyAt = now + LFM_TUNE.cooldown;
    const zone = ZONES[g.world.zoneAt(g.p.x, g.p.y)]?.name ?? 'the wilds';
    const lvl = g.level('combat');
    const text = role ? `LFM: a ${ROLE_INFO[role].name} for ${zone}, level ${lvl}. /w me!` : `LFG: anyone up for ${zone}? Level ${lvl}, all welcome.`;
    g.say(g.p.name, text, 'me');
    g.emit('lfmPosted', role);
    g.emit('party');
    return true;
  }

  cancelLfm() {
    if (!this.lfm) return;
    this.lfm = null;
    this.g.emit('party');
  }

  /** Would this adventurer answer the player's call (ignoring who already answered)? */
  lfmFits(a: AgentState, role: PartyRole | null): boolean {
    const g = this.g;
    if (!a.online || a.hp <= 0 || this.byMember.has(a.id) || !FIGHTERS.has(a.personality)) return false;
    const k = a.task.kind;
    if (k !== 'fight' && k !== 'idle') return false;
    if (k === 'fight' && HELP_REFS.has(a.task.ref as string)) return false;
    const cl = levelForXp(a.xp.combat);
    if (cl < 4 || Math.abs(cl - g.level('combat')) > LFM_TUNE.levelGap) return false;
    if (affinity(a, 'player') <= RIVAL) return false;
    if (dist(a.x, a.y, g.p.x, g.p.y) > LFM_TUNE.reach) return false;
    return !role || this.fills(a.id, role);
  }

  private tickLfm() {
    const L = this.lfm!;
    const g = this.g;
    const now = g.now;
    for (const c of [...L.coming]) {
      if (now < c.at) continue;
      L.coming.splice(L.coming.indexOf(c), 1);
      const a = this.sim.byId(c.id);
      if (a && a.online && a.hp > 0 && !this.byMember.has(a.id) && this.joinPlayer(a, c.role)) L.joined++;
    }
    if (now > L.until && !L.coming.length) {
      if (!L.joined) g.system('No one answered your group call this time.');
      this.lfm = null;
      g.emit('party');
      return;
    }
    if (now > L.until || now < L.scanAt) return;
    L.scanAt = now + LFM_TUNE.scanEvery;
    const room = 4 - (this.playerParty?.members.length ?? 1) - L.coming.length;
    if (room <= 0 || L.coming.length + L.joined >= LFM_TUNE.maxAnswers) return;
    // answers trickle in rather than arriving all at once
    if (!this.r.chance(0.6)) return;
    const role = L.role ?? (this.playerParty?.need || null);
    let best: AgentState | null = null;
    let bk = Infinity;
    let busyFriend: AgentState | null = null;
    for (const a of this.sim.online()) {
      if (L.answered.has(a.id)) continue;
      if (!L.declined && !busyFriend && this.byMember.has(a.id) && affinity(a, 'player') >= FRIEND) busyFriend = a;
      // an "any" call still prefers whoever fills the party's gap
      if (!this.lfmFits(a, L.role)) continue;
      const key = dist(a.x, a.y, g.p.x, g.p.y) - affinity(a, 'player') * 0.5 - (role && this.fills(a.id, role) ? 20 : 0);
      if (key < bk) {
        bk = key;
        best = a;
      }
    }
    if (busyFriend && this.r.chance(0.5)) {
      L.declined = true;
      L.answered.add(busyFriend.id);
      const who = this.leaderAgent(this.partyOf(busyFriend.id)!);
      this.sim.queueLine(busyFriend.name, this.pick(LINES.lfmFriendNo, { p: g.p.name, who: who && who !== busyFriend ? who.name : 'my group' }), this.r.range(1, 3), 'whisper');
    }
    if (!best) return;
    L.answered.add(best.id);
    const fill = role && this.fills(best.id, role) ? role : null;
    L.coming.push({ id: best.id, at: now + this.r.range(...LFM_TUNE.joinDelay), role: fill });
    // they stop what they were doing and head over (the party's follow logic walks them once they join)
    best.task = { kind: 'fight', until: now + 120 };
    best.lastChat = now;
    const verb = fill === 'mender' ? 'keep you standing' : fill === 'warden' ? 'hold the front' : 'hit things';
    const line = fill ? this.pick(LINES.lfmYes, { p: g.p.name, role: ROLE_INFO[fill].name, verb }) : this.pick(LINES.lfmYesAny, { p: g.p.name });
    this.sim.queueLine(best.name, line, this.r.range(0.8, 2.5), 'whisper');
    g.emit('lfmAnswer', best.id, fill);
  }

  /** An adventurer who answered the player's call joins them (a new player-led group if needed). Exposed for tests. */
  joinPlayer(a: AgentState, role: PartyRole | null = null): Party | null {
    const g = this.g;
    if (this.byMember.has(a.id)) return null;
    let p = this.playerParty;
    if (p && p.members.length >= 4) return null;
    if (this.invite) this.declineInvite(true);
    if (!p) {
      const used = new Set(this.list.map((x) => x.color));
      const color = PARTY_COLORS.find((c) => !used.has(c)) ?? this.r.pick(PARTY_COLORS);
      p = { id: this.nextId++, members: ['player'], color, goal: 'hunt', formedAt: g.now, until: g.now + 300, focus: null, engaged: false, lastChat: -999, roles: new Map(), tauntAt: 0, mendAt: 0, matRollAt: -999, need: null, seekAt: 0, balanced: false };
      this.list.push(p);
      this.byMember.set('player', p);
    }
    p.members.push(a.id);
    this.byMember.set(a.id, p);
    a.task = { kind: 'fight', until: p.until };
    this.sim.bonds?.onPlayerJoined([a]);
    this.sim.bonds?.onParty(this.agentsOf(p));
    this.assignRoles(p);
    const r = p.roles.get(a.id);
    g.toast(`${a.name} joined your party${r ? ` (${ROLE_INFO[r].icon} ${ROLE_INFO[r].name})` : ''}`, PARTY_CHAT_COLOR);
    this.partyChat(p, a, this.pick(LINES.lfmJoin, { p: g.p.name, role: ROLE_INFO[role ?? r ?? 'striker'].name }));
    this.sim.recordDeed?.(a, `answered ${g.p.name}'s group call`);
    g.emit('lfmJoined', a.id, role);
    if (role) g.emit('partyFilled', p.id, a.id, role);
    g.emit('party');
    return p;
  }
}
