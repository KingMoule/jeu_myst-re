import type { RNG } from '../core/rng';
import { dist } from '../core/util';
import { CLOSED_PARTY } from '../data/realmclosed';
import { levelForXp } from '../data/skills';
import { BASE, MAT, type Item } from '../data/items';
import { RECIPES } from '../data/recipes';
import type { SkillId } from '../data/skills';
import { saidPlace } from './chatter';
import { itemPower } from './loot';
import { adjustBond, affinity, RIVAL } from './bonds';
import { isMe, isPlayerRef, refOf } from './actor';
import type { Game, Monster, Ref } from './game';
import type { Runtime, Sim } from './sim';
import { armorReduction, type AgentState } from './state';
import { ZONES } from '../data/monsters';
import { RAISE_REF } from './raising';
import { ROADCAMP_REF } from './roadcamps';
import { PARTY_LINES, REFUSE_REASONS } from '../data/chatbank';
import { mateKillGold, newTally, recapLine, type PartyTally } from './partyshare';
/** Adventurers already helping someone (rescue, aid, escort) finish that before joining a party. */
const HELP_REFS = new Set<string>(['rescue', 'aid', 'escort']);

/**
 * Agent parties (runtime only, never saved). Combat-minded adventurers band together
 * for rifts, tougher hunting grounds and elite hunts; they travel together, share
 * kill XP, split elite gold and talk on a party channel the player can overhear nearby.
 *
 * Party 2.0 core (N1, docs/design/population2.md §7): the player makes and runs their own party too.
 * `inviteAgent`, `askToJoin`, `kick`, `setLeader` and `leave` take refs and answer `{ ok, reason, code }`;
 * an adventurer joins by a real utility (level gap, task, bond, party size, session left) and says why not.
 * Adventurers also invite the player, only when it makes sense (close by, similar level, the player free to
 * fight). The first member leads.
 *
 * Party 2.0 in the field (N3): a party the player leads follows what the player is doing (`leadActivity`: a hunt, a
 * gathering trip, the Rift, the Hollow Stair, a rest in town) and says so; partymates keep a loose formation around
 * the anchor (fixed slots, no random jitter), catch up when the player jumps far in one step (fast travel), come down
 * the Stair as companions (delveallies.ts `alliesJoin`), finish the fight before their session ends (`holdSession`,
 * the hook in sim.ts) and, when they fall, walk back from town and rejoin.
 *
 * Party 2.0 rewards (N4, partyshare.ts): a gold purse among partymates close by, partymates' own gear rolls on the
 * player's kills, and a recap when the player leaves or the party disbands. TODO: the party saved, partymate memory.
 */

export type PartyGoal = 'rift' | 'elite' | 'hunt';
/** What the player leading a party is doing (N3): the party's shared goal follows it. */
export type LeadActivity = 'stair' | 'rift' | 'gather' | 'hunt' | 'town' | 'roam';
/** N3 tuning. */
export const FIELD_TUNE = {
  /** The player counts as at the Rift this close to it. */
  riftNear: 14,
  /** A player jump longer than this in one tick (fast travel) takes the partymates along. */
  jump: 24,
  /** Partymates this close to where the player stood before the jump go with them. */
  jumpTake: 20,
  /** A member whose session ends mid-fight stays this long at most to finish it (seconds). */
  fightHold: 60,
  /** A fallen partymate rejoins once this close to the group again. */
  rejoin: 8,
  /** ...and gives up walking back after this long (seconds). */
  walkBackFor: 300,
};
/** Loose formation around the anchor: one slot per adventurer member (tiles; behind and beside the anchor). */
const SLOTS: [number, number][] = [[-1.6, 1.2], [1.6, 1.2], [0, 2.3], [-2.5, -0.3], [2.5, -0.3]];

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
  /** N3: the player's activity last seen, for a party the player leads. */
  lead?: LeadActivity;
  /** N4: what the party brought the player since they joined (partyshare.ts), for the recap. */
  tally?: PartyTally;
}

export interface PartyInvite {
  /** The group asking; null when a lone adventurer asks the player to team up (the pair forms on accept). */
  party: Party | null;
  /** Who asks (the group's leader, or the lone adventurer). */
  from: string;
  /** What they are out for, in plain words. */
  goal: string;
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
/** Party 2.0: at most this many members, the player included. */
export const PARTY_MAX = 5;
/** Adventurer-only groups grow to this size on their own (the last spot stays open for a player). */
const AGENT_GROUP_MAX = 4;
/** Party 2.0 tuning (N1). */
export const PARTY_TUNE = {
  /** The player reaches adventurers this close; friends and guildmates answer from a little further. */
  reach: 26,
  friendReach: 40,
  /** Level gap an adventurer accepts either way (combat levels). */
  levelGap: 8,
  /** Someone who said no is not asked again this soon (seconds). */
  askCooldown: 90,
  /** An adventurer's invite to the player stays open this long (seconds). */
  inviteFor: 30,
  /** After the player turns an invite down (or lets it lapse), that adventurer waits this long to ask again. */
  snubFor: 600,
  /** Adventurers invite the player from this close (24 tiles when the player fills the role a group lacks). */
  inviteRange: 16,
  /** A lone adventurer asks the player to team up only with this much of their session left (seconds). */
  soloSessionLeft: 600,
  /** A member says they must go this long before their session ends. */
  leaveWarn: 45,
  /** A join is accepted at this utility or more. */
  accept: 0.5,
};

/** What a party call answers: `ok`, a plain-words `reason` (for a toast) and a `code`. */
export type PartyCode =
  | 'ok' | 'none' | 'self' | 'offline' | 'below' | 'inParty' | 'member' | 'notLeader' | 'notMember' | 'full'
  | 'far' | 'level' | 'rift' | 'busy' | 'rival' | 'leaving' | 'hurt' | 'crowd' | 'mood' | 'asked';
export interface PartyResult {
  ok: boolean;
  reason: string;
  code: PartyCode;
}
/** How a member left (the `partyLeft` event). */
export type PartyLeaveHow = 'left' | 'kicked' | 'logoff' | 'down' | 'task';
/** A row of the party frame (see `Parties.view`). */
export interface PartyMemberView {
  ref: Ref;
  name: string;
  hp: number;
  maxHp: number;
  role: PartyRole | null;
  leader: boolean;
  /** This row is the viewer. */
  you: boolean;
  /** Within sharing range of the viewer (kill XP, rolls). */
  near: boolean;
  /** Said they must go soon (their session is ending). */
  leaving: boolean;
  /** Fell and is walking back to the group (N3). */
  back?: boolean;
}
export interface PartyView {
  id: number;
  color: string;
  /** What the party is out for, in plain words. */
  goal: string;
  leader: Ref;
  youLead: boolean;
  size: number;
  max: number;
  members: PartyMemberView[];
}

/** What an adventurer is busy with, for the plain-words reasons ("Bren is busy gathering."). */
const DOING: Record<string, string> = {
  gather: 'gathering', trap: 'checking snares', farm: 'tending a plot', craft: 'crafting', trade: 'trading',
  return: 'heading back to town', fight: 'helping someone', idle: 'keeping a camp', rift: 'in the Rift',
};
/**
 * In-character answers to the player's invites and asks (whispers said on the real event), from the narrative bank
 * (data/chatbank.ts). Refusals without a bank reason of their own (a grudge, a mood, a crowd, low health) use the
 * bank's plain refusals that name no other reason, so no line ever claims a cause that is not the real one.
 */
const PLAIN_NO = PARTY_LINES.refuse.filter((t) => !/middle of|out of time/.test(t));
const NO_LINES: Record<string, string[]> = {
  inParty: REFUSE_REASONS.party,
  full: REFUSE_REASONS.party,
  far: REFUSE_REASONS.far,
  rift: REFUSE_REASONS.busy,
  busy: REFUSE_REASONS.busy,
  level: REFUSE_REASONS.role,
  leaving: REFUSE_REASONS.tired,
  asked: PLAIN_NO,
  rival: PLAIN_NO,
  hurt: PLAIN_NO,
  crowd: PLAIN_NO,
  mood: PLAIN_NO,
};

export const LINES = {
  formed: ['{goal}. Anybody who needs a bush, go now.', 'So. {goal}. Any questions? No? Good.', '{goal}, and nobody dies. I will keep saying it.', 'We are off: {goal}. Keep the talk down, keep the shields up.', 'Names later. {goal} first.', '{goal}. If I shout, it means run. Which way will be clear.', 'Look at us. Like a real plan. {goal}!', 'Ready as we will ever be. {goal}.', 'Group up, heading to {goal}.', 'Party formed. {goal}, let\'s go.', 'Welcome aboard! Target: {goal}.', 'Full squad-ish. Off to {goal}.', '{goal} it is. Stay where I can see you.', 'All here? {goal}, then. Mind each other.', 'Right, {goal}. Nobody runs ahead. You know who you are.', '{goal}, and home in one piece. That is the whole plan.', 'Boots, food, blades. {goal}, everyone.', 'Off we go: {goal}. If we get lost, we meant to.', 'Good crew, this. {goal}!', '{goal}. I will go first. Someone go second.'],
  elite: ['Pulling {mob}! Focus it!', 'Engaging {mob}, stay close.', '{mob} spotted. Everyone on it!', 'On {mob} now, heals ready.', 'There it is. {mob}. Everybody breathe, then everybody hit.', '{mob} it is. Nobody be a hero, everybody be loud.', 'We came for {mob}, and there is {mob}. On it!', 'Weapons out. {mob} has seen us.', '{mob}! On my mark. Oh, never mind, go!', 'That is {mob}. It looked smaller from over there.', 'Together now, on {mob}!'],
  down: ['{name} is down! ({mob})', 'Lost {name} to {mob}...', 'Rip {name}. {mob} hits hard.', '{mob} put {name} on the ground. Close up!', '{name} is out, thanks to {mob}. Eyes open, all of you.', 'There goes {name}. One point to {mob}.', 'We lost {name}! Swing now, mourn later.', '{name} fell to {mob}. We will tell it kindly.', 'Ouch. That was {name}, and that was {mob}.'],
  split: ['{mob} down! Splitting {gold}g, {each}g each.', 'Gold from {mob} split {n} ways: {each}g each.', 'GG on {mob}. {each}g each, sent.', '{gold}g off {mob}. {each}g to each of you, and count it.', '{each}g a head from {mob}. It adds up.', '{n} purses, {each}g in each. Thank you, {mob}.', '{mob} was carrying {gold}g. That is {each}g each now.', 'Shares! {each}g each off {mob}, no arguing.', 'Fair is fair: {gold}g between {n}, {each}g apiece.'],
  disband: ['Good run, disbanding. o/', 'That\'s it for me, party over. ty all', 'Disbanding, gg everyone.', 'Calling it here. gg', 'That will do. Home, everyone, by the short road.', 'We part here. Same again some day.', 'Everyone still has their boots? Then it was a good one. Party over.', 'I am sending you all home. Go and eat.', 'And that is us done. Thank you, all of you.', 'Nobody lost, nobody lost for long. Party is over.', 'Time to go our own ways. Mind the road back.', 'My legs say we are finished. Off you go, all.', 'Good company, that. Until the next one.', 'Party is done. If you find my spoon, keep it.', 'That is where we stop. You were a good bunch.', 'Breaking up here. Whoever walks to town, walk together.'],
  logoff: ['{name} logged off.', '{name} had to go.', 'That was {name} leaving us.', '{name} is away home.', '{name} has to go. We carry on.', 'Wave to {name}, all. One less.', 'We are down one: {name} had to leave.', '{name} is done for now.'],
  invite: ['{p}, want to join us?', 'hey {p}, we have room. join?', '{p} inv? we are hunting nearby', '{p}, there is room next to me. Coming?', 'We could use another pair of hands, {p}. Yours will do.', '{p}! Hunt with us a while?', 'You are alone and we are not, {p}. Easily mended.', 'Spare place here, {p}, and we do not bite.', '{p}, walk with us? Fair shares, bad jokes.'],
  recruit: ['{name}, hop in, we have a spot.', 'Picked up {name}. Welcome!', '+1: {name} is with us now.', 'o/ {name}, stick close.', 'That is {name} with us. Shuffle up, everybody.', '{name} said yes. Be nice, at least at first.', 'Everyone, {name}. {name}, everyone.', 'We have {name} now. Things are looking up.', 'Good, {name} is coming too.', 'Make room, {name} is in.'],
  rollWin: ['Rolled {n} for [{item}] — mine!', '{n}! [{item}] is coming with me.', 'Ha, {n}. Sorry all, [{item}] is mine.', '[{item}] for me with a {n}. Thanks, team!', '{n}. That will do nicely. [{item}], come here.', '[{item}] is mine with a {n}. I will buy the next round.', 'A {n}! I never win anything. [{item}]!', '{n} and I am not sorry. [{item}] goes in my bag.', 'Would you look at that, {n}. [{item}], thank you kindly.', 'That is a {n}, and that is my [{item}].', '[{item}]! {n}! Today I am the lucky one.', 'Read it and weep: {n}. I will look after [{item}].', 'I only wanted to roll. {n}. Well, [{item}] it is.', '{n} takes it. [{item}] rides home with me.'],
  rollGrace: ['gz {w}, it suits you.', 'Fair roll. Enjoy it, {w}.', 'gz! next one is mine though.', 'Well earned, {w}.', 'It went to the right hands, {w}.', 'No complaints from me. Wear it well, {w}.', 'You had the luck, {w}, I had the view.', 'Good for you, {w}. I mean it, mostly.', '{w}, if it does not fit you, I am right here.', 'That is how it falls. Yours, {w}.', 'Lucky hands, {w}. Lend them to me next time.', 'Nice one, {w}. You did hit the thing more than I did.'],
  rollGrumble: ['{n}... again. Of course.', 'Rigged. I needed that one.', 'Sure, {w}. Take it. Again.', 'Three runs and not a single win. Ugh.', 'I am going to have a word with those dice.', 'And {w} takes it. I am happy. This is my happy face.', 'I carried the bags. The bags! And {w} wins.', 'Fine, {w}. Fine. I said it is fine.', '{n}. A {n}. My boots could roll better.', '{n}. I will just stand here and hold nothing.', 'Next time I bring my own dice, {w}.', 'One day it will be me. It is not today. {n}.'],
  welcome: ['welcome {p}!', 'o/ {p}, stick close', 'nice, {p} joined', 'good, {p} is with us', 'room for one more, and it is {p}', '{p}! now we are a proper group', 'glad you came, {p}. mind the gap', 'there you are, {p}. right, off we go'],
  matWin: ['Rolled {n} for {q}[{item}]. Into my bag it goes.', '{n} on {q}[{item}]! Mine.', '{q}[{item}] with a {n}. I\'ll put it to use.', '{n}! {q}[{item}] for me, and I even know what for.', '{q}[{item}], won fair with a {n}.', 'That is {n} for {q}[{item}]. My bench will be pleased.', '{n}. {q}[{item}] comes home with me.', 'I rolled {n}. Hand over the {q}[{item}], gently.'],
  roles: ['{w} stands in front, {m} stands behind {w}, everybody else stands somewhere useful.', 'If {w} goes down, look to {m}. If {m} goes down, look for the door.', '{w} takes the hits, {m} takes the blame. The rest of you, blades.', 'Listen to {w}. Thank {m}. Hit things. That is all of it.', '{m}, watch {w}. {w}, watch the teeth. Go.', '{w} holds them, {m} keeps us standing, the rest of us hit hard.', 'Roles: {w} up front, {m} on mending. Let\'s go.', '{w}, you tank. {m}, keep us alive. Everyone else, swing.'],
  rolesNoMend: ['{w} in front. Nobody here can mend you, so do not need mending.', 'No mender. {w} first, food in every pocket, and be quick.', '{w} goes first. The rest of us go carefully.', '{w} holds them, everyone else hits hard.', '{w} up front, rest of us on damage.', '{w}, you take the hits. We\'ll do the rest.'],
  lfm: ['Has anybody seen a {role}? Any {role}? {target}, /w {name}.', '{target}, and not a {role} among us. We noticed late.', 'Wanted: one {role}, own teeth, for {target}. /w {name}.', 'Food, boots, brave faces and no {role}. {target}. Help.', 'If you are a {role} and you are bored: {target}.', 'We could try {target} without a {role}. We could also not.', '{name} here. {target}. A {role} would make us all feel better.', 'A {role} eats free tonight. {target} first.', 'Room for a {role}. We leave for {target} as soon as somebody says yes.', 'Is it too much to ask? One {role}. {target}. /w {name}.', 'LFM: a {role} for the {target} hunt. Anyone?', 'Looking for a {role} for {target}, we have a spot.', 'Need a {role}! Heading for {target}, /w {name}.', '{role} wanted for {target}. Friendly group, fair rolls.', 'We are one {role} short for {target}. Any takers?', 'Going to {target} without a {role} was my idea. Fix it, somebody?', 'A {role} for {target}? We share fair and we share food.', 'Is there a {role} with a free hour? {target}, good company.', '{target} needs a {role}. So do we.', 'Plenty of opinions, no {role}. {target}. /w {name}.', 'Open spot: {role}, {target}. Bring your own boots.', 'Calling any {role}: {target}. Ask for {name}.'],
  filled: ['Found our {role}: {name}. Welcome!', 'Finally, a {role}! Glad to have you, {name}.', '{name} is our {role} now. We\'re complete.', '{name} will do it. {role} found, stop shouting.', 'A {role} at last, and it is {name}. We can go.', '{name}! Our {role}! I take back what I said about luck.', 'That is our {role}: {name}. Nobody frighten them.', 'We have {name} for a {role}. Boots on.'],
  inviteRole: ['{p}, we need a {role} and you look the part. Join us?', 'hey {p}, short a {role}. want in?', '{p}! You\'d make a fine {role}. We have a spot.', '{p}, are you a {role}? You are now, if you come.', 'We are one {role} short, {p}, and here you are.', '{p}, a {role} would make all the difference. Would you?', 'Say yes, {p}. We have looked for a {role} everywhere else.', 'No {role} with us, {p}. Care to mend that?'],
  balancedKill: ['Textbook. That\'s how a full group takes {mob}.', '{mob} down. Wall, mender, blades: it works.', 'Clean kill on {mob}. Good roles, everyone.', 'That is {mob} done, and nobody even shouted.', 'Everyone did their own job and {mob} fell over. Remarkable.', '{mob} is down. Write that one down, that was how you do it.', 'See what happens when people stand where I said? {mob} is down.', '{mob} never knew which of us to hate. Good.'],
  taunt: ['Over here, {mob}!', 'Eyes on me, {mob}!', 'I\'ve got {mob}, back off it.', '{mob}! Your boots are ugly! Yes, you!', 'Me, {mob}! Not them! Me!', 'Come here, {mob}, I am the one you want!', 'Leave the soft ones, {mob}. Try me.', '{mob}, look at me. That is it. Good beast.', 'Right here, {mob}. Right here in front of you.'],
  // N3: the shared goal follows the player's lead
  leadGather: ['I will keep watch while you gather, {p}.', 'Go on, {p}, we have your back.', 'Gathering? Fine, I will guard.', 'Take what you need, {p}. I have my eyes open.', 'You pick, I poke things that come near. Deal, {p}.', 'No hurry, {p}. Nothing gets past me. Hardly anything.', 'Fill your bag, {p}, we will stand about looking dangerous.', 'I will just lean here and look fierce, {p}.'],
  leadHunt: ['On it, {p}!', 'Right behind you, {p}.', 'Let\'s get them.', '{p} has seen something. Come on!', 'That one? All right, {p}. That one.', 'You start it, {p}, we finish it.', 'With you, {p}!', 'Lead on, {p}, my hands are itching.', 'After {p}, everyone!'],
  leadRift: ['The Rift it is. Stay together!', 'Into the Rift with {p}!', 'Rift time. Watch the edges.', 'Everyone behind {p}. And everyone awake.', 'A Rift. My mother would not like this. Go, {p}.', 'Close together now, that Rift does not play nice.', '{p} says Rift, so Rift. Eat something first.', 'Hold hands if you must. In we go, {p}.'],
  leadTown: ['Back to town. Good time to restock.', 'A breather in town, then.', 'Town stop. I\'ll wait for you, {p}.', 'Town! I can smell the bread already.', 'Good. My bag is full and my feet hurt. Lead on, {p}.', 'Walls for a while. I will not say no.', 'Do what you must in town, {p}, we will be near.', 'Town it is. Somebody remind me why we came.'],
  walkBack: ['I fell. Walking back to you, {p}.', 'Down, but not out. Coming back, {p}.', 'Respawned. On my way back, wait for me.', 'Do not start anything without me, {p}. I am walking.', 'That was me on the ground. I am up. I am coming, {p}.', 'Long walk. My own fault. On my way, {p}.', 'I am back on my feet, {p}, and a fair way behind you.', 'Hold that spot, {p}. The dead are returning.'],
  back: ['Back with you, {p}.', 'Made it back. Where were we?', 'Caught up. Let\'s go again.', 'Here again, {p}. Did I miss much?', 'Never mind the mud, {p}, I am back.', 'I ran most of it. Some of it. Ready, {p}.', 'There you all are. Right. Again.', 'Good as new, {p}. Nearly.'],
  jumped: ['Coming, {p}, right on your heels.', 'Coming along, {p}!', 'Wait up, {p}, I\'m with you.', 'Where you go, I go, {p}.', 'Oh, we are moving. Coming, {p}!', 'A little warning next time, {p}!', 'Still with you, {p}.', 'Not so fast, {p}. Well, all right, that fast.'],
  holdFight: ['One more fight and I am out.', 'Let me finish this one first.', 'Finishing this fight, then I have to go.', 'A moment. I do not leave a fight in the middle.', 'This one first. Then home.', 'Let me put this one down and I am off.', 'I have to go. After this. Not during this.', 'Nearly done here, then my bed.'],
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
  /** Realm-wide cooldown on parties picking a new elite to hunt. */
  private nextEliteAt = 0;
  /** Party 2.0: who said no, and until when they are not asked again (agent id, or `p<partyId>` for asks). */
  private saidNo = new Map<string, number>();
  /** Adventurers the player turned down: they wait before inviting again. */
  private snubbed = new Map<string, number>();
  /** Members who announced their session is ending. */
  private warned = new Set<string>();
  /** N3: fallen partymates of the player walking back (id -> when they fell). */
  private fallen = new Map<string, number>();
  /** N3: a member whose session ended mid-fight stays until this time at most. */
  private holdBy = new Map<string, number>();
  /** N3: where the player stood last tick (fast travel follow) and whether they were below or dead since. */
  private lastPx = NaN;
  private lastPy = NaN;
  private lastDelve = false;
  private playerFell = false;

  constructor(
    private g: Game,
    private sim: Sim,
    private r: RNG,
  ) {
    g.on('death', () => {
      this.playerFell = true;
      const p = this.partyOf(refOf(g));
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
    return this.partyOf(refOf(this.g));
  }

  private agentsOf(p: Party): AgentState[] {
    const out: AgentState[] = [];
    for (const id of p.members) {
      if (isPlayerRef(id)) continue;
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
    const me = refOf(this.g);
    if (p.members.includes(me)) return { x: this.g.p.x, y: this.g.p.y, ref: me };
    const l = this.leaderAgent(p);
    return l ? { x: l.x, y: l.y, ref: l.id } : null;
  }
  nameOf(ref: Ref) {
    return isMe(this.g, ref) ? this.g.p.name : this.sim.byId(ref)?.name ?? '?';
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
    return !isMe(this.g, ref) || !this.g.delve;
  }

  /** How well `ref` would guard and mend (the role scores). */
  roleScores(ref: Ref): { ref: Ref; guard: number; mend: number; sword: boolean } {
    let armor = 0, maxHp = 0, weapon = 'sword', brew = 0;
    if (isMe(this.g, ref)) {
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
    const me = refOf(this.g);
    if (p.members.includes(me) && before.get(me) !== roles.get(me)) {
      const r = ROLE_INFO[roles.get(me)!];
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
    if (isMe(this.g, ref)) return this.g.delve || this.g.p.hp <= 0 ? null : this.g.p;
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
      if (w && wp && !(isMe(this.g, w) && this.g.world.safeAt(wp.x, wp.y))) {
        for (const m of this.g.monsters) {
          if (m.dead || m.boss || !m.target || m.target === w || !p.members.includes(m.target)) continue;
          if (dist(m.x, m.y, wp.x, wp.y) > ROLE_TUNE.tauntRange || !this.r.chance(ROLE_TUNE.tauntChance)) continue;
          m.target = w;
          if (isMe(this.g, w)) this.g.floatSeen(m.x, m.y - 1, '!', ROLE_INFO.warden.color, false, true);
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
        const max = isMe(this.g, ref) ? this.g.stats.maxHp : this.sim.stats(this.sim.byId(ref)!).maxHp;
        const cur = isMe(this.g, ref) ? this.g.p.hp : this.sim.byId(ref)!.hp;
        const pct = cur / max;
        if (pct < 0.85 && (!best || pct < best.pct)) best = { ref, pct, max };
      }
      if (!best) return;
      const n = Math.max(1, Math.round(best.max * ROLE_TUNE.mendPct));
      if (isMe(this.g, best.ref)) this.g.healPlayer(n);
      else {
        const a = this.sim.byId(best.ref)!;
        a.hp = Math.min(best.max, a.hp + n);
        if (p.members.includes(refOf(this.g)) || dist(a.x, a.y, this.g.p.x, this.g.p.y) < HEAR_RANGE) this.g.floatSeen(a.x, a.y - 1, `+${n}`, ROLE_INFO.mender.color, false, true);
      }
    }
  }

  private announceRoles(p: Party) {
    const w = this.memberWith(p, 'warden');
    const m = this.memberWith(p, 'mender');
    if (!w) return;
    const vars = { w: isMe(this.g, w) ? this.g.p.name : this.nameOf(w), m: m ? this.nameOf(m) : '' };
    this.partyChat(p, this.leaderAgent(p), this.pick(m ? LINES.roles : LINES.rolesNoMend, vars, true));
  }

  /** `spare`: said every few minutes by one company or another, so in words that have rested or not at all (''). */
  private pick(lines: string[], vars: Record<string, string | number>, spare = false) {
    this.r.pick(lines);
    // ("The Greenwood" inside a line; the words are the chat's, the sim's own draw stays: chatter.ts)
    let t = this.sim.chatter.own(lines, spare);
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(k === 'target' || k === 'goal' ? saidPlace(String(v)) : String(v));
    return t;
  }

  /** Party chat: only heard by the player when in the party or nearby. */
  private partyChat(p: Party, from: AgentState | null, text: string, minor = false) {
    if (!from || this.sim.isQuiet) return;
    if (minor && this.g.now - p.lastChat < 25) return;
    p.lastChat = this.g.now;
    const mine = p.members.includes(refOf(this.g));
    if (!mine && dist(from.x, from.y, this.g.p.x, this.g.p.y) > HEAR_RANGE) return;
    from.lastChat = this.g.now;
    if (text) this.g.say(from.name, text, 'party', p.color);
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
    if (isMe(this.g, anchor.ref) && this.g.delve) return 0; // the player's position is on the Stair's floor: nothing to walk to up here
    if (dist(a.x, a.y, anchor.x, anchor.y) > FOLLOW_DIST) {
      this.follow(a, rt, anchor);
      return 1;
    }
    return 2;
  }

  /** The monster the party is fighting right now (elite focus, the anchor's target). */
  private focusOf(p: Party, self: AgentState): Monster | null {
    if (p.focus && !p.focus.dead) return p.focus;
    if (p.members.includes(refOf(this.g))) {
      const act = this.g.action;
      if (act && act.type === 'attack' && !act.monster.dead && dist(act.monster.x, act.monster.y, self.x, self.y) < SHARE_RANGE) return act.monster;
      for (const m of this.g.monsters) if (!m.dead && isMe(this.g, m.target) && dist(m.x, m.y, self.x, self.y) < SHARE_RANGE) return m;
    }
    for (const id of p.members) {
      if (id === self.id || isPlayerRef(id)) continue;
      const t = this.sim.rt.get(id)?.target;
      if (t && !t.dead && dist(t.x, t.y, self.x, self.y) < 10) return t;
    }
    return null;
  }

  private follow(a: AgentState, rt: Runtime, anchor: { x: number; y: number }) {
    const now = this.g.now;
    if (rt.path.length) {
      if ((this.followAt.get(a.id) ?? 0) > now) return;
      // a long walk (back from town) keeps its path while it still ends near the anchor: no A* every second
      const end = rt.path[rt.path.length - 1];
      if (dist(end[0] + 0.5, end[1] + 0.5, anchor.x, anchor.y) < FOLLOW_DIST) return;
    }
    this.followAt.set(a.id, now + 1.2);
    const [tx, ty] = this.slotOf(a, anchor);
    if (!this.sim.walk(a, tx, ty)) this.sim.walk(a, Math.floor(anchor.x), Math.floor(anchor.y));
  }

  /** The tile of `a`'s formation slot around the anchor (N3: a loose formation, one slot per member). */
  slotOf(a: AgentState, anchor: { x: number; y: number }): [number, number] {
    const p = this.byMember.get(a.id);
    let i = 0;
    if (p) for (const id of p.members) {
      if (id === a.id) break;
      if (!isPlayerRef(id)) i++;
    }
    const [dx, dy] = SLOTS[i % SLOTS.length];
    const tx = Math.floor(anchor.x + dx);
    const ty = Math.floor(anchor.y + dy);
    return this.g.world.walkable(tx, ty) ? [tx, ty] : [Math.floor(anchor.x), Math.floor(anchor.y)];
  }

  // ------------------------------------------------------------ N3: the leader's activity, fast travel, sessions
  /** What the player is doing, for a party they lead (the shared goal follows it). */
  leadActivity(): LeadActivity {
    const g = this.g;
    if (g.delve) return 'stair';
    const R = g.s.rift;
    if (R.active && dist(g.p.x, g.p.y, R.x, R.y) < FIELD_TUNE.riftNear) return 'rift';
    const act = g.action;
    if (act?.type === 'gather') return 'gather';
    if (act?.type === 'attack') return 'hunt';
    if (g.world.safeAt(g.p.x, g.p.y)) return 'town';
    return 'roam';
  }

  /** A player-led party takes up the player's activity: the Rift together, a word when the plan changes. */
  private followLead(p: Party) {
    const act = this.leadActivity();
    const prev = p.lead;
    p.lead = act;
    if (act === 'rift') p.goal = 'rift';
    else if (p.goal === 'rift') p.goal = 'hunt';
    if (prev === undefined || prev === act || act === 'roam' || act === 'stair') return;
    const lines = act === 'gather' ? LINES.leadGather : act === 'hunt' ? LINES.leadHunt : act === 'rift' ? LINES.leadRift : LINES.leadTown;
    const near = this.agentsOf(p).find((a) => !this.fallen.has(a.id) && dist(a.x, a.y, this.g.p.x, this.g.p.y) < SHARE_RANGE);
    if (near) this.partyChat(p, near, this.pick(lines, { p: this.g.p.name }), true);
    this.g.emit('party');
  }

  /** The player jumped far in one step (fast travel): partymates who were with them come along. */
  private jumpFollow() {
    const g = this.g;
    const px = g.p.x;
    const py = g.p.y;
    const ox = this.lastPx;
    const oy = this.lastPy;
    const delve = !!g.delve;
    const fell = this.playerFell;
    this.lastPx = px;
    this.lastPy = py;
    this.playerFell = false;
    const wasDelve = this.lastDelve;
    this.lastDelve = delve;
    const p = this.playerParty;
    if (!p || delve || wasDelve || fell || Number.isNaN(ox) || dist(px, py, ox, oy) < FIELD_TUNE.jump) return;
    let first: AgentState | null = null;
    for (const a of this.agentsOf(p)) {
      if (!a.online || this.fallen.has(a.id) || dist(a.x, a.y, ox, oy) > FIELD_TUNE.jumpTake) continue;
      const [tx, ty] = this.slotOf(a, g.p);
      a.x = tx + 0.5;
      a.y = ty + 0.5;
      const rt = this.sim.rt.get(a.id);
      if (rt) {
        rt.path = [];
        rt.target = null;
      }
      for (const m of g.monsters) if (m.target === a.id) m.target = null;
      first ??= a;
    }
    if (first) this.partyChat(p, first, this.pick(LINES.jumped, { p: g.p.name }), true);
  }

  /**
   * Session hook (sim.ts, when `a`'s session would end): a party member in the middle of a fight stays to finish it,
   * for `FIELD_TUNE.fightHold` seconds at most, and says so. True: keep them online a little longer.
   */
  holdSession(a: AgentState): boolean {
    const p = this.byMember.get(a.id);
    if (!p || this.below(a.id)) return false;
    const now = this.g.now;
    let by = this.holdBy.get(a.id);
    if (by === undefined) {
      by = now + FIELD_TUNE.fightHold;
      this.holdBy.set(a.id, by);
    }
    if (now >= by) return false;
    const t = this.sim.rt.get(a.id)?.target;
    let fighting = !!t && !t.dead && dist(t.x, t.y, a.x, a.y) < SHARE_RANGE;
    if (!fighting) for (const m of this.g.monsters) if (!m.dead && m.target === a.id) { fighting = true; break; }
    if (!fighting) return false;
    if (!this.warned.has(a.id)) {
      this.warned.add(a.id);
      this.partyChat(p, a, this.pick(LINES.holdFight, {}));
      if (p.members.includes(refOf(this.g))) this.g.emit('party');
    }
    return true;
  }

  /** The member is walking back to the group after a fall (N3). */
  isWalkingBack(ref: Ref): boolean {
    return this.fallen.has(ref);
  }

  // ------------------------------------------------------------ lifecycle
  update(dt: number) {
    const g = this.g;
    const now = g.now;
    this.jumpFollow();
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
    const inv = this.invite;
    if (inv && (now > inv.expires || (inv.party ? !this.list.includes(inv.party) : !this.sim.byId(inv.from)?.online || this.byMember.has(inv.from)))) this.declineInvite(true);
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
      if (isPlayerRef(id)) continue;
      const a = this.sim.byId(id);
      if (!a || !a.online) {
        this.removeMember(p, id, 'logoff');
        const l = this.leaderAgent(p);
        if (a && l) this.partyChat(p, l, this.pick(LINES.logoff, { name: a.name }));
        continue;
      }
      // below the Hollow Stair with the player (as a companion, delveallies.ts), a partymate stays one
      if (this.below(id)) continue;
      // a fallen partymate walking back rejoins near the group, or gives up after a while
      const fell = this.fallen.get(id);
      if (fell !== undefined) {
        const anc = this.anchorOf(p);
        if (anc && dist(a.x, a.y, anc.x, anc.y) < FIELD_TUNE.rejoin) {
          this.fallen.delete(id);
          this.partySay(p, a, LINES.back, { p: this.g.p.name });
          this.g.emit('party');
        } else if (now - fell > FIELD_TUNE.walkBackFor) {
          this.removeMember(p, id, 'down');
          continue;
        }
      }
      // Party 2.0: a member whose session is ending says so before going (a session hook in sim.ts, `holdSession`,
      // lets them finish the fight first)
      if (a.toggleAt - now < PARTY_TUNE.leaveWarn && !this.warned.has(id)) {
        this.warned.add(id);
        this.partySay(p, a, PARTY_LINES.leaveSoon, this.slots(p, id));
        if (p.members.includes(refOf(this.g))) this.g.emit('party');
      }
      const k = a.task.kind;
      if (k !== 'fight' && k !== 'rift') {
        // ...and someone peeling off says a parting word
        this.partySay(p, a, PARTY_LINES.thanks, this.slots(p, id));
        this.removeMember(p, id, 'task');
      }
    }
    if (!this.list.includes(p)) return;
    const hasPlayer = p.members.includes(refOf(this.g));
    const led = isMe(this.g, p.members[0]);
    if (p.members.length < 2 || (!hasPlayer && now > p.until)) return this.disband(p, true);
    if (hasPlayer) p.until = Math.max(p.until, now + 60);
    if (led) this.followLead(p);
    // keep everyone on the same plan
    const R = this.g.s.rift;
    const kind = p.goal === 'rift' && R.active ? 'rift' : 'fight';
    if (p.goal === 'rift' && !R.active) p.goal = 'hunt';
    for (const a of this.agentsOf(p)) {
      if (this.below(a.id)) continue;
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
    } else if (!led && p.goal !== 'rift' && this.r.chance(dt / 20)) this.seekElite(p);
    // small groups pick up a nearby free fighter now and then (pairs keep looking for a third); a party the
    // player leads takes only whom the player invites
    if (!led && p.members.length < AGENT_GROUP_MAX && this.r.chance(dt / (p.members.length < 3 ? 25 : 70))) this.recruit(p);
  }

  /** Free fighters near the leader who could join, best candidates first (guildmates, friends, close by). */
  private candidates(leader: AgentState): AgentState[] {
    const cl = levelForXp(leader.xp.combat);
    const near = this.sim.live().filter(
      (a) =>
        a !== leader &&
        !this.byMember.has(a.id) &&
        FIGHTERS.has(a.personality) &&
        a.hp > 0 &&
        levelForXp(a.xp.combat) >= 4 &&
        (a.task.kind === 'fight' || a.task.kind === 'rift' || a.task.kind === 'idle') &&
        // someone already helping (rescue, aid, escort) finishes that first; campers stay by their fire for the night
        !(a.task.kind === 'fight' && HELP_REFS.has(a.task.ref as string)) &&
        a.task.ref !== ROADCAMP_REF &&
        a.task.ref !== RAISE_REF &&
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
    const ask = this.pick(LINES.lfm, { role: ROLE_INFO[need].name, target: this.targetLabel(p, l), name: l.name }, true);
    if (ask) this.g.say(l.name, ask, 'world');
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
    const on = this.sim.live();
    if (this.list.length >= Math.max(1, Math.floor(on.length / 7))) return;
    const leaders = on.filter(
      // (not someone keeping a roadside camp: they stay by their fire)
      (a) => !this.byMember.has(a.id) && FIGHTERS.has(a.personality) && levelForXp(a.xp.combat) >= 4 && a.hp > 0 && (a.task.kind === 'fight' || a.task.kind === 'rift') && a.task.ref !== ROADCAMP_REF,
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
    this.partyChat(p, leader, this.pick(LINES.formed, { goal: label }, true));
    this.assignRoles(p);
    // groups of three or more call out who does what
    if (p.members.length >= 3) this.announceRoles(p);
    return p;
  }

  /** Take `ref` out of `p`; with `how`, the player's party hears of it (events) and a new leader is named. */
  private removeMember(p: Party, ref: Ref, how?: PartyLeaveHow) {
    const i = p.members.indexOf(ref);
    if (i < 0) return;
    const withPlayer = p.members.includes(refOf(this.g));
    p.members.splice(i, 1);
    this.byMember.delete(ref);
    this.warned.delete(ref);
    this.fallen.delete(ref);
    this.holdBy.delete(ref);
    if (!isPlayerRef(ref)) this.followAt.delete(ref);
    p.roles.delete(ref);
    if (isMe(this.g, ref) && p.tally) this.recap(p);
    if (p.members.length >= 2 && this.list.includes(p)) this.assignRoles(p);
    if (!how || !withPlayer) return;
    this.g.emit('partyLeft', { partyId: p.id, ref, name: this.nameOf(ref), how });
    if (i === 0 && p.members.length >= 2 && this.list.includes(p)) this.leaderChanged(p);
    this.g.emit('party');
  }

  /** N4: the player is out of `p`: sum up what the party brought them. */
  private recap(p: Party) {
    const t = p.tally!;
    p.tally = undefined;
    const line = recapLine(this.g, t);
    if (!line) return;
    this.g.system(line, PARTY_CHAT_COLOR);
    this.g.emit('partyRecap', t, line);
  }

  disband(p: Party, announce = false) {
    if (!this.list.includes(p)) return;
    if (announce && p.members.length) {
      const l = this.leaderAgent(p);
      if (l) this.partyChat(p, l, this.pick(LINES.disband, {}));
    }
    const hadPlayer = p.members.includes(refOf(this.g));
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
    if (p.tally) {
      p.tally.kills++;
      const k = isPlayerRef(killer) ? null : this.sim.byId(killer);
      if (k) mateKillGold(this.g, k, m);
    }
    const kpos = this.g.posOf(killer) ?? { x: m.x, y: m.y };
    const playerCredited = isMe(this.g, killer) || (m.contrib.get(refOf(this.g)) ?? 0) > m.maxHp * 0.3;
    const share = Math.max(1, Math.round(m.xp * XP_SHARE));
    for (const id of p.members) {
      if (id === killer) continue;
      if (isMe(this.g, id)) {
        if (!playerCredited && dist(this.g.p.x, this.g.p.y, kpos.x, kpos.y) < SHARE_RANGE) this.g.addXp('combat', share);
        continue;
      }
      const a = this.sim.byId(id);
      if (a && a.online && dist(a.x, a.y, kpos.x, kpos.y) < SHARE_RANGE) {
        a.kills++;
        this.sim.grantXp(a, 'combat', share);
      }
    }
    if (m.elite && !isPlayerRef(killer)) {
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
    // chat8: the player's party talks about an elite that fell to one of its members
    if (m.elite && p.members.includes(refOf(this.g)) && !this.sim.isQuiet && this.r.chance(0.75)) {
      this.sim.partyDeed('elite', isPlayerRef(killer) ? null : this.sim.byId(killer) ?? null, { mob: m.name, kind: m.def.name.toLowerCase() });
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
    // a fallen partymate of the player walks back from town and rejoins when the group is within reach
    if (p.members.includes(refOf(this.g)) && p.members.length >= 2) {
      this.fallen.set(a.id, this.g.now);
      a.task = { kind: p.goal === 'rift' && this.g.s.rift.active ? 'rift' : 'fight', until: p.until };
      this.partyChat(p, a, this.pick(LINES.walkBack, { p: this.g.p.name }));
      this.g.emit('party');
      return;
    }
    this.removeMember(p, a.id, 'down');
    const l = this.leaderAgent(p);
    this.partyChat(p, l, this.pick(LINES.down, { name: a.name, mob: by }));
    if (p.members.length < 2) this.disband(p, true);
  }

  // ------------------------------------------------------------ loot rolls
  /** Would this item replace what `ref` wears in that slot? */
  private isUpgrade(ref: Ref, it: Item): boolean {
    const slot = BASE[it.base].slot;
    if (isMe(this.g, ref)) {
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
    if (isMe(this.g, win?.ref) && p.tally) p.tally.won++;
    return win?.ref ?? finder.id;
  }

  /** Could `ref` craft with this material now (a recipe they have the level for uses it)? */
  canUseMat(ref: Ref, mat: string): boolean {
    const lvl = (s: SkillId) => (isMe(this.g, ref) ? this.g.level(s) : levelForXp(this.sim.byId(ref)?.xp[s] ?? 0));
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
    if (isMe(this.g, win.ref) && p.tally) p.tally.won++;
    this.g.emit('partyMatRoll', win.ref, mat, qty, win.rolls);
    return win.ref;
  }

  /** The shared roll: who is close enough rolls 1-100, claims roll twice, the finder gets +5; talk about it. */
  private roll(p: Party, finder: AgentState, label: string, q: string, claimOf: (ref: Ref) => boolean, winLines: string[], note = 'claim') {
    const rollers = p.members.filter((id) => {
      if (id === finder.id) return true;
      // below ground the player only "stands" at the stair for the overworld's upkeep: they are not there to roll
      if (isMe(this.g, id)) return !this.g.delve && dist(this.g.p.x, this.g.p.y, finder.x, finder.y) < SHARE_RANGE && this.g.p.hp > 0;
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
    const w = isPlayerRef(win.ref) ? null : this.sim.byId(win.ref);
    if (w) this.partyChat(p, w, this.pick(winLines, { n: win.n, item: label, q }));
    // the best loser answers: gracious if they like the winner, grumbling otherwise
    const runner = rolls.slice(1).find((x) => !isPlayerRef(x.ref));
    const loser = runner ? this.sim.byId(runner.ref) : null;
    if (loser && runner) {
      const fond = affinity(loser, win.ref) >= 0 && !(runner.claim && win.n - runner.n <= 3);
      adjustBond(loser, win.ref, fond ? 1 : -2);
      if (this.r.chance(0.7)) this.partyChat(p, loser, this.pick(fond ? LINES.rollGrace : LINES.rollGrumble, { w: winName, n: runner.n }));
    }
    // chat8: in the player's party, someone else (not the winner, not the runner-up who already spoke) may comment
    if (p.members.includes(refOf(this.g)) && !this.sim.isQuiet && this.r.chance(0.5)) this.sim.partyDeed('roll', w ?? null, { item: label }, runner?.ref);
    if (p.members.includes(refOf(this.g)) && rollers.includes(refOf(this.g)) && !this.sim.isQuiet) {
      const list = rolls.map((x) => `${isMe(this.g, x.ref) ? 'You' : this.nameOf(x.ref)} ${x.n}${x.claim ? '*' : ''}`).join(', ');
      this.g.say('', `Party roll for ${q}[${label}]: ${list} — ${isMe(this.g, win.ref) ? 'you win' : `${winName} wins`}. (* = ${note})`, 'loot', PARTY_CHAT_COLOR);
      this.g.toast(isMe(this.g, win.ref) ? `You won the roll for ${q}[${label}]!` : `${winName} won ${q}[${label}] (${win.n})`, PARTY_CHAT_COLOR);
    }
    return { ref: win.ref, rolls };
  }

  // ------------------------------------------------------------ the player
  /** Is the player free to group up: out in the wilds, fighting or roaming (not gathering, crafting, trading...)? */
  private playerFree(): boolean {
    const t = this.g.action?.type;
    return !t || t === 'attack' || t === 'loot';
  }

  private tryInvite() {
    const g = this.g;
    if (this.invite || this.playerParty || g.delve || g.world.safeAt(g.p.x, g.p.y)) return;
    // only when it makes sense: close by, a similar level, and the player out fighting or roaming
    if (!this.playerFree() || !(g.p.hp > 0)) return;
    const pl = g.level('combat');
    const fit = (p: Party) => !!p.need && this.fills(refOf(g), p.need);
    const cands = this.list.filter((p) => {
      if (p.members.length >= PARTY_MAX || p.goal === 'rift') return false;
      const l = this.leaderAgent(p);
      // a group short a role the player fills reaches a little further for them
      return (
        !!l &&
        !this.wasSnubbed(l.id) &&
        dist(l.x, l.y, g.p.x, g.p.y) < (fit(p) ? COMP_TUNE.fillInviteRange : PARTY_TUNE.inviteRange) &&
        Math.abs(levelForXp(l.xp.combat) - pl) <= PARTY_TUNE.levelGap
      );
    });
    if (cands.length) {
      const wanted = cands.filter(fit);
      this.sendInvite(this.r.pick(wanted.length ? wanted : cands));
      return;
    }
    // no group about: a lone fighter hunting the same ground may ask the player to team up
    const solo = this.loneInviter(pl);
    if (solo && this.r.chance(0.5)) this.sendInvite(solo);
  }

  /** The best lone fighter near the player who might ask to pair up (one pass, by radius; none in a party). */
  private loneInviter(pl: number): AgentState | null {
    const g = this.g;
    const R = PARTY_TUNE.inviteRange;
    let best: AgentState | null = null;
    let bs = -Infinity;
    // TODO(R2.1): the adventurer spatial hash instead of this one pass over the roster
    for (const a of this.sim.agents) {
      if (!a.online || !(a.hp > 0) || a.task.kind !== 'fight' || !FIGHTERS.has(a.personality) || this.byMember.has(a.id)) continue;
      const dx = a.x - g.p.x;
      const dy = a.y - g.p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > R * R || HELP_REFS.has(a.task.ref as string) || a.task.ref === ROADCAMP_REF) continue;
      if (Math.abs(levelForXp(a.xp.combat) - pl) > PARTY_TUNE.levelGap || a.toggleAt - g.now < PARTY_TUNE.soloSessionLeft) continue;
      const bond = affinity(a, refOf(g));
      if (bond <= RIVAL || this.wasSnubbed(a.id)) continue;
      const s = bond - Math.sqrt(d2);
      if (s > bs) {
        bs = s;
        best = a;
      }
    }
    return best;
  }

  private wasSnubbed(id: string) {
    return (this.snubbed.get(id) ?? -1) > this.g.now;
  }

  private placeOf(at: { x: number; y: number }) {
    return ZONES[this.g.world.zoneAt(at.x, at.y)]?.name ?? 'the wilds';
  }
  /**
   * The bank's party slots for a line `speaker` says in `p`: {p} the player (another member when the player is not
   * in it), {leader} (the next member when the speaker leads), {place} and {goal}.
   */
  private slots(p: Party, speaker: Ref): Record<string, string> {
    const other = p.members.find((m) => m !== speaker) ?? speaker;
    const at = this.g.posOf(p.members[0]) ?? this.g.p;
    return {
      p: p.members.includes(refOf(this.g)) ? this.g.p.name : this.nameOf(other),
      leader: this.nameOf(p.members[0] !== speaker ? p.members[0] : other),
      place: this.placeOf(at),
      goal: this.goalText(p).toLowerCase(),
    };
  }

  /** What a party is out for, in plain words (the invite and the frame's goal line). */
  goalText(p: Party | null, from?: AgentState | null): string {
    const zone = (x: number, y: number) => this.placeOf({ x, y });
    if (!p) return from ? `Teaming up to hunt in ${zone(from.x, from.y)}` : 'Teaming up';
    if (isMe(this.g, p.members[0])) {
      // the shared goal follows the player's activity
      const act = this.leadActivity();
      if (act === 'stair') return 'Down the Hollow Stair';
      if (act === 'rift') return 'Taking on the Rift';
      if (act === 'gather') return `Gathering in ${zone(this.g.p.x, this.g.p.y)}`;
      if (act === 'hunt') return `Hunting in ${zone(this.g.p.x, this.g.p.y)}`;
      if (act === 'town') return 'Resting in town';
      return 'Following your lead';
    }
    if (p.goal === 'rift') return 'Taking on the Rift';
    if (p.focus && !p.focus.dead) return `Hunting ${p.focus.name}`;
    const l = this.leaderAgent(p);
    return l ? `Hunting in ${zone(l.x, l.y)}` : 'Hunting';
  }

  /** Offer the player a spot: in party `p`, or a new pair with a lone adventurer (exposed for tests). */
  sendInvite(from: Party | AgentState) {
    if (this.playerParty) return;
    const p = 'members' in from ? from : null;
    const l = p ? this.leaderAgent(p) : (from as AgentState);
    if (!l) return;
    const role = p && p.need && this.fills(refOf(this.g), p.need) ? p.need : null;
    const goal = this.goalText(p, l);
    const expires = this.g.now + PARTY_TUNE.inviteFor;
    this.invite = { party: p, from: l.id, goal, expires, role };
    const line = role
      ? this.pick(LINES.inviteRole, { p: this.g.p.name, role: ROLE_INFO[role].name })
      : this.pick(PARTY_LINES.invite, { p: this.g.p.name, place: this.placeOf(l), goal: goal.toLowerCase() });
    if (p) this.partyChat({ ...p, members: [...p.members, refOf(this.g)] }, l, line);
    else if (!this.sim.isQuiet) {
      l.lastChat = this.g.now;
      this.g.say(l.name, line, 'whisper');
    }
    // (leader name, size, role, goal in plain words, who asks, when it lapses)
    this.g.emit('partyInvite', l.name, p ? p.members.length : 1, role, goal, l.id, expires);
    this.g.emit('sfx', 'coin');
  }

  acceptInvite(): boolean {
    const inv = this.invite;
    this.invite = null;
    let p = inv?.party ?? null;
    const a = inv ? this.sim.byId(inv.from) : undefined;
    const ok = !!inv && !this.playerParty && (p ? this.list.includes(p) && p.members.length < PARTY_MAX : !!a && a.online && a.hp > 0 && !this.byMember.has(a.id));
    if (!ok) {
      this.g.emit('party');
      return false;
    }
    if (p) this.join(p, refOf(this.g));
    else p = this.create([a!.id, refOf(this.g)]);
    const mate = this.r.pick(this.agentsOf(p));
    this.g.toast(`You joined ${this.leaderAgent(p)?.name ?? 'a'}'s party`, PARTY_CHAT_COLOR);
    this.partyChat(p, mate, this.pick(LINES.welcome, { p: this.g.p.name }));
    this.g.emit('party');
    return true;
  }

  declineInvite(expired = false) {
    if (!this.invite) return;
    // turned down (or ignored): they do not ask again for a while
    this.snubbed.set(this.invite.from, this.g.now + PARTY_TUNE.snubFor);
    this.invite = null;
    if (!expired) this.g.toast('Invite declined', '#cccccc');
    this.g.emit('party');
  }

  // ------------------------------------------------------------ Party 2.0 (N1): the API
  private levelOf(ref: Ref): number {
    if (isMe(this.g, ref)) return this.g.level('combat');
    const a = this.sim.byId(ref);
    return a ? levelForXp(a.xp.combat) : 0;
  }
  private below(id: string): boolean {
    return !!this.g.delve?.allies?.some((al) => al.id === id);
  }
  private sameGuild(a: AgentState, ref: Ref): boolean {
    const gd = this.sim.guilds?.guildOf(ref);
    return !!gd && gd.members.includes(a.id);
  }

  private res(code: PartyCode, name = '', reason?: string): PartyResult {
    const n = name || 'They';
    const plain: Record<PartyCode, string> = {
      ok: `${n} joined the party.`,
      none: 'No one by that name is about.',
      self: 'You cannot do that to yourself.',
      offline: `${n} is not around.`,
      below: 'Not while you are below ground.',
      inParty: `${n} is already in a party.`,
      member: `${n} is already in your party.`,
      notLeader: 'Only the party leader can do that.',
      notMember: 'Not in your party.',
      full: `The party is full (${PARTY_MAX}).`,
      far: `${n} is too far away.`,
      level: `${n} is too far from your level.`,
      rift: `${n} is busy in the Rift.`,
      busy: `${n} is busy.`,
      rival: `${n} wants nothing to do with you.`,
      leaving: `${n} is about to log off.`,
      hurt: `${n} is too hurt right now.`,
      crowd: `${n} finds the party too crowded.`,
      mood: `${n} is not in the mood.`,
      asked: `${n} already said no. Give it a little time.`,
    };
    return { ok: code === 'ok', reason: reason ?? plain[code], code };
  }

  /**
   * Would adventurer `a` group up with `by` now? Hard noes first (offline, another group, the Rift, a grudge, a
   * level gap, logging off), then a utility: bond and a shared guild pull, busy hands, a crowd, a short session or
   * an empty health bar push away. The strongest push is the honest reason. `p` is the party they would be in.
   */
  private answer(a: AgentState, by: Ref, p: Party | null, kind: 'invite' | 'ask'): { code: PartyCode; line: string[] } {
    const now = this.g.now;
    const other = this.partyOf(a.id);
    if (!a.online) return { code: 'offline', line: [] };
    if (!(a.hp > 0)) return { code: 'hurt', line: NO_LINES.hurt };
    if (other && other !== p) return { code: 'inParty', line: NO_LINES.inParty };
    const key = kind === 'ask' && p ? `p${p.id}` : a.id;
    if ((this.saidNo.get(key) ?? -1) > now) return { code: 'asked', line: NO_LINES.asked };
    const pos = this.g.posOf(by);
    const bond = affinity(a, by);
    const kin = this.sameGuild(a, by);
    const reach = kin || bond >= 25 ? PARTY_TUNE.friendReach : PARTY_TUNE.reach;
    if (!pos || dist(a.x, a.y, pos.x, pos.y) > reach) return { code: 'far', line: NO_LINES.far };
    if (bond <= RIVAL) return { code: 'rival', line: NO_LINES.rival };
    if (a.task.kind === 'rift' || p?.goal === 'rift') return { code: 'rift', line: NO_LINES.rift };
    const ref = a.task.ref as string;
    if ((HELP_REFS.has(ref) || ref === ROADCAMP_REF) && kind === 'invite') return { code: 'busy', line: NO_LINES.busy };
    const gap = levelForXp(a.xp.combat) - this.levelOf(by);
    if (Math.abs(gap) > PARTY_TUNE.levelGap) return { code: 'level', line: NO_LINES.level };
    const left = a.toggleAt - now;
    if (left < 120) return { code: 'leaving', line: NO_LINES.leaving };
    // the soft pulls and pushes
    const size = (p ? p.members.length : 1) + 1;
    const maxHp = this.sim.stats(a).maxHp;
    const push: [PartyCode, number][] = [
      ['busy', kind === 'ask' ? 0 : ({ idle: 0.1, fight: 0, gather: -0.2, trap: -0.2, farm: -0.25, trade: -0.25, craft: -0.3, return: -0.3 } as Record<string, number>)[a.task.kind] ?? 0],
      ['level', -0.04 * Math.max(0, Math.abs(gap) - 3)],
      ['crowd', -0.06 * Math.max(0, size - 3)],
      ['leaving', left < 300 ? -0.3 : left < 600 ? -0.1 : 0],
      ['hurt', a.hp < maxHp * 0.4 ? -0.25 : 0],
    ];
    let u = 0.55 + bond / 80 + (kin ? 0.3 : 0) + (FIGHTERS.has(a.personality) ? 0.1 : -0.1);
    // a group short a role the asker fills is glad of them
    if (kind === 'ask' && p?.need && this.fills(by, p.need)) u += 0.2;
    let worst: [PartyCode, number] = ['mood', -0.05];
    for (const x of push) {
      u += x[1];
      if (x[1] < worst[1]) worst = x;
    }
    u += this.r.range(-0.08, 0.08);
    if (u >= PARTY_TUNE.accept) return { code: 'ok', line: [] };
    const code = worst[0];
    return { code, line: NO_LINES[code] };
  }

  /** An adventurer answered `by`: a refusal whispers its real reason and toasts it; either way the UI hears. */
  private answered(a: AgentState, by: Ref, kind: 'invite' | 'ask', code: PartyCode, line: string[], p: Party | null): PartyResult {
    const busyNote = code === 'busy' ? `${a.name} is busy ${DOING[a.task.kind] ?? 'right now'}.` : undefined;
    const r = this.res(code, a.name, busyNote);
    if (!r.ok) {
      if (code !== 'offline' && code !== 'asked' && code !== 'far') this.saidNo.set(kind === 'ask' && p ? `p${p.id}` : a.id, this.g.now + PARTY_TUNE.askCooldown);
      if (line.length && a.online && a.hp > 0 && !this.sim.isQuiet && isMe(this.g, by)) {
        a.lastChat = this.g.now;
        this.g.say(a.name, this.pick(line, { p: this.nameOf(by) }), 'whisper');
      }
    }
    if (isMe(this.g, by)) {
      this.g.emit('partyAnswer', { kind, ok: r.ok, ref: a.id, name: a.name, reason: r.reason, code });
      this.g.toast(r.ok ? (kind === 'ask' ? `You joined ${a.name}'s party` : `${a.name} joined your party`) : r.reason, r.ok ? PARTY_CHAT_COLOR : '#cccccc');
    }
    return r;
  }

  /** A new party (Party 2.0 paths): the first ref leads. */
  private create(members: Ref[]): Party {
    const g = this.g;
    const used = new Set(this.list.map((x) => x.color));
    const color = PARTY_COLORS.find((c) => !used.has(c)) ?? this.r.pick(PARTY_COLORS);
    const p: Party = { id: this.nextId++, members: [], color, goal: 'hunt', formedAt: g.now, until: g.now + 600, focus: null, engaged: false, lastChat: -999, roles: new Map(), tauntAt: 0, mendAt: 0, matRollAt: -999, need: null, seekAt: 0, balanced: false };
    this.list.push(p);
    for (const ref of members) this.join(p, ref);
    return p;
  }

  /** `ref` joins `p`: bonds warm, roles are redealt, an adventurer takes up the party's plan. */
  private join(p: Party, ref: Ref) {
    p.members.push(ref);
    this.byMember.set(ref, p);
    const agents = this.agentsOf(p);
    if (isMe(this.g, ref)) {
      p.tally = newTally(this.g);
      this.sim.bonds?.onPlayerJoined(agents);
      p.until = Math.max(p.until, this.g.now + 300);
    } else {
      const a = this.sim.byId(ref);
      if (a) {
        this.sim.bonds?.onParty(agents);
        if (p.members.includes(refOf(this.g))) adjustBond(a, refOf(this.g), 1);
        a.task = { kind: p.goal === 'rift' && this.g.s.rift.active ? 'rift' : 'fight', until: p.until };
      }
    }
    if (p.members.length >= 2) this.assignRoles(p);
    if (p.members.includes(refOf(this.g))) {
      this.g.emit('partyJoined', { partyId: p.id, ref, name: this.nameOf(ref) });
      this.g.emit('party');
      // quests: the player joins (or forms) a party, or an adventurer joins the player's
      this.g.act('party', isMe(this.g, ref) ? 'join' : 'mate', 1, isMe(this.g, ref) ? undefined : ref);
    }
  }

  private leaderChanged(p: Party) {
    if (!p.members.includes(refOf(this.g))) return;
    const l = p.members[0];
    this.g.emit('partyLeader', { partyId: p.id, ref: l, name: this.nameOf(l) });
    if (isMe(this.g, l)) this.g.toast('You lead the party now.', PARTY_CHAT_COLOR);
    // the new leader rallies the group
    else this.partySay(p, this.sim.byId(l) ?? null, PARTY_LINES.regroup, this.slots(p, l));
  }

  /** Party chat that rolls its line only when someone can hear it (new Party 2.0 lines). */
  private partySay(p: Party, from: AgentState | null, lines: string[], vars: Record<string, string | number> = {}) {
    if (!from || this.sim.isQuiet) return;
    if (!p.members.includes(refOf(this.g)) && dist(from.x, from.y, this.g.p.x, this.g.p.y) > HEAR_RANGE) return;
    this.partyChat(p, from, this.pick(lines, vars));
  }

  /** `by` (the player) invites adventurer `id`: into their party, or a new one they lead. */
  inviteAgent(id: string, by: Ref = refOf(this.g)): PartyResult {
    if (this.sim.folk) return this.res('none', '', CLOSED_PARTY);
    const a = this.sim.byId(id);
    if (!a) return this.res('none');
    if (id === by) return this.res('self');
    const mine = this.partyOf(by);
    if (mine && mine.members.includes(id)) return this.res('member', a.name);
    if (mine && mine.members[0] !== by) return this.res('notLeader');
    if (mine && mine.members.length >= PARTY_MAX) return this.res('full');
    if (isMe(this.g, by) && this.g.delve) return this.res('below');
    // they already asked the player: inviting them back is a yes
    if (isMe(this.g, by) && this.invite?.from === id) return this.acceptInvite() ? { ok: true, reason: `You joined ${a.name}'s party`, code: 'ok' } : this.res('none');
    const { code, line } = this.answer(a, by, mine, 'invite');
    const r = this.answered(a, by, 'invite', code, line, mine);
    if (!r.ok) return r;
    if (mine) this.join(mine, a.id);
    else this.create([by, a.id]);
    const p = this.partyOf(a.id)!;
    this.partySay(p, a, PARTY_LINES.accept, this.slots(p, a.id));
    return r;
  }

  /** `by` asks to join party `partyId` (its ◆ marker): the leader answers. */
  askToJoin(partyId: number, by: Ref = refOf(this.g)): PartyResult {
    if (this.sim.folk) return this.res('none', '', CLOSED_PARTY);
    const p = this.list.find((x) => x.id === partyId);
    if (!p) return this.res('none', '', 'That party has moved on.');
    const mine = this.partyOf(by);
    if (mine) return mine === p ? this.res('member', '', 'You are already in that party.') : this.res('inParty', '', 'Leave your party first.');
    if (isMe(this.g, by) && this.g.delve) return this.res('below');
    const l = this.sim.byId(p.members[0]);
    if (!l) return this.res('none', '', 'That party has no one to ask.');
    if (p.members.length >= PARTY_MAX) {
      return this.answered(l, by, 'ask', 'full', NO_LINES.full, p);
    }
    const { code, line } = this.answer(l, by, p, 'ask');
    const r = this.answered(l, by, 'ask', code, line, p);
    if (!r.ok) return r;
    this.join(p, by);
    this.partySay(p, l, LINES.welcome, { p: this.nameOf(by) });
    return r;
  }

  /** The leader `by` sends member `ref` away. */
  kick(ref: Ref, by: Ref = refOf(this.g)): PartyResult {
    const p = this.partyOf(by);
    if (!p) return this.res('notMember');
    if (p.members[0] !== by) return this.res('notLeader');
    if (ref === by) return this.res('self');
    if (!p.members.includes(ref)) return this.res('notMember');
    const a = this.sim.byId(ref);
    const name = this.nameOf(ref);
    if (a) {
      // TODO(N5 bank 2): a line for being sent away; the event and the toast tell it meanwhile
      adjustBond(a, by, -4);
      this.saidNo.set(a.id, this.g.now + PARTY_TUNE.snubFor);
    }
    this.removeMember(p, ref, 'kicked');
    // back to their own business
    if (a) a.task = { kind: 'idle', until: 0 };
    if (p.members.length < 2) this.disband(p, true);
    return { ok: true, reason: `${name} left the party.`, code: 'ok' };
  }

  /** The leader `by` hands the lead to member `ref`. */
  setLeader(ref: Ref, by: Ref = refOf(this.g)): PartyResult {
    const p = this.partyOf(by);
    if (!p) return this.res('notMember');
    if (p.members[0] !== by) return this.res('notLeader');
    if (!p.members.includes(ref)) return this.res('notMember');
    if (ref === by) return { ok: true, reason: 'You already lead.', code: 'ok' };
    p.members.splice(p.members.indexOf(ref), 1);
    p.members.unshift(ref);
    this.leaderChanged(p);
    this.g.emit('party');
    return { ok: true, reason: `${this.nameOf(ref)} leads the party now.`, code: 'ok' };
  }

  /** `by` leaves their party (the next member leads; a party of one disbands). */
  leave(by: Ref = refOf(this.g)): PartyResult {
    const p = this.partyOf(by);
    if (!p) return this.res('notMember', '', 'You are not in a party.');
    this.removeMember(p, by, 'left');
    if (isMe(this.g, by)) this.g.toast('You left the party', '#cccccc');
    if (p.members.length < 2) this.disband(p, true);
    this.g.emit('party');
    return { ok: true, reason: 'You left the party.', code: 'ok' };
  }

  /** The party frame for `ref` (the player): members with health, role, leader flag, and the goal line. */
  view(ref: Ref = refOf(this.g)): PartyView | null {
    const p = this.partyOf(ref);
    if (!p) return null;
    const me = this.g.posOf(ref);
    const members = p.members.map((id): PartyMemberView => {
      let hp = 0;
      let maxHp = 1;
      let pos: { x: number; y: number } | null = null;
      if (isMe(this.g, id)) {
        hp = this.g.p.hp;
        maxHp = this.g.stats.maxHp;
        pos = this.g.p;
      } else {
        const a = this.sim.byId(id);
        if (a) {
          hp = a.hp;
          maxHp = this.sim.stats(a).maxHp;
          pos = this.g.posOf(id);
        }
      }
      return {
        ref: id,
        name: this.nameOf(id),
        hp: Math.max(0, Math.round(hp)),
        maxHp: Math.max(1, Math.round(maxHp)),
        role: p.roles.get(id) ?? null,
        leader: id === p.members[0],
        you: id === ref,
        near: id === ref || (!!me && !!pos && dist(me.x, me.y, pos.x, pos.y) < SHARE_RANGE),
        leaving: this.warned.has(id),
        back: this.fallen.has(id),
      };
    });
    return { id: p.id, color: p.color, goal: this.goalText(p), leader: p.members[0], youLead: p.members[0] === ref, size: p.members.length, max: PARTY_MAX, members };
  }
}
